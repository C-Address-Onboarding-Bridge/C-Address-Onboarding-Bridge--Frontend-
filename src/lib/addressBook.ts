/**
 * Local (client-only) address book of saved recipients (#466).
 *
 * There is no backend, so saved recipients live in `localStorage` as a single
 * JSON array. Unlike `src/lib/profile.ts`/`src/lib/avatar.ts` — which store
 * one value *about* the connected wallet's own address — recipients are
 * addresses the user sends *to*, so this is one shared list rather than a
 * value keyed per address.
 *
 * Same two defences as the profile/avatar stores:
 *   1. **SSR** — `localStorage` does not exist on the server, so every
 *      accessor no-ops instead of throwing during prerender.
 *   2. **Untrusted storage** — localStorage is user-writable, and the JSON
 *      import feature accepts a file from disk, so every entry is
 *      re-validated on read; a corrupted, hand-edited, or malicious entry is
 *      dropped instead of breaking the whole list or being rendered as-is.
 *
 * Entries are scoped per network (#693): a testnet recipient must not appear
 * (or be acted on) while the app is on mainnet, and vice versa. The legacy
 * unscoped key is migrated once into the current network's bucket.
 */
import { validateStellarAddress } from "@/lib/addressValidation";
import { hasControlChars } from "./profile";

/** 32 characters — same budget as a profile display name (`DISPLAY_NAME_MAX_LENGTH`). */
export const RECIPIENT_LABEL_MAX_LENGTH = 32;

/**
 * Upper bound on the size of an imported JSON file, in bytes. A larger file is
 * rejected before parsing so a huge upload can't freeze the page while it is
 * validated or fill the storage quota for the whole origin.
 */
export const IMPORT_MAX_FILE_BYTES = 256 * 1024;

/**
 * Upper bound on the number of entries accepted from a single import. Entries
 * beyond this cap are skipped and reported rather than silently dropped.
 */
export const IMPORT_MAX_ENTRIES = 500;

const STORAGE_KEY = "addressBook:recipients";

/**
 * Networks the address book can be scoped to. Kept as a plain string union so
 * this module stays free of any Stellar SDK import.
 */
export type AddressBookNetwork = "mainnet" | "testnet";

/**
 * Resolves the network the address book should be scoped to. Defaults to
 * `mainnet` when nothing is configured, matching the app's default network.
 */
export function currentNetwork(): AddressBookNetwork {
  const raw = process.env.NEXT_PUBLIC_STELLAR_NETWORK;
  return raw === "testnet" ? "testnet" : "mainnet";
}

export interface SavedRecipient {
  id: string;
  label: string;
  address: string;
  createdAt: number;
  /** Network this recipient was saved on (#693). */
  network: AddressBookNetwork;
  /**
   * Optional tags for grouping/filtering (#1183). Omitted entirely (not an
   * empty array) on any entry saved before this feature existed, so an
   * existing entry round-trips through `isRenderableRecipient` unaffected.
   */
  tags?: string[];
}

/** A single tag's max length, and the max number of tags per recipient -- both enforced on save/import so a corrupt or malicious import can't bloat storage. */
export const TAG_MAX_LENGTH = 24;
export const TAGS_MAX_COUNT = 8;

export type RecipientValidation =
  | { ok: true; label: string; address: string }
  | { ok: false; error: string };

export interface ImportResult {
  imported: number;
  skipped: number;
  errors: string[];
}

/** Storage key for the address book. Exported so tests and docs can reference it. */
export function addressBookStorageKey(network: AddressBookNetwork = currentNetwork()): string {
  return `${STORAGE_KEY}:${network}`;
}

/** Legacy unscoped key, kept only so existing data can be migrated once. */
export function legacyAddressBookStorageKey(): string {
  return STORAGE_KEY;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    // Access itself throws in some privacy modes.
    return null;
  }
}

/**
 * Validates and normalises a label + address pair before it is saved.
 * Address validation is delegated to `validateStellarAddress` from
 * `src/lib/addressValidation.ts` rather than re-implemented here, so the address book and
 * the funding form always agree on what counts as a valid address.
 */
