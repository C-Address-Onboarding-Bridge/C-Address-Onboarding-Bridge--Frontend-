/**
 * Local-data privacy panel (#1190).
 *
 * Data about the user is spread across roughly 15 `localStorage` keys
 * (#1064). This module gives the profile panel a single, documented list of
 * those keys grouped into categories, each with a computed byte size, and a
 * clear-all that explicitly excludes wallet session/auth state — clearing
 * local preferences must never silently log the user out or revoke a wallet
 * connection.
 */
import { SESSION_STORAGE_KEY } from "./session";
import { INACTIVITY_STORAGE_KEY, REAUTH_REQUIRED_KEY } from "./inactivityTimeout";

export interface PrivacyCategory {
  id: string;
  label: string;
  /** Exact keys, or key prefixes (checked with `startsWith`) stored under this category. */
  keys: string[];
  prefixes?: string[];
}

/**
 * Every documented category must be kept in sync with the actual storage
 * keys in the codebase (#1190 acceptance criterion: "Documented keys match
 * the code"). Wallet session/permission keys are intentionally NOT listed
 * here -- they are excluded from this panel entirely, see
 * `WALLET_SESSION_KEYS` below.
 */
export const PRIVACY_CATEGORIES: PrivacyCategory[] = [
  { id: "theme", label: "Appearance", keys: ["ui:theme", "ui:locale"] },
  { id: "onboarding", label: "Onboarding progress", keys: ["onboarding:guided:v1", "onboarding:checklist"] },
  { id: "notifications", label: "Notifications", keys: [], prefixes: ["wallet:notifications"] },
  { id: "addressBook", label: "Address book", keys: [], prefixes: ["addressBook:recipients"] },
  { id: "fundingSchedules", label: "Funding schedules", keys: [], prefixes: ["fundingSchedules:v1"] },
  { id: "telemetry", label: "Telemetry preference", keys: ["telemetry:consent", "telemetry:firstVisit", "telemetry:enabled", "telemetry:events"] },
  { id: "avatar", label: "Avatar", keys: [], prefixes: ["avatar:"] },
  { id: "featureFlags", label: "Feature flag overrides", keys: ["ff_remote_cache", "ff_bucket_id", "ff_dev_overrides"] },
];

/**
 * Wallet session/auth state. Deliberately excluded from `PRIVACY_CATEGORIES`
 * and defended against in `clearLocalData` -- clearing "local data" here
 * must never clear wallet permissions (#1190 acceptance criterion).
 */
export const WALLET_SESSION_KEYS = [SESSION_STORAGE_KEY, INACTIVITY_STORAGE_KEY, REAUTH_REQUIRED_KEY];

export interface CategorySummary {
  id: string;
  label: string;
  /** Number of localStorage entries found for this category. */
  entryCount: number;
  /** Approximate size in bytes (UTF-16 code units of key + value). */
  sizeBytes: number;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function matchesCategory(key: string, category: PrivacyCategory): boolean {
  if (category.keys.includes(key)) return true;
  return (category.prefixes ?? []).some((prefix) => key.startsWith(prefix));
}

/** Byte size (approx.) of a stored key/value pair. */
function entrySize(key: string, value: string | null): number {
  return key.length + (value?.length ?? 0);
}

/**
 * Summarizes how much local data exists per category. Never includes wallet
 * session keys, even if a caller tried to add one to `PRIVACY_CATEGORIES` by
 * mistake -- defended again here, not just by omission above.
 */
export function getLocalDataSummary(storage: Storage | null = getStorage()): CategorySummary[] {
  if (!storage) return PRIVACY_CATEGORIES.map((c) => ({ id: c.id, label: c.label, entryCount: 0, sizeBytes: 0 }));

  return PRIVACY_CATEGORIES.map((category) => {
    let entryCount = 0;
    let sizeBytes = 0;
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || WALLET_SESSION_KEYS.includes(key)) continue;
      if (matchesCategory(key, category)) {
        entryCount += 1;
        sizeBytes += entrySize(key, storage.getItem(key));
      }
    }
    return { id: category.id, label: category.label, entryCount, sizeBytes };
  });
}

export interface ClearLocalDataResult {
  clearedKeys: string[];
  skippedWalletKeys: string[];
}

/**
 * Clears local data for the given category ids (all categories if omitted).
 * Always skips wallet session/auth keys, confirmed by the caller's own "are
 * you sure" UI before this is ever invoked (#1190 acceptance criterion:
 * "Confirms before clearing").
 */
export function clearLocalData(
  categoryIds?: string[],
  storage: Storage | null = getStorage(),
): ClearLocalDataResult {
  const result: ClearLocalDataResult = { clearedKeys: [], skippedWalletKeys: [] };
  if (!storage) return result;

  const categories = categoryIds
    ? PRIVACY_CATEGORIES.filter((c) => categoryIds.includes(c.id))
    : PRIVACY_CATEGORIES;

  const keysToCheck: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key) keysToCheck.push(key);
  }

  for (const key of keysToCheck) {
    if (WALLET_SESSION_KEYS.includes(key)) {
      result.skippedWalletKeys.push(key);
      continue;
    }
    if (categories.some((category) => matchesCategory(key, category))) {
      storage.removeItem(key);
      result.clearedKeys.push(key);
    }
  }
  return result;
}
