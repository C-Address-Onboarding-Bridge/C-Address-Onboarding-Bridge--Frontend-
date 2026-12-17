/**
 * Network scoping helpers for locally stored data (#693). Kept free of any
 * Stellar SDK import so storage modules stay lightweight (`types.ts` has no
 * imports of its own).
 */
import { parseAppNetwork } from "./types";

export type StellarNetwork = "mainnet" | "testnet";

/**
 * Resolves the configured network. Uses the same parser and the same
 * `testnet` default as `APP_NETWORK` (`parseAppNetwork` in types.ts), so a
 * storage bucket is always the one for the network the UI shows. It reads the
 * variable on every call, rather than reusing `APP_NETWORK`, so tests can
 * change it with `vi.stubEnv`.
 */
export function getNetwork(): StellarNetwork {
  return fromLinkNetwork(parseAppNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK));
}

/** Maps a storage network to the `TESTNET` / `PUBLIC` form used in funding links. */
export function toLinkNetwork(network: StellarNetwork): "TESTNET" | "PUBLIC" {
  return network === "testnet" ? "TESTNET" : "PUBLIC";
}

/** Inverse of {@link toLinkNetwork}: the storage network for a `TESTNET` / `PUBLIC` value. */
export function fromLinkNetwork(network: "TESTNET" | "PUBLIC"): StellarNetwork {
  return network === "PUBLIC" ? "mainnet" : "testnet";
}
