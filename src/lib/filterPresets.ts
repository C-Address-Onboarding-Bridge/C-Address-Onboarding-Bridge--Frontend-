/**
 * Saved transaction-history filter presets (#1181).
 *
 * History's filters (`src/components/transaction-history.tsx`) already
 * mirror themselves into the URL (`?q=&status=&asset=&direction=&from=&to=`)
 * but reset to nothing on every fresh visit. This module persists a short,
 * named list of filter combinations in `localStorage` so a user can save
 * "pending CEX withdrawals this month" once and reapply it with a click.
 *
 * Storage/validation convention mirrors `fundingSchedules.ts` /
 * `referrals.ts`: one JSON array in `localStorage`, every stored entry
 * re-validated on read so a corrupted or hand-edited record is dropped
 * instead of breaking the whole list (#1043's concern, applied here too).
 *
 * Deletes are "no confirm but undoable" per the issue: `deleteFilterPreset`
 * removes immediately and returns the removed preset so the caller can offer
 * an "Undo" action (e.g. a toast) that calls `restoreFilterPreset` with it.
 */

export const PRESET_NAME_MAX_LENGTH = 40;

/** Cap on saved presets — same order of magnitude as other saved lists in this app. */
export const MAX_FILTER_PRESETS = 20;

const STORAGE_KEY = "transactionHistory:filterPresets:v1";

export interface TransactionFilters {
  q: string;
  status: string;
  asset: string;
  direction: string;
  from: string;
  to: string;
}

export interface FilterPreset {
  id: string;
  name: string;
  filters: TransactionFilters;
  createdAt: number;
}

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isTransactionFilters(value: unknown): value is TransactionFilters {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.q === "string" &&
    typeof v.status === "string" &&
    typeof v.asset === "string" &&
    typeof v.direction === "string" &&
    typeof v.from === "string" &&
    typeof v.to === "string"
  );
}

/** True when `value` is a stored preset in the exact shape this module writes. */
export function isRenderablePreset(value: unknown): value is FilterPreset {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  if (typeof v.id !== "string" || !v.id) return false;
  if (typeof v.name !== "string" || !v.name || v.name.length > PRESET_NAME_MAX_LENGTH) return false;
  if (!isTransactionFilters(v.filters)) return false;
  if (typeof v.createdAt !== "number" || !Number.isFinite(v.createdAt)) return false;
  return true;
}

/** True when a filter set has nothing in it worth saving as a preset. */
export function isEmptyFilterSet(filters: TransactionFilters): boolean {
  return (
    !filters.q.trim() &&
    filters.status === "all" &&
    filters.asset === "all" &&
    filters.direction === "all" &&
    !filters.from &&
    !filters.to
  );
}

function readRaw(): unknown[] {
  const store = storage();
  if (!store) return [];
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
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

function persist(presets: FilterPreset[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}

function createPresetId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `preset-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Reads the saved presets, dropping any entry that fails re-validation (#1043). */
export function loadFilterPresets(): FilterPreset[] {
  return readRaw().filter(isRenderablePreset);
}

/**
 * Saves a new named preset. Returns null when the name is empty/too long,
 * the filter set is empty, the cap (`MAX_FILTER_PRESETS`) is already
 * reached, or the write failed.
 */
export function saveFilterPreset(
  rawName: string,
  filters: TransactionFilters,
  now: number = Date.now()
): FilterPreset | null {
  const name = rawName.trim();
  if (!name || name.length > PRESET_NAME_MAX_LENGTH) return null;
  if (isEmptyFilterSet(filters)) return null;

  const existing = loadFilterPresets();
  if (existing.length >= MAX_FILTER_PRESETS) return null;

  const preset: FilterPreset = { id: createPresetId(), name, filters: { ...filters }, createdAt: now };
  if (!persist([...existing, preset])) return null;
  return preset;
}

/** Removes a preset by id, returning the removed preset (for an "Undo" action) or null if not found. */
export function deleteFilterPreset(id: string): FilterPreset | null {
  const existing = loadFilterPresets();
  const index = existing.findIndex((p) => p.id === id);
  if (index === -1) return null;
  const [removed] = existing.splice(index, 1);
  if (!persist(existing)) return null;
  return removed;
}

/** Re-adds a previously deleted preset (undo for `deleteFilterPreset`). Keeps its original id/createdAt. */
export function restoreFilterPreset(preset: FilterPreset): boolean {
  const existing = loadFilterPresets();
  if (existing.some((p) => p.id === preset.id)) return true; // already present, nothing to do
  if (existing.length >= MAX_FILTER_PRESETS) return false;
  return persist([...existing, preset]);
}
