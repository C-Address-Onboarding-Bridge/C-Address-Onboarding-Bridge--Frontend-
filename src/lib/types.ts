/** Distinguishes a classic G-address from a Soroban C-address. */
export type AddressType = "G" | "C";

/** Returns the address type prefix character for a given address. */
export function getAddressType(address: string): AddressType | null {
  if (!address) return null;
  const prefix = address.charAt(0).toUpperCase();
  if (prefix === "G") return "G";
  if (prefix === "C") return "C";
  return null;
}

/** Wallet connection state, including the resolved address and network. */
export interface WalletState {
  address: string | null;
  publicKey: string | null;
  network: StellarNetwork;
  isConnected: boolean;
}

/**
 * Lifecycle state of a bridge transaction.
 *
 * Named rather than inlined so every producer and consumer references one
 * cached union instead of re-declaring (and making the checker re-instantiate)
 * a structurally identical anonymous one. It also means adding a state is a
 * one-line change that the compiler propagates everywhere. (#346)
 */
export type BridgeTransactionStatus =
  | "pending"
  | "confirmed"
  | "failed"
  | "expired"
  | "not_found";

/**
 * How funds moved. `g-to-c`/`fiat`/`cex` are the bridge flows; the rest are
 * the Horizon operation types a plain account history can contain. (#720)
 */
export type BridgeTransactionKind =
  | "g-to-c"
  | "fiat"
  | "cex"
  | "payment"
  | "path-payment"
  | "create-account"
  | "account-merge"
  | "contract-transfer";

/** Fiat on-ramp providers the app can quote against. */
export type OnrampProvider = "moonpay" | "transak";

/** Narrows an OnrampProvider to a string the UI can display. */
export function isOnrampProvider(value: unknown): value is OnrampProvider {
  return value === "moonpay" || value === "transak";
}

/** A recorded bridge transaction with its current lifecycle state. */
export interface BridgeTransactionData {
  id: string;
  fromAddress: string;
  toAddress: string;
  amount: string;
  asset: string;
  status: BridgeTransactionStatus;
  timestamp: number;
  type: BridgeTransactionKind;
  hash?: string;
  memo?: string;
}

/**
 * Narrows a transaction status to the terminal states: confirmed, failed, or
 * the "never landed" states expired/not_found. (#1023)
 */
export function isTerminalStatus(
  status: BridgeTransactionStatus
): status is "confirmed" | "failed" | "expired" | "not_found" {
  return (
    status === "confirmed" ||
    status === "failed" ||
    status === "expired" ||
    status === "not_found"
  );
}

/** An asset balance for a Stellar account. */
export interface Balance {
  asset: string;
  amount: string;
  contractId?: string;
}

/** A fiat-to-crypto quote returned by an on-ramp provider. */
export interface OnrampQuote {
  sourceAmount: string;
  destinationAmount: string;
  fee: string;
  provider: OnrampProvider;
  fiatCurrency: string;
  cryptoCurrency: string;
}

/** Configuration for a centralised exchange shown on the /cex route. */
export interface CexConfig {
  readonly name: string;
  readonly logo: string;
  readonly supportedNetworks: readonly string[];
  readonly minWithdrawal: string;
  readonly fee: string;
  readonly withdrawalUrl: string;
}

export const STELLAR_NETWORK = {
  PUBLIC: "PUBLIC",
  TESTNET: "TESTNET",
} as const;

/** The set of supported Stellar network identifiers. */
export type StellarNetwork = keyof typeof STELLAR_NETWORK;

/**
 * The networks this app is able to transact on. Alias of {@link StellarNetwork},
 * kept as a distinct name because it reads more clearly next to
 * {@link WalletNetworkState}, where "the app's networks" and "whatever the
 * wallet happens to be on" are genuinely different sets. (#289)
 */
export type AppNetwork = StellarNetwork;

/**
 * Everything the wallet's network can actually be, from the app's point of view:
 *
 * - `"PUBLIC"` / `"TESTNET"` — a network the app supports
 * - `"UNSUPPORTED"` — the wallet reported a real network the app can't use
 *   (Futurenet, Standalone, a custom passphrase…)
 * - `"UNKNOWN"` — the network could not be read from the wallet at all
 *
 * The last two must stay distinct from `"TESTNET"`: coercing them silently made
 * a Futurenet wallet look like a genuine testnet session, so the app queried the
 * wrong Horizon and built transactions with the wrong passphrase. (#289)
 */
export type WalletNetworkState = AppNetwork | "UNSUPPORTED" | "UNKNOWN";

/** Narrows a wallet network state to one the app can build transactions on. */
export function isSupportedNetwork(state: WalletNetworkState): state is AppNetwork {
  return state === "PUBLIC" || state === "TESTNET";
}