export function validateRecipient(rawLabel: string, rawAddress: string): RecipientValidation {
  const label = rawLabel.trim();
  if (!label) {
    return { ok: false, error: "Label is required" };
  }
  if (label.length > RECIPIENT_LABEL_MAX_LENGTH) {
    return { ok: false, error: `Label must be ${RECIPIENT_LABEL_MAX_LENGTH} characters or fewer` };
  }
  if (hasControlChars(label)) {
    return { ok: false, error: "Label cannot contain line breaks or control characters" };
  }

  const addressResult = validateStellarAddress(rawAddress);
  if (!addressResult.valid) {
    return { ok: false, error: addressResult.error ?? "Invalid address" };
  }

  return { ok: true, label, address: rawAddress.trim() };
}

/** Normalizes and validates a raw tag list, dropping anything invalid rather than rejecting the whole entry. Enforces `TAG_MAX_LENGTH`/`TAGS_MAX_COUNT` and strips control characters/duplicates. */
export function normalizeTags(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || trimmed.length > TAG_MAX_LENGTH || hasControlChars(trimmed)) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    tags.push(trimmed);
    if (tags.length >= TAGS_MAX_COUNT) break;
  }
  return tags.length > 0 ? tags : undefined;
}

/** True when `value` is a saved recipient in the exact shape this module writes. */
export function isRenderableRecipient(value: unknown): value is SavedRecipient {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;

  if (typeof v.id !== "string" || !v.id) return false;
  if (typeof v.label !== "string" || !v.label || v.label.length > RECIPIENT_LABEL_MAX_LENGTH) return false;
  if (hasControlChars(v.label)) return false;
  if (typeof v.address !== "string" || !validateStellarAddress(v.address).valid) return false;
  if (typeof v.createdAt !== "number" || !Number.isFinite(v.createdAt)) return false;
  if (v.network !== "mainnet" && v.network !== "testnet") return false;
  // tags is optional; when present it must already be a normalized, valid
  // list (not raw untrusted input) -- isRenderableRecipient re-validates
  // what's already in storage, it does not sanitize on this path.
  if (v.tags !== undefined) {
    if (!Array.isArray(v.tags) || v.tags.length > TAGS_MAX_COUNT) return false;
    if (!v.tags.every((t) => typeof t === "string" && t.length > 0 && t.length <= TAG_MAX_LENGTH && !hasControlChars(t))) return false;
  }

  return true;
}

function readRaw(network: AddressBookNetwork): unknown[] {
  const store = storage();
  if (!store) return [];

  let raw: string | null;
  try {
    raw = store.getItem(addressBookStorageKey(network));
  } catch {
    return [];
  }
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persist(recipients: SavedRecipient[], network: AddressBookNetwork): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(addressBookStorageKey(network), JSON.stringify(recipients));
    return true;
  } catch {
    return false;
  }
}

function createRecipientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * One-time migration of the legacy unscoped address book into the current
 * network's bucket (#693). Existing entries are preserved and tagged with the
 * current network; the legacy key is removed so the migration runs once.
 */
export function migrateLegacyAddressBook(network: AddressBookNetwork = currentNetwork()): void {
  const store = storage();
  if (!store) return;

  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch {
    return;
  }
  if (!raw) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }

  if (Array.isArray(parsed)) {
    const migrated = parsed
      .filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null)
      .map((entry) => ({ ...entry, network }))
      .filter(isRenderableRecipient);

    if (migrated.length > 0) {
      const existing = readRaw(network).filter(isRenderableRecipient);
      const existingIds = new Set(existing.map((r) => r.id));
      const merged = [...existing, ...migrated.filter((r) => !existingIds.has(r.id))];
      persist(merged, network);
    }
  }

  try {
    store.removeItem(STORAGE_KEY);
  } catch {
    // Ignore — the legacy key will simply be re-checked next load.
  }
}

/**
 * Reads the saved address book for the current network, dropping any entries
 * that fail re-validation (see module docs) instead of surfacing or throwing
 * on them.
 */
export function loadAddressBook(network: AddressBookNetwork = currentNetwork()): SavedRecipient[] {
  migrateLegacyAddressBook(network);
  return readRaw(network).filter(isRenderableRecipient).filter((r) => r.network === network);
}

/**
 * Saves a new recipient. Validates and normalises label/address first;
 * returns null when either is invalid or the write failed (most likely a
 * quota error), so callers can surface a message instead of silently losing
 * the entry (#1183: `tags` is optional and independently normalized via
 * `normalizeTags`, so an invalid/oversized tag never blocks saving the
 * recipient itself).
 */
