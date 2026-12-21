/**
 * Recurring funding templates — "Save as template" on the bridge form
 * (#1182).
 *
 * Distinct from `fundingSchedules.ts` (#557): a schedule is a time-based
 * reminder with a cadence, while a template is just a reusable set of form
 * values a user re-applies manually whenever they next fund the same
 * destination. No cadence, no due dates, no notifications.
 *
 * Templates NEVER store signed data or any wallet secret — only the plain
 * destination address, amount and asset the bridge form's fields hold
 * before signing, plus the network they were saved for (so a mainnet
 * template is never silently applied while connected to testnet, or vice
 * versa). `isRenderableTemplate` enforces this shape on every read, the same
 * re-validate-on-read convention `fundingSchedules.ts`/`addressBook.ts` use.
 */
import { validateBatchAddress, validateBatchAmount } from "./batchFunding";
import { FUNDING_LINK_ASSETS, type FundingLinkAsset } from "./fundingLink";

export const TEMPLATE_LABEL_MAX_LENGTH = 32;

/** Cap on saved templates — same order of magnitude as other saved lists in this app. */
export const MAX_FUNDING_TEMPLATES = 20;

const STORAGE_KEY = "fundingTemplates:v1";

function isFundingLinkAsset(value: unknown): value is FundingLinkAsset {
  return typeof value === "string" && (FUNDING_LINK_ASSETS as readonly string[]).includes(value);
}

export interface FundingTemplate {
  id: string;
  label: string;
  targetAddress: string;
  amount: string;
  asset: FundingLinkAsset;
  /** The network this template is for (TESTNET or PUBLIC) — never applied cross-network. */
  network: "TESTNET" | "PUBLIC";
  createdAt: number;
  updatedAt: number;
}

export type TemplateValidation =
  | { ok: true; label: string; targetAddress: string; amount: string; asset: FundingLinkAsset }
  | { ok: false; error: string };

function storage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Validates and normalises the fields of a new or edited template. */
export function validateFundingTemplate(
  rawLabel: string,
  rawTargetAddress: string,
  rawAmount: string,
  asset: string
): TemplateValidation {
  const label = rawLabel.trim();
  if (!label) return { ok: false, error: "Label is required" };
  if (label.length > TEMPLATE_LABEL_MAX_LENGTH) {
    return { ok: false, error: `Label must be ${TEMPLATE_LABEL_MAX_LENGTH} characters or fewer` };
  }

  const addressError = validateBatchAddress(rawTargetAddress);
  if (addressError) return { ok: false, error: addressError };

  const amountError = validateBatchAmount(rawAmount);
  if (amountError) return { ok: false, error: amountError };

  if (!isFundingLinkAsset(asset)) {
    return {
      ok: false,
      error: `Unsupported asset "${asset}". Supported assets: ${FUNDING_LINK_ASSETS.join(", ")}.`,
    };
  }

  return { ok: true, label, targetAddress: rawTargetAddress.trim(), amount: rawAmount.trim(), asset };
}

/** True when `value` is a stored template in the exact shape this module writes. */
export function isRenderableTemplate(value: unknown): value is FundingTemplate {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;

  if (typeof v.id !== "string" || !v.id) return false;
  if (typeof v.label !== "string" || !v.label || v.label.length > TEMPLATE_LABEL_MAX_LENGTH) return false;
  if (typeof v.targetAddress !== "string" || !v.targetAddress) return false;
  if (typeof v.amount !== "string" || !v.amount) return false;
  if (!isFundingLinkAsset(v.asset)) return false;
  if (v.network !== "TESTNET" && v.network !== "PUBLIC") return false;
  if (typeof v.createdAt !== "number" || !Number.isFinite(v.createdAt)) return false;
  if (typeof v.updatedAt !== "number" || !Number.isFinite(v.updatedAt)) return false;

  // Belt-and-suspenders: a template carrying anything resembling signed
  // transaction data (an XDR blob, a signature) is corrupt/tampered and must
  // never be rendered or reapplied.
  if ("signedXdr" in v || "signature" in v || "signedTransaction" in v) return false;

  return true;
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

function persist(templates: FundingTemplate[]): boolean {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(templates));
    return true;
  } catch {
    return false;
  }
}

function createTemplateId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `tmpl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Reads the saved templates, dropping any entry that fails re-validation. */
export function loadFundingTemplates(): FundingTemplate[] {
  return readRaw().filter(isRenderableTemplate);
}

/**
 * Creates a new template. Returns null when validation fails, the cap
 * (`MAX_FUNDING_TEMPLATES`) is already reached, or the write failed.
 */
export function createFundingTemplate(
  rawLabel: string,
  rawTargetAddress: string,
  rawAmount: string,
  asset: string,
  network: "TESTNET" | "PUBLIC"
): FundingTemplate | null {
  const result = validateFundingTemplate(rawLabel, rawTargetAddress, rawAmount, asset);
  if (!result.ok) return null;

  const existing = loadFundingTemplates();
  if (existing.length >= MAX_FUNDING_TEMPLATES) return null;

  const now = Date.now();
  const template: FundingTemplate = {
    id: createTemplateId(),
    label: result.label,
    targetAddress: result.targetAddress,
    amount: result.amount,
    asset: result.asset,
    network,
    createdAt: now,
    updatedAt: now,
  };

  if (!persist([...existing, template])) return null;
  return template;
}

/**
 * Updates an existing template's editable fields by id. Returns false when
 * validation fails, the id doesn't exist, or the write failed.
 */
export function updateFundingTemplate(
  id: string,
  rawLabel: string,
  rawTargetAddress: string,
  rawAmount: string,
  asset: string
): boolean {
  const result = validateFundingTemplate(rawLabel, rawTargetAddress, rawAmount, asset);
  if (!result.ok) return false;

  const existing = loadFundingTemplates();
  const index = existing.findIndex((t) => t.id === id);
  if (index === -1) return false;

  const next = [...existing];
  next[index] = {
    ...existing[index],
    label: result.label,
    targetAddress: result.targetAddress,
    amount: result.amount,
    asset: result.asset,
    updatedAt: Date.now(),
  };
  return persist(next);
}

/** Removes a template by id. Returns false if the id wasn't found or the write failed. */
export function deleteFundingTemplate(id: string): boolean {
  const existing = loadFundingTemplates();
  const next = existing.filter((t) => t.id !== id);
  if (next.length === existing.length) return false;
  return persist(next);
}
