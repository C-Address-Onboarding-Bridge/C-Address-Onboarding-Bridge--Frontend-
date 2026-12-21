/**
 * Multi-account switching (#1169).
 *
 * The app connects one wallet account at a time with no switcher. This
 * holds the pure selection/persistence logic: which account is active per
 * network, and which account-scoped cache keys must be invalidated when
 * the active account changes -- so a switch can never leak another
 * account's data (balances, history, previews) into the new selection.
 * Pending transactions are untouched by a switch (they key on their own
 * transaction id, not the active-account pointer), so they are
 * deliberately not in this invalidation list.
 */

export type StellarNetwork = "mainnet" | "testnet";

const LAST_ACCOUNT_KEY_PREFIX = "wallet:lastAccount";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function lastAccountKey(network: StellarNetwork): string {
  return `${LAST_ACCOUNT_KEY_PREFIX}:${network}`;
}

/** Persists the chosen account as the last-used one for `network`. */
export function persistLastAccount(network: StellarNetwork, accountId: string, storage: Storage | null = getStorage()): void {
  storage?.setItem(lastAccountKey(network), accountId);
}

/** Reads back the last-used account for `network`, or null if none was ever persisted (or storage is unavailable, e.g. during SSR). */
export function loadLastAccount(network: StellarNetwork, storage: Storage | null = getStorage()): string | null {
  return storage?.getItem(lastAccountKey(network)) ?? null;
}

/**
 * Prefixes of localStorage/sessionStorage keys that are scoped to a
 * specific connected account and must be dropped from any in-memory cache
 * when the active account changes. Kept here (rather than inline at each
 * call site) so every cache that's account-scoped is invalidated
 * consistently -- adding a new account-scoped cache means adding its
 * prefix here, not re-deriving the list ad hoc.
 */
export const ACCOUNT_SCOPED_CACHE_PREFIXES = [
  "avatar:",
  "wallet:notifications",
  "bridge:in-flight",
];

export interface SwitchAccountResult {
  previousAccountId: string | null;
  nextAccountId: string;
  /** In-memory cache keys that should be evicted/invalidated by the caller (e.g. a React Query/SWR cache), derived from `ACCOUNT_SCOPED_CACHE_PREFIXES` plus the previous account's id so any cache entry keyed by it is also dropped. */
  invalidatedCacheKeyPrefixes: string[];
}

/**
 * Switches the active account for `network`, persisting the choice and
 * returning which cache-key prefixes the caller must invalidate. Does not
 * touch any pending-transaction tracking -- those are keyed by transaction
 * id, not by active account, so a switch must never cancel or hide one.
 */
export function switchAccount(
  network: StellarNetwork,
  nextAccountId: string,
  storage: Storage | null = getStorage(),
): SwitchAccountResult {
  const previousAccountId = loadLastAccount(network, storage);
  persistLastAccount(network, nextAccountId, storage);
  const invalidatedCacheKeyPrefixes = previousAccountId && previousAccountId !== nextAccountId
    ? [...ACCOUNT_SCOPED_CACHE_PREFIXES, previousAccountId]
    : [...ACCOUNT_SCOPED_CACHE_PREFIXES];
  return { previousAccountId, nextAccountId, invalidatedCacheKeyPrefixes };
}