export function saveRecipient(
  rawLabel: string,
  rawAddress: string,
  rawTags?: unknown,
  network: AddressBookNetwork = currentNetwork(),
): SavedRecipient | null {
  const validation = validateRecipient(rawLabel, rawAddress);
  if (!validation.ok) return null;

  const tags = normalizeTags(rawTags);
  const recipient: SavedRecipient = {
    id: createRecipientId(),
    label: validation.label,
    address: validation.address,
    createdAt: Date.now(),
    network,
    ...(tags ? { tags } : {}),
  };

  const existing = loadAddressBook(network);
  if (!persist([...existing, recipient], network)) return null;
  return recipient;
}

/**
 * Updates an existing recipient's label/address/tags in place (same id,
 * same `createdAt`). Returns false (and makes no change) when the id isn't
 * found, the new label/address is invalid, or the write fails.
 */
export function updateRecipient(
  id: string,
  rawLabel: string,
  rawAddress: string,
  rawTags?: unknown,
  network: AddressBookNetwork = currentNetwork(),
): boolean {
  const validation = validateRecipient(rawLabel, rawAddress);
  if (!validation.ok) return false;

  const existing = loadAddressBook(network);
  const index = existing.findIndex((r) => r.id === id);
  if (index === -1) return false;

  const tags = normalizeTags(rawTags);
  const updated: SavedRecipient = {
    ...existing[index],
    label: validation.label,
    address: validation.address,
    ...(tags ? { tags } : { tags: undefined }),
  };
  if (!updated.tags) delete updated.tags;

  const next = [...existing];
  next[index] = updated;
  return persist(next, network);
}

/** Deletes a recipient by id. A no-op (not an error) if the id isn't found. */
export function deleteRecipient(id: string, network: AddressBookNetwork = currentNetwork()): void {
  const existing = loadAddressBook(network);
  persist(existing.filter((r) => r.id !== id), network);
}

/**
 * Exports the current network's address book as a JSON string. Tags
 * round-trip exactly as saved (#1183's "export round-trips" criterion) --
 * this is the same `SavedRecipient[]` shape `importAddressBook` reads back.
 */
export function exportAddressBook(network: AddressBookNetwork = currentNetwork()): string {
  return JSON.stringify(loadAddressBook(network), null, 2);
}

/**
 * Imports recipients from a JSON file's text content. Each entry is
 * independently re-validated (including tags, via `normalizeTags`) and
 * assigned a fresh id -- an imported id is never trusted or reused, so an
 * import can never silently overwrite an existing recipient by id
 * collision. Entries beyond `IMPORT_MAX_ENTRIES` are skipped and counted,
 * not silently dropped.
 */
export function importAddressBook(text: string, network: AddressBookNetwork = currentNetwork()): ImportResult {
  const result: ImportResult = { imported: 0, skipped: 0, errors: [] };

  if (new TextEncoder().encode(text).length > IMPORT_MAX_FILE_BYTES) {
    result.errors.push(`File exceeds ${IMPORT_MAX_FILE_BYTES} bytes.`);
    return result;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    result.errors.push("File is not valid JSON.");
    return result;
  }
  if (!Array.isArray(parsed)) {
    result.errors.push("Expected a JSON array of recipients.");
    return result;
  }

  const existing = loadAddressBook(network);
  const toAdd: SavedRecipient[] = [];

  for (const [i, entry] of parsed.entries()) {
    if (toAdd.length >= IMPORT_MAX_ENTRIES) {
      result.skipped += parsed.length - i;
      break;
    }
    if (typeof entry !== "object" || entry === null) {
      result.skipped += 1;
      continue;
    }
    const record = entry as Record<string, unknown>;
    const validation = validateRecipient(typeof record.label === "string" ? record.label : "", typeof record.address === "string" ? record.address : "");
    if (!validation.ok) {
      result.skipped += 1;
      continue;
    }
    const tags = normalizeTags(record.tags);
    toAdd.push({
      id: createRecipientId(),
      label: validation.label,
      address: validation.address,
      createdAt: Date.now(),
      network,
      ...(tags ? { tags } : {}),
    });
  }

  if (toAdd.length > 0 && persist([...existing, ...toAdd], network)) {
    result.imported = toAdd.length;
  } else if (toAdd.length > 0) {
    result.skipped += toAdd.length;
    result.errors.push("Couldn't save imported recipients — browser storage may be full.");
  }

  return result;
}