// SDF does not operate a free public mainnet Soroban RPC, so PUBLIC must be
// configured explicitly; getSorobanRpcServer throws a clear error if it's
// unset rather than resolving to a non-existent hostname. TESTNET defaults to
// the official SDF endpoint but can still be overridden per-environment.
export const SOROBAN_RPC_URL = {
  PUBLIC: process.env.NEXT_PUBLIC_SOROBAN_RPC_URL_PUBLIC ?? "",
  TESTNET: process.env.NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET ?? "https://soroban-testnet.stellar.org",
} as const;

// Horizon endpoints default to SDF's public hosts but can be overridden per
// environment via NEXT_PUBLIC_HORIZON_URL_PUBLIC / NEXT_PUBLIC_HORIZON_URL_TESTNET
// so operators can point the app at their own Horizon instance. (#689)
export const HORIZON_URL = {
  PUBLIC: process.env.NEXT_PUBLIC_HORIZON_URL_PUBLIC ?? "https://horizon.stellar.org",
  TESTNET: process.env.NEXT_PUBLIC_HORIZON_URL_TESTNET ?? "https://horizon-testnet.stellar.org",
} as const;

// Optional transaction-status service (stellar.ts). When set, its origin must
// be allowed by the CSP connect-src or status polling is blocked. (#882)
export const TRANSACTION_STATUS_URL =
  process.env.NEXT_PUBLIC_TRANSACTION_STATUS_URL ?? "";

/**
 * Returns a descriptive configuration error when a required URL is empty, or
 * `null` when the value is usable. Callers surface the message instead of
 * letting an empty string resolve to a non-existent hostname. (#689)
 */
export function getConfigError(name: string, url: string): string | null {
  if (!url || url.trim() === "") {
    return `Missing configuration: ${name} is not set. Provide it via the corresponding NEXT_PUBLIC_* environment variable.`;
  }
  return null;
}

export const BRIDGE_CONTRACT_ID = process.env.NEXT_PUBLIC_BRIDGE_CONTRACT_ID || "";

/**
 * Maximum number of recipients accepted in a single batch_fund_c_address
 * call (#465). Mirrors `MAX_BATCH_SIZE` in the bridge contract and the
 * `/fund/batch` request schema in the backend API (both 100). The UI copy
 * is derived from this constant. (#730)
 */
export const MAX_BATCH_RECIPIENTS = 100;

/**
 * Parses a `NEXT_PUBLIC_STELLAR_NETWORK` value. This is the only parser for
 * that variable: `APP_NETWORK` below and `getNetwork()` in `network.ts` (the
 * per-network storage buckets) both go through it, so the network shown in
 * the UI and the bucket data is stored in can never disagree. (#693)
 *
 * `"PUBLIC"` or `"MAINNET"` (any case, surrounding whitespace ignored) selects
 * mainnet. Anything else, including an unset or misspelled value, falls back
 * to `"TESTNET"` so misconfigured deployments never silently send real funds
 * on mainnet.
 */
export function parseAppNetwork(raw: string | undefined): "PUBLIC" | "TESTNET" {
  const value = raw?.trim().toUpperCase();
  return value === "PUBLIC" || value === "MAINNET" ? "PUBLIC" : "TESTNET";
}

/**
 * The Stellar network the app connects to. Driven by the `NEXT_PUBLIC_STELLAR_NETWORK`
 * environment variable via {@link parseAppNetwork}; defaults to `"TESTNET"`.
 *
 * Set in your .env.local:
 *   NEXT_PUBLIC_STELLAR_NETWORK=PUBLIC   # mainnet
 *   NEXT_PUBLIC_STELLAR_NETWORK=TESTNET  # testnet (default)
 */
export const APP_NETWORK: "PUBLIC" | "TESTNET" = parseAppNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK);


/**
 * The exchanges shown on /cex.
 *
 * `as const satisfies` rather than a `: CexConfig[]` annotation: the shape is
 * still checked against {@link CexConfig}, but the literal types survive, so
 * `CEX_LIST[0].name` is `"Binance"` instead of `string`, and the whole
 * structure is frozen at the type level — no widening pass, no accidental
 * `CEX_LIST.push(...)` from a component. (#346)
 */
export const CEX_LIST = [
  {
    name: "Binance",
    logo: "/cex/binance.svg",
    supportedNetworks: ["Stellar"],
    minWithdrawal: "10 USDC",
    fee: "0.1 USDC",
    withdrawalUrl: "https://www.binance.com/en/withdraw",
  },
  {
    name: "Coinbase",
    logo: "/cex/coinbase.svg",
    supportedNetworks: ["Stellar", "Polygon"],
    minWithdrawal: "5 USDC",
    fee: "0.05 USDC",
    withdrawalUrl: "https://www.coinbase.com/withdraw",
  },
  {
    name: "Kraken",
    logo: "/cex/kraken.svg",
    supportedNetworks: ["Stellar"],
    minWithdrawal: "15 USDC",
    fee: "0.15 USDC",
    withdrawalUrl: "https://www.kraken.com/withdraw",
  },
] as const satisfies readonly CexConfig[];
