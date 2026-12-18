import {
  TransactionBuilder,
  Operation,
  BASE_FEE,
  Networks,
  Asset,
  Horizon,
  rpc,
  Account,
  StrKey,
  Keypair,
  Contract,
  Address,
  scValToNative,
} from "@stellar/stellar-sdk";
import { isValidContract, isValidEd25519PublicKey } from "./strkey";
import {
  BRIDGE_CONTRACT_ID,
  HORIZON_URL,
  SOROBAN_RPC_URL,
  type BridgeTransactionStatus,
  type BridgeTransactionKind,
  type StellarNetwork,
  type WalletNetworkState,
  type BridgeTransactionData,
  isSupportedNetwork,
} from "./types";
import { withSequenceRetry } from "./sequenceManager";

export type { AppNetwork, WalletNetworkState, BridgeTransactionData } from "./types";

// ---------------------------------------------------------------------------
// Stellar Wallets Kit — multi-wallet abstraction (#459)
// ---------------------------------------------------------------------------
// We lazily initialise the kit only in the browser, so SSR and tests that do
// not exercise wallet paths never import the kit's browser-only DOM code.
// ---------------------------------------------------------------------------

/** The wallet ID stored in the session. Null means no wallet has been chosen yet. */
export type WalletId = string | null;

/** Lazy singleton kit reference. Populated by initWalletKit(). */
let _kitReady = false;

// ---------------------------------------------------------------------------
// E2E test hook (#669)
// ---------------------------------------------------------------------------
// The Stellar Wallets Kit's connect modal and its Freighter module both need
// a real browser extension to do anything — there is no supported way to
// drive them deterministically in CI. e2e/fixtures/mock-wallet.ts injects
// `window.__E2E_WALLET__` via page.addInitScript before the app loads; every
// kit touchpoint below checks for it first and, when present, resolves with
// the configured wallet instead of calling the kit. Signing uses the
// Keypair already imported above against a disposable, friendbot-funded
// testnet account the e2e fixture creates per run, so this path never
// handles a real user's secret key.
export interface E2EWalletConfig {
  address: string;
  secret: string;
  network: StellarNetwork;
  walletId: string;
  shouldRejectSign?: boolean;
}

/** Whether openWalletSelectionModal has "connected" the e2e wallet this session. */
let _e2eConnected = false;

function e2eWalletConfig(): E2EWalletConfig | undefined {
  // E2E wallet config is only allowed in development/test builds.
  // In production (NODE_ENV === "production"), this path is always disabled.
  if (typeof window === "undefined" || (typeof process !== "undefined" && process.env.NODE_ENV === "production")) {
    return undefined;
  }
  return (window as unknown as { __E2E_WALLET__?: E2EWalletConfig }).__E2E_WALLET__;
}

/**
 * Initialise the Stellar Wallets Kit with the standard set of modules.
 *
 * Safe to call multiple times — subsequent calls are no-ops.
 * Must be called client-side only (not during SSR).
 *
 * @param selectedWalletId - Previously persisted wallet ID to restore, if any.
 */
export async function initWalletKit(selectedWalletId?: string | null): Promise<void> {
  if (_kitReady || typeof window === "undefined") return;

  const [
    { StellarWalletsKit },
    { FreighterModule },
    { xBullModule },
    { LobstrModule },
    { AlbedoModule },
    { RabetModule },
  ] = await Promise.all([
    import("@creit.tech/stellar-wallets-kit/sdk"),
    import("@creit.tech/stellar-wallets-kit/modules/freighter"),
    import("@creit.tech/stellar-wallets-kit/modules/xbull"),
    import("@creit.tech/stellar-wallets-kit/modules/lobstr"),
    import("@creit.tech/stellar-wallets-kit/modules/albedo"),
    import("@creit.tech/stellar-wallets-kit/modules/rabet"),
  ]);

  StellarWalletsKit.init({
    modules: [
      new FreighterModule(),
      new xBullModule(),
      new LobstrModule(),
      new AlbedoModule(),
      new RabetModule(),
    ],
    selectedWalletId: selectedWalletId ?? undefined,
  });

  _kitReady = true;
}

/**
 * Open the Stellar Wallets Kit auth modal and resolve with the selected address.
 * Returns null when the user dismisses without connecting.
 *
 * Initialises the kit on first call.
 */
export async function openWalletSelectionModal(): Promise<{ address: string; walletId: string } | null> {
  if (typeof window === "undefined") return null;

  const e2e = e2eWalletConfig();
  if (e2e) {
    _e2eConnected = true;
    return { address: e2e.address, walletId: e2e.walletId };
  }

  const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");

  if (!_kitReady) {
    await initWalletKit();
  }

  try {
    const { address } = await StellarWalletsKit.authModal();
    // After authModal resolves, the selected module is set on the kit.
    const walletId = StellarWalletsKit.selectedModule.productId;
    return { address, walletId };
  } catch {
    // User dismissed the modal or an error occurred.
    return null;
  }
}

/**
 * Return the currently active wallet's productId, or null if no wallet is set.
 * This is a synchronous helper that reads from in-memory kit state.
 */
export function getActiveWalletId(): string | null {
  if (!_kitReady || typeof window === "undefined") return null;
  // The kit exposes selectedModule as a getter that throws if nothing is set.
  // We can't call it synchronously without dynamic import in ESM, so return
  // null here; callers should use the selectedWalletId from the session instead.
  return null;
}

/**
 * Seconds a built transaction stays valid before the network rejects it.
 *
 * The clock starts at `build()`, before the wallet prompt is even shown, and
 * the round trip to the wallet (reading the request, unlocking, confirming on
 * a hardware device) comes out of the same budget. 30s is comfortably too
 * short for that human-approval step, so Horizon regularly rejected
 * legitimately-signed transactions with `tx_too_late`. 240s gives a generous
 * window for approval while still bounding how long a built-but-unsigned
 * transaction can be replayed. (#931)
 */
export const TRANSACTION_TIMEOUT_SECONDS = 240;

// ─── Network switching (#480) ──────────────────────────────────────────────────
//
// The freighter-api package (v6) exports no network-switching call, but the
// Freighter extension injects `window.freighter` with an optional `setNetwork`
// that dapps can use to request a network change. When that API is absent the
// switcher falls back to "manual": the user changes the network inside
// Freighter and the app's connection poller picks the change up.

export type SwitchNetworkResult = "switched" | "cancelled" | "manual";

interface FreighterInjectedApi {
  setNetwork?: (
    networkPassphrase: string,
    networkName: string,
    networkUrl: string,
    opts?: unknown
  ) => Promise<unknown>;
}

const NETWORK_PARAMS: Record<StellarNetwork, { passphrase: string; name: string; url: string }> = {
  PUBLIC: {
    passphrase: "Public Global Stellar Network ; September 2015",
    name: "Public Global Stellar Network ; September 2015",
    url: HORIZON_URL.PUBLIC,
  },
  TESTNET: {
    passphrase: "Test SDF Network ; September 2015",
    name: "Test SDF Network ; September 2015",
    url: HORIZON_URL.TESTNET,
  },
};

/** How often the switcher re-checks the wallet after requesting a change. */
const SWITCH_POLL_INTERVAL_MS = 500;
/** How long the switcher waits for the wallet to land on the target network. */
const SWITCH_POLL_TIMEOUT_MS = 8_000;

/**
 * Whether a mainnet action needs an explicit warning: the user is on mainnet
 * and the network changed recently, and they haven't acknowledged it yet.
 * Pure so it is unit-testable without rendering the page. (#480)
 *
 * This covers only the recent-switch case. The bridge also asks once per
 * session before any mainnet transaction; see `getMainnetConfirmationReason`
 * in `./mainnetConfirmation`. (#759)
 */
export function shouldWarnOnMainnetAction(
  network: StellarNetwork,
  recentlyChangedNetwork: boolean,
  acknowledged: boolean
): boolean {
  return network === "PUBLIC" && recentlyChangedNetwork && !acknowledged;
}

/**
 * Asks the wallet to switch to `target` and waits for it to confirm.
 *
 * - `"switched"` — the wallet accepted and is now on `target`.
 * - `"cancelled"` — the wallet declined the prompt or never landed on the
 *   target within the timeout.
 * - `"manual"` — the injected wallet has no programmatic switch API, so the
 *   user must switch inside Freighter; the app's poller detects the change.
 */
export async function switchWalletNetwork(target: StellarNetwork): Promise<SwitchNetworkResult> {
  const injected = (window as unknown as { freighter?: FreighterInjectedApi }).freighter;
  if (!injected?.setNetwork) {
    return "manual";
  }

  const params = NETWORK_PARAMS[target];
  try {
    await injected.setNetwork(params.passphrase, params.name, params.url);
  } catch {
    // The user declined the prompt inside the wallet.
    return "cancelled";
  }

  // Confirm through the wallet kit (getWalletNetwork), the same path every
  // other network read uses. @stellar/freighter-api is no longer a dependency
  // (#722, #846); the kit's Freighter module reports the same network.
  const deadline = Date.now() + SWITCH_POLL_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if ((await getWalletNetwork()).status === target) {
      return "switched";
    }
    await new Promise((resolve) => setTimeout(resolve, SWITCH_POLL_INTERVAL_MS));
  }
  return "cancelled";
}

export async function getHorizonServer(network: StellarNetwork): Promise<Horizon.Server> {
  const { Horizon } = await import("@stellar/stellar-sdk");
  return new Horizon.Server(HORIZON_URL[network]);
}

/**
 * Get a Soroban RPC server client for `network`.
 *
 * Throws a descriptive error if no RPC URL is configured for the network
 * (see `NEXT_PUBLIC_SOROBAN_RPC_URL_<NETWORK>`).
 */
export async function getSorobanRpcServer(network: StellarNetwork): Promise<rpc.Server> {
  const url = SOROBAN_RPC_URL[network];
  if (!url) {
    throw new Error(
      `No Soroban RPC URL configured for ${network}. Set NEXT_PUBLIC_SOROBAN_RPC_URL_${network} in your environment.`
    );
  }
  const { rpc } = await import("@stellar/stellar-sdk");
  return new rpc.Server(url);
}

/** The network passphrase Horizon/Soroban RPC requests for `network` must sign with. */
export async function getNetworkPassphrase(network: StellarNetwork): Promise<string> {
  return network === "PUBLIC"
    ? "Public Global Stellar Network ; September 2015"
    : "Test SDF Network ; September 2015";
}

/**
 * Connect a wallet. Opens the Stellar Wallets Kit selection modal so the user
 * can choose Freighter, xBull, Lobstr, Albedo, Rabet, or any other supported
 * wallet. Returns the connected public key, or null when the user cancels.
 *
 * Replaces the previous direct Freighter call so all wallet interaction is
 * routed through the kit's abstraction layer. (#459)
 */
export async function connectWallet(): Promise<string | null> {
  try {
    const result = await openWalletSelectionModal();
    return result?.address ?? null;
  } catch (e) {
    console.error("Failed to connect wallet:", e);
    return null;
  }
}

/**
 * Check whether the kit has an active, connected address.
 *
 * The kit keeps the selected address in memory across renders; we use that
 * as the "is connected" signal rather than polling every individual wallet
 * provider, which is both faster and avoids permission-prompt loops. (#459)
 */
export async function checkConnection(): Promise<boolean> {
  if (e2eWalletConfig()) return _e2eConnected;
  if (!_kitReady || typeof window === "undefined") return false;
  try {
    const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
    // selectedModule is a getter that throws once nothing has been chosen —
    // caught below and treated the same as "not connected".
    return !!StellarWalletsKit.selectedModule;
  } catch {
    return false;
  }
}

/**
 * Return the public key for the currently connected wallet, or null.
 */
export async function getWalletAddress(): Promise<string | null> {
  const e2e = e2eWalletConfig();
  if (e2e) return _e2eConnected ? e2e.address : null;
  if (typeof window === "undefined") return null;
  try {
    if (!_kitReady) {
      await initWalletKit();
    }
    const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
    const result = await StellarWalletsKit.getAddress();
    return result.address;
  } catch {
    return null;
  }
}

export interface WalletNetworkInfo {
  /** What the app can do with the wallet's current network. */
  status: WalletNetworkState;
  /**
   * The raw, upper-cased network name Freighter reported (e.g. "FUTURENET",
   * "STANDALONE"). Null when the network could not be read at all. Used to name
   * the actual network in the "unsupported network" notice.
   */
  name: string | null;
}

/**
 * Reads the wallet's current network *without* collapsing it into the app's
 * two-value union.
 *
 * Freighter can report FUTURENET, STANDALONE or any custom network, and the
 * query itself can fail. Previously all of those became "TESTNET", so a
 * Futurenet user saw a confident "Testnet" label, had balances read off the
 * wrong chain, and got transactions built with the testnet passphrase — with
 * every resulting error pointing away from the real cause. (#289)
 *
 * Now delegates to whichever wallet the user selected via the kit. (#459)
 */
export async function getWalletNetwork(): Promise<WalletNetworkInfo> {
  const e2e = e2eWalletConfig();
  if (e2e) return { status: e2e.network, name: e2e.network };
  try {
    if (!_kitReady) {
      await initWalletKit();
    }
    const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
    const result = await StellarWalletsKit.getNetwork();
    // The wallet can report failures in-band via `error` as well as by throwing.
    if (result && typeof result === "object" && "error" in result && result.error) {
      return { status: "UNKNOWN", name: null };
    }
    const name = String(result.network ?? "").toUpperCase();
    const reported = name as WalletNetworkState;
    if (isSupportedNetwork(reported)) {
      return { status: reported, name };
    }
    return { status: "UNSUPPORTED", name: name || null };
  } catch {
    // Couldn't query the wallet — do NOT pretend it's testnet.
    return { status: "UNKNOWN", name: null };
  }
}

/**
 * The wallet's current network state, including the "unsupported network" and
 * "couldn't read the network" cases. Callers must handle all four values;
 * see {@link WalletNetworkState}. (#289)
 */
export async function getCurrentNetwork(): Promise<WalletNetworkState> {
  return (await getWalletNetwork()).status;
}

/**
 * Human-readable label for a wallet network state, for badges and notices.
 */
export function formatNetworkLabel(
  status: WalletNetworkState,
  name?: string | null
): string {
  switch (status) {
    case "PUBLIC":
      return "Mainnet";
    case "TESTNET":
      return "Testnet";
    case "UNSUPPORTED":
      return name ? `${name.charAt(0)}${name.slice(1).toLowerCase()}` : "Unsupported";
    case "UNKNOWN":
      return "Unknown";
  }
}

// Validate against the SDK's StrKey, which enforces the correct base32
// alphabet (A-Z, 2-7 — no 0/1/8/9) and the trailing CRC16 checksum. A
// hand-rolled regex cannot verify the checksum and, as [G|C] showed, is easy
// to get subtly wrong (that character class also accepted a leading '|').
export function isValidStellarAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address);
}

// int64 max, in stroops (the largest amount the Stellar XDR can represent).
const MAX_AMOUNT_STROOPS = 9223372036854775807n;

export function isValidStellarAmount(amount: string): boolean {
  if (!amount || typeof amount !== "string") return false;
  if (!/^\d+(\.\d{1,7})?$/.test(amount)) return false;
  const [intPart, fracPart = ""] = amount.split(".");
  // Compare in stroops as a BigInt so very large integer strings (e.g. a
  // 20-digit value) aren't only approximated by a float comparison, and so
  // amounts above int64 max are rejected before the SDK throws on them.
  const stroops = BigInt(intPart) * 10_000_000n + BigInt(fracPart.padEnd(7, "0"));
  return stroops > 0n && stroops <= MAX_AMOUNT_STROOPS;
}

/** Whether `address` is a valid Soroban contract address (a `C...` StrKey). */
export function isCAddress(address: string): boolean {
  return StrKey.isValidContract(address);
}

/** Whether `address` is a valid Stellar account address (a `G...` ed25519 StrKey). */
export function isGAddress(address: string): boolean {
  return StrKey.isValidEd25519PublicKey(address);
}

export interface PaymentResult {
  hash: string;
  successful: boolean;
}

export interface AccountBalances {
  total: string;
  balances: { asset: string; amount: string; asset_issuer?: string }[];
  /** True when the account does not exist on-chain (unfunded). (#293) */
  unfunded?: boolean;
  /**
   * Horizon's `subentry_count`: trustlines, offers, signers and data entries,
   * each of which raises the account's minimum XLM reserve by one base
   * reserve (0.5 XLM). Defaults to 0 for callers (and test fixtures) that
   * don't fetch it, which is only accurate for a plain unfunded/no-trustline
   * account. (#925)
   */
  subentryCount?: number;
  /** Sponsored-reserve entries this account sponsors for others; each adds one base reserve. (#925) */
  numSponsoring?: number;
  /** Entries this account's own reserve requirement is sponsored away from; each removes one base reserve. (#925) */
  numSponsored?: number;
}

interface HorizonBalance {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  /** Present on every balance entry; "0" when nothing is offered for sale. (#925) */
  selling_liabilities?: string;
}

/**
 * Canonical issuers for supported non-native assets, keyed by network.
 * Used by `resolveAsset` to reject a trustline that shares an asset code with
 * a canonical asset but belongs to a different (potentially fake) issuer.
 *
 * Circle USDC:
 *   PUBLIC  — GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN
 *   TESTNET — GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
 */
export const CANONICAL_ISSUERS: Readonly<Record<string, Partial<Record<StellarNetwork, string>>>> = {
  USDC: {
    PUBLIC: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    TESTNET: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  },
};

interface HorizonCollection<T> {
  _embedded?: { records?: T[] };
}

/** Make lightweight Horizon reads without loading the Stellar SDK client. */
async function fetchHorizonJson<T>(network: StellarNetwork, path: string): Promise<T> {
  const response = await fetch(`${HORIZON_URL[network].replace(/\/+$/, "")}${path}`);
  if (!response.ok) {
    const error = new Error(`Horizon request failed (${response.status})`) as Error & {
      response: { status: number };
    };
    error.response = { status: response.status };
    throw error;
  }
  return (await response.json()) as T;
}

interface HorizonPayment {
  id: string;
  type?: string;
  from?: string;
  to?: string;
  /** Present on payment operations. Absent on create_account operations. (#294) */
  amount?: string;
  /** Starting balance funded to a new account via create_account. (#294) */
  starting_balance?: string;
  asset_type?: string;
  asset_code?: string;
  /**
   * May be absent on older Horizon responses.  When missing we treat the
   * transaction as pending rather than confirmed or failed. (#294)
   */
  transaction_successful?: boolean;
  created_at?: string;
  /** Opaque pagination cursor, used by fetchTransactionsForRange to page forward. (#938) */
  paging_token?: string;
  transaction_hash?: string;
  funder?: string;
  account?: string;
  /** Destination of an account_merge operation. (#720) */
  into?: string;
  /** Token movements of an invoke_host_function (e.g. SAC transfer). (#720) */
  asset_balance_changes?: Array<{
    asset_type?: string;
    asset_code?: string;
    type?: string;
    from?: string;
    to?: string;
    amount?: string;
  }>;
}

/**
 * Maps a Horizon payments-endpoint record to a transaction row, classifying
 * it by operation type. Returns null for records that move no funds (e.g. an
 * invoke_host_function with no token transfer). (#720)
 */
function mapHorizonPayment(p: HorizonPayment): BridgeTransactionData | null {
  let type: BridgeTransactionKind;
  let fromAddress = p.from || "";
  let toAddress = p.to || "";
  let amount = p.amount || "0";
  let asset = p.asset_type === "native" ? "XLM" : (p.asset_code || "XLM");

  switch (p.type) {
    case "payment":
      type = "payment";
      break;
    case "path_payment_strict_send":
    case "path_payment_strict_receive":
      type = "path-payment";
      break;
    // create_account operations use `funder`/`account` and `starting_balance`
    // instead of the `from`/`to`/`amount` fields present on payment ops. (#294)
    case "create_account":
      type = "create-account";
      fromAddress = p.funder || "";
      toAddress = p.account || "";
      amount = p.starting_balance || "0";
      asset = "XLM";
      break;
    case "account_merge":
      type = "account-merge";
      fromAddress = p.account || "";
      toAddress = p.into || "";
      asset = "XLM";
      break;
    case "invoke_host_function": {
      const transfer = p.asset_balance_changes?.find((c) => c.type === "transfer");
      if (!transfer) return null;
      fromAddress = transfer.from || "";
      toAddress = transfer.to || "";
      amount = transfer.amount || "0";
      asset = transfer.asset_type === "native" ? "XLM" : (transfer.asset_code || "XLM");
      // A SAC transfer from a classic account into a contract account is the
      // G → C bridge this app performs.
      type = isGAddress(fromAddress) && isCAddress(toAddress) ? "g-to-c" : "contract-transfer";
      break;
    }
    default:
      return null;
  }

  // When `transaction_successful` is absent (older Horizon versions) we
  // treat the record as pending rather than assuming it failed. (#294)
  let status: BridgeTransactionStatus;
  if (p.transaction_successful === undefined || p.transaction_successful === null) {
    status = "pending";
  } else {
    status = p.transaction_successful ? "confirmed" : "failed";
  }

  return {
    id: p.id,
    fromAddress,
    toAddress,
    amount,
    asset,
    status,
    timestamp: new Date(p.created_at || Date.now()).getTime(),
    type,
    hash: p.transaction_hash,
  };
}

/**
 * Short-lived shared cache for account balances, keyed on `address:network`.
 *
 * Both the Bridge page ("Use connected wallet" check) and the Dashboard
 * (mount + 30s poll) fetch balances for the same connected address. Without a
 * shared cache, navigating between these pages triggers a fresh Horizon
 * round-trip even when the data was fetched seconds earlier.
 *
 * The TTL is deliberately short: staleness is bounded to BALANCE_CACHE_TTL_MS,
 * and it stays well under the Dashboard's 30s poll interval so the poll still
 * refetches fresh data on every tick. Entries store the in-flight promise, so
 * concurrent callers within the window share a single request; failed fetches
 * are evicted so the fallback value is never served from cache.
 */
const BALANCE_CACHE_TTL_MS = 10_000; // 10 seconds

interface BalanceCacheEntry {
  promise: Promise<AccountBalances>;
  fetchedAt: number;
}

const balanceCache = new Map<string, BalanceCacheEntry>();

async function loadAccountBalances(
  address: string,
  network: StellarNetwork
): Promise<AccountBalances> {
  const account = await fetchHorizonJson<{
    balances?: HorizonBalance[];
    subentry_count?: number;
    num_sponsoring?: number;
    num_sponsored?: number;
  }>(network, `/accounts/${encodeURIComponent(address)}`);
  const balances = (account.balances ?? []).map((b) => ({
    asset: b.asset_type === "native" ? "XLM" : (b.asset_code || "unknown"),
    amount: b.balance,
    ...(b.asset_issuer ? { asset_issuer: b.asset_issuer } : {}),
  }));
  const total = balances.find((b) => b.asset === "XLM")?.amount || "0";
  return {
    total,
    balances,
    subentryCount: account.subentry_count ?? 0,
    numSponsoring: account.num_sponsoring ?? 0,
    numSponsored: account.num_sponsored ?? 0,
  };
}

/**
 * Inspect an error thrown by Horizon's loadAccount to determine whether it
 * represents an unfunded (non-existent) account or a genuine network/server
 * error.  Horizon returns HTTP 404 with `extras.result_codes` absent for
 * accounts that have never received a funding payment. (#293)
 */
function isUnfundedAccountError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { response?: { status?: number } };
  return e.response?.status === 404;
}

/**
 * Check whether an error thrown by `fetchHorizonJson` is a 404 "not found"
 * response (the transaction/account hasn't been ingested yet). Mirrors the
 * `isNotFound` helper in the server-side status route (`status/route.ts`).
 */
function isHorizonNotFound(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { response?: { status?: number } };
  return e.response?.status === 404;
}

async function withBalanceFallback(
  promise: Promise<AccountBalances>
): Promise<AccountBalances> {
  try {
    return await promise;
  } catch (err) {
    // Distinguish unfunded accounts from real errors so callers can surface
    // a friendlier "account not yet funded" message instead of a generic
    // error. (#293)
    if (isUnfundedAccountError(err)) {
      return { total: "0", balances: [], unfunded: true };
    }
    // Any other failure (5xx, network error) is surfaced to the caller rather
    // than masked as a 0 balance, so an outage is never shown as "0 XLM". (#719)
    throw err;
  }
}

export async function getAccountBalances(
  address: string,
  network: "PUBLIC" | "TESTNET"
): Promise<AccountBalances> {
  // Reject structurally invalid addresses before hitting the network.
  // An empty or malformed address would produce an opaque Horizon 400/404
  // that obscures the real cause and could log confusing errors.
  if (!isValidStellarAddress(address)) {
    return { total: "0", balances: [] };
  }

  const key = `${address}:${network}`;
  const now = Date.now();

  const cached = balanceCache.get(key);
  if (cached && now - cached.fetchedAt < BALANCE_CACHE_TTL_MS) {
    return withBalanceFallback(cached.promise);
  }

  const promise = loadAccountBalances(address, network);
  balanceCache.set(key, { promise, fetchedAt: now });

  // Evict on failure so the "0 balance" fallback is not served from cache and
  // the next call retries against the network.
  promise.catch(() => {
    if (balanceCache.get(key)?.promise === promise) {
      balanceCache.delete(key);
    }
  });

  return withBalanceFallback(promise);
}

/**
 * Clears the account-balances cache. Primarily for tests; call sites rely on
 * the short TTL rather than manual invalidation.
 */
export function clearAccountBalancesCache(): void {
  balanceCache.clear();
}

/**
 * Returns the spendable XLM balance for `address` and whether `amount` fits
 * within it after subtracting reserves, selling liabilities, and a standard
 * transaction fee. (#577)
 *
 * Reserve = (2 + subentry_count + num_sponsoring - num_sponsored) × 0.5 XLM
 * Spendable = balance − reserve − selling_liabilities − fee
 */
export async function getSpendableBalance(
  address: string,
  amount: string,
  network: StellarNetwork
): Promise<{ spendable: string; sufficient: boolean }> {
  const BASE_RESERVE_XLM = 0.5;
  const BASE_ENTRIES = 2;
  const FEE_XLM = 0.00001; // 100 stroops

  const server = await getHorizonServer(network);
  const account = await server.loadAccount(address);

  const native = (account.balances as HorizonBalance[]).find(
    (b) => b.asset_type === "native"
  );
  const balance = Number(native?.balance ?? "0");
  const liabilities = Number((native as { selling_liabilities?: string })?.selling_liabilities ?? "0");

  const subentries = Number((account as unknown as { subentry_count?: number }).subentry_count ?? 0);
  const sponsored = Number((account as unknown as { num_sponsored?: number }).num_sponsored ?? 0);
  const sponsoring = Number((account as unknown as { num_sponsoring?: number }).num_sponsoring ?? 0);

  const reserve = (BASE_ENTRIES + subentries + sponsoring - sponsored) * BASE_RESERVE_XLM;
  const spendable = Math.max(0, balance - reserve - liabilities - FEE_XLM);

  // Round to 5 decimal places to match Stellar's stroop precision display.
  const spendableStr = spendable.toFixed(5).replace(/\.?0+$/, "") || "0";
  return {
    spendable: spendableStr,
    sufficient: Number(amount) <= spendable,
  };
}

export async function fetchRecentTransactions(
  address: string,
  network: StellarNetwork,
  limit: number = 10
): Promise<BridgeTransactionData[]> {
  // Reject invalid addresses before hitting the network and clamp the
  // limit to a safe range (1–200) to prevent unexpectedly large requests.
  if (!isValidStellarAddress(address)) {
    return [];
  }
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 200);
  const server = await getHorizonServer(network);
  // Errors propagate so an outage is shown as an error, not an empty history. (#720)
  const payments = await server
    .payments()
    .forAccount(address)
    .limit(safeLimit)
    .order("desc")
    .call();

  return (payments.records as HorizonPayment[])
    .map(mapHorizonPayment)
    .filter((tx): tx is BridgeTransactionData => tx !== null);
}

/** Hard cap on pages fetched by fetchTransactionsForRange, regardless of range. */
const MAX_RANGE_PAGES = 20;
const RANGE_PAGE_SIZE = 50;

/**
 * Fetches enough recent payment history to cover a given day range, paging
 * by cursor rather than relying on a single fixed-size page. (#938)
 *
 * The dashboard's range-selectable analytics (7/30/90 days) previously fed
 * off a single `fetchRecentTransactions(..., 10)` call: any account with
 * more than 10 payments in the window saw truncated counts/volume, and
 * switching ranges changed nothing because every bucket older than the
 * 10th payment was zero. This pages forward (oldest-ward) until either a
 * page's oldest record is older than the requested range, a page comes
 * back short (end of history), or MAX_RANGE_PAGES is hit — a sane cap so a
 * very active account can't trigger unbounded Horizon requests.
 */
export async function fetchTransactionsForRange(
  address: string,
  network: StellarNetwork,
  rangeDays: number
): Promise<BridgeTransactionData[]> {
  if (!isValidStellarAddress(address)) {
    return [];
  }
  const cutoff = Date.now() - Math.max(rangeDays, 0) * 24 * 60 * 60 * 1000;
  const server = await getHorizonServer(network);

  const all: BridgeTransactionData[] = [];
  let cursor: string | undefined;

  for (let page = 0; page < MAX_RANGE_PAGES; page++) {
    let call = server.payments().forAccount(address).limit(RANGE_PAGE_SIZE).order("desc");
    if (cursor) call = call.cursor(cursor);
    // Errors propagate so an outage is shown as an error, not an empty
    // history (consistent with fetchRecentTransactions, #720).
    const result = await call.call();
    const records = result.records as HorizonPayment[];
    if (records.length === 0) break;

    for (const record of records) {
      const tx = mapHorizonPayment(record);
      if (tx) all.push(tx);
    }

    const oldest = records[records.length - 1];
    cursor = oldest.paging_token;
    const oldestTimestamp = new Date(oldest.created_at || Date.now()).getTime();

    if (oldestTimestamp < cutoff) break; // Paged far enough back
    if (records.length < RANGE_PAGE_SIZE) break; // End of history
  }

  return all;
}

/**
 * Internal helper that handles the shared transaction-building flow used by
 * both buildAndSubmitPayment and bridgeViaContract:
 *   1. Retries on sequence-number conflicts via withSequenceRetry
 *   2. Constructs the Account and TransactionBuilder
 *   3. Signs the XDR via Freighter
 *   4. Rebuilds the signed transaction and submits it
 *
 * Callers supply the resolved `destination` and `asset` up-front so that the
 * two public functions keep their own destination/asset-resolution logic.
 *
 * @param sourceAddress - The G-address that will sign and pay fees
 * @param destination   - The resolved destination address for the payment
 * @param asset         - The resolved Stellar Asset to send
 * @param amount        - Amount as a decimal string (e.g. "10.5")
 * @param network       - "PUBLIC" or "TESTNET"
 * @param server        - An already-initialised Horizon.Server instance
 * @param passphrase    - The network passphrase for signing/rebuilding
 */
/**
 * Re-fetches the wallet's current network and aborts with a clear,
 * actionable message if it no longer matches `network`. Shared by
 * buildSignAndSubmit and signPreparedTransaction (#929) so both signing
 * paths get the same protection against a network switch happening between
 * the app loading and the "Confirm" click.
 *
 * We call getNetwork() directly (rather than getCurrentNetwork()) so we can
 * distinguish:
 *   a) getNetwork returns undefined (test mock not set up, or extension
 *      returned no data) → treat as "can't verify, proceed"
 *   b) getNetwork returns a different known network → abort
 *   c) getNetwork rejects (Freighter locked, etc.) → abort with UNKNOWN
 */
async function assertWalletOnExpectedNetwork(network: StellarNetwork): Promise<void> {
  try {
    const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
    const netResult = await StellarWalletsKit.getNetwork();
    if (netResult !== undefined && netResult !== null && typeof netResult === "object") {
      // Check for in-band error (e.g. user declined access)
      if ("error" in netResult && (netResult as { error?: unknown }).error) {
        throw new Error(
          `Network changed in Freighter — please retry. ` +
          `Transaction was built for ${network} but Freighter is now on UNKNOWN.`
        );
      }
      // Compare the actual reported network
      const reportedRaw = (netResult as { network?: string }).network;
      const reported = (reportedRaw ?? "").toUpperCase() as WalletNetworkState;
      if (reported && reported !== network) {
        throw new Error(
          `Network changed in Freighter — please retry. ` +
          `Transaction was built for ${network} but Freighter is now on ${reported}.`
        );
      }
    }
    // If netResult is undefined/null, we can't verify the network — proceed
  } catch (networkErr) {
    // Re-throw errors we raised ourselves
    if (networkErr instanceof Error && networkErr.message.includes("Network changed in Freighter")) {
      throw networkErr;
    }
    // getNetwork() itself rejected (Freighter locked, locked extension, etc.)
    throw new Error(
      "Network changed in wallet — please retry. " +
      `Transaction was built for ${network} but wallet is now on UNKNOWN.`
    );
  }
}

/**
 * Runtime shape guard on a wallet-kit signing response. A version mismatch,
 * API change, or compromised extension could return a missing or non-string
 * `signedTxXdr`. The response is untrusted input, so the object itself is
 * checked before anything is read from it: a missing response, or one
 * carrying an `error` field, is rejected even if it also holds something
 * that looks like a signed transaction. Shared by buildSignAndSubmit and
 * signPreparedTransaction (#242, #652, #929).
 */
function extractSignedXdr(signedResult: unknown): string {
  const response: unknown = signedResult;
  const signedXDR =
    typeof response === "object" && response !== null && !("error" in response && response.error)
      ? (response as { signedTxXdr?: unknown }).signedTxXdr
      : undefined;
  if (typeof signedXDR !== "string" || !signedXDR) {
    // Deliberately avoids wallet-API jargon (XDR) so the message stays
    // readable for a user who just saw a malformed wallet response.
    throw new Error(
      "Wallet returned an unexpected response while signing — the signed transaction is missing or empty."
    );
  }
  return signedXDR;
}

async function buildSignAndSubmit(
  sourceAddress: string,
  destination: string,
  asset: Asset,
  amount: string,
  network: StellarNetwork,
  server: Horizon.Server,
  passphrase: string,
  onPhase?: (phase: "signing" | "submitting") => void
): Promise<PaymentResult> {
  const { TransactionBuilder, Operation, Account } = await import("@stellar/stellar-sdk");
  // Bid from recently charged fees (capped) so the transaction is not left
  // waiting during surge-pricing windows. (#301, #758)
  const fee = await getRecommendedFee(network);

  return withSequenceRetry(
    sourceAddress,
    async (getSequence) => {
      const sequence = await getSequence();
      const account = new Account(sourceAddress, (sequence - 1n).toString());

      const tx = new TransactionBuilder(account, {
        fee,
        networkPassphrase: passphrase,
      })
        .addOperation(
          Operation.payment({
            destination,
            asset,
            amount,
          })
        )
        .setTimeout(TRANSACTION_TIMEOUT_SECONDS)
        .build();

      onPhase?.("signing");

      const e2eWallet = e2eWalletConfig();

      // #241 — Re-fetch the wallet's current network immediately before
      // signing, in case the user switched networks in Freighter between the
      // app loading and the "Confirm" click. Under the e2e test hook (#669)
      // there is no real extension to have changed networks underneath us —
      // the fixture's configured network is authoritative, so this is
      // skipped entirely. Shared with signPreparedTransaction (#929).
      if (!e2eWallet) {
        await assertWalletOnExpectedNetwork(network);
      }

      // Use the Stellar Wallets Kit to sign — this works regardless of which
      // wallet (Freighter, xBull, Lobstr, etc.) the user selected. (#459)
      // Under the e2e test hook (#669), sign directly with the disposable
      // testnet keypair the fixture configured instead of going through the
      // kit, which has no real extension to delegate to in CI.
      let signedResult: { signedTxXdr: string };
      if (e2eWallet) {
        if (e2eWallet.shouldRejectSign) {
          throw new Error("User declined access");
        }
        tx.sign(Keypair.fromSecret(e2eWallet.secret));
        signedResult = { signedTxXdr: tx.toXDR() };
      } else {
        const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
        signedResult = await StellarWalletsKit.signTransaction(tx.toXDR(), {
          networkPassphrase: passphrase,
        });
      }

      // #242 — Runtime shape guard on the wallet's response, shared with
      // signPreparedTransaction (#929). (#652)
      const signedXDR = extractSignedXdr(signedResult);

      const signedTx = TransactionBuilder.fromXDR(signedXDR, passphrase);

      onPhase?.("submitting");
      let submitResult;
      try {
        submitResult = await server.submitTransaction(signedTx);
      } catch (submitErr) {
        // Horizon doesn't recognize tx_too_late as a generic failure the user
        // can act on — `classifyError` falls through to "unknown" for it too,
        // since the raw message is just a result code. Translate it into a
        // clear, actionable message here instead. (#931)
        if (isTxTooLateError(submitErr)) {
          throw new Error("Signature took too long — please retry.");
        }
        throw submitErr;
      }
      return {
        hash: submitResult.hash,
        successful: submitResult.successful,
      };
    },
    server,
    network
  );
}

/**
 * Returns true if `error` is Horizon's `tx_too_late` rejection — the
 * transaction's time bounds expired before it was submitted, typically
 * because approving it in the wallet (reading the prompt, unlocking,
 * confirming on a hardware device) took longer than the window. (#931)
 */
export function isTxTooLateError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;

  const e = error as Record<string, unknown>;

  if (typeof e.response === "object" && e.response !== null) {
    const resp = e.response as Record<string, unknown>;
    const data = resp.data as Record<string, unknown> | undefined;
    const extras = data?.extras as Record<string, unknown> | undefined;
    const resultCodes = extras?.result_codes as Record<string, unknown> | undefined;
    if (resultCodes?.transaction === "tx_too_late") return true;
  }

  const msg = String(e.message ?? "");
  return msg.includes("tx_too_late");
}

/** Shortens an address for display in error messages: GABCDEFG…WXYZ. */
function truncateAddress(address: string): string {
  return address.length > 12
    ? `${address.slice(0, 8)}…${address.slice(-4)}`
    : address;
}

/**
 * Reduces an unknown thrown value to a message safe to show directly in a
 * user-facing notification. Failures from Horizon/Soroban RPC and the
 * Stellar SDK can carry raw response bodies (JSON error payloads, result
 * XDR) that were never meant to be read by end users — those are logged to
 * the console for debugging and replaced with `fallback` instead of being
 * rendered verbatim in an alert banner.
 */
export function toSafeErrorMessage(error: unknown, fallback: string): string {
  console.error(error);
  if (!(error instanceof Error) || !error.message) return fallback;
  const looksLikeRawPayload = /[{}]/.test(error.message) || error.message.length > 200;
  return looksLikeRawPayload ? fallback : error.message;
}

/**
 * Verifies that the active wallet account matches the transaction source address
 * before anything is built or signed.
 *
 * The kit signs with whichever account is active; a mismatch produces a
 * tx_bad_auth rejection at submission. Failing here names both addresses and
 * tells the user what to do. (#287)
 */
export async function assertActiveAccountMatches(sourceAddress: string): Promise<void> {
  const active = await getWalletAddress();

  // An empty/null address covers no wallet selected, a locked extension, and
  // a kit error alike: none of them leaves an account that could sign. (#654)
  if (!active) {
    throw new Error(
      "No wallet is connected. Connect (or unlock) your wallet and try again."
    );
  }

  // Refuse rather than substitute the active account: the payment must come
  // from the address the user reviewed, or not be signed at all. (#654)
  if (active !== sourceAddress) {
    throw new Error(
      `Your wallet's active account (${truncateAddress(active)}) does not match the source address (${truncateAddress(sourceAddress)}). ` +
        "Switch accounts in your wallet or use the connected address."
    );
  }
}

/**
 * Resolves the Asset a payment should use, validating any non-native
 * trustline against the source account. Shared by buildAndSubmitPayment and
 * bridgeViaContract so neither can silently substitute a different asset
 * than the one the caller (and UI) asked for.
 */
async function resolveAsset(
  server: Horizon.Server,
  sourceAddress: string,
  assetCode: string,
  network: StellarNetwork
): Promise<Asset> {
  const { Asset } = await import("@stellar/stellar-sdk");
  if (assetCode === "XLM") {
    return Asset.native();
  }

  const account = await server.loadAccount(sourceAddress);
  const balances = account.balances as HorizonBalance[];

  // When a canonical issuer is known for this asset/network, require an exact
  // code+issuer match so a fake token with the same code (e.g. a rogue USDC)
  // cannot be silently used instead of Circle's.  Fail explicitly if the
  // account only holds the non-canonical issuer — using it would send a
  // worthless asset while the UI shows the canonical name. (#921)
  const canonicalIssuer = CANONICAL_ISSUERS[assetCode]?.[network];
  if (canonicalIssuer) {
    const matchingBalance = balances.find(
      (b) => b.asset_code === assetCode && b.asset_issuer === canonicalIssuer
    );
    if (!matchingBalance) {
      throw new Error(
        `No canonical ${assetCode} trustline found for this account. ` +
          `Ensure your account has a trustline to the canonical issuer (${canonicalIssuer}).`
      );
    }
    return new Asset(assetCode, canonicalIssuer);
  }

  // For assets without a configured canonical issuer, fall back to the first
  // matching trustline (existing behaviour).
  const matchingBalance = balances.find((b) => b.asset_code === assetCode);
  if (!matchingBalance) {
    throw new Error(`No ${assetCode} trustline found for this account`);
  }
  return new Asset(assetCode, matchingBalance.asset_issuer);
}

export async function buildAndSubmitPayment(
  sourceAddress: string,
  destinationAddress: string,
  amount: string,
  assetCode: string,
  network: StellarNetwork,
  onPhase?: (phase: "signing" | "submitting") => void
): Promise<PaymentResult> {
  // Defence in depth: re-validate destination and amount independently of
  // whatever UI guard called this. A caller that skips or weakens its own
  // validation must not be able to get an SDK-built, signed, and submitted
  // transaction out of this function with a malformed destination or amount.
  if (!isValidStellarAddress(destinationAddress)) {
    throw new Error("Invalid destination address");
  }
  if (!isValidStellarAmount(amount)) {
    throw new Error("Invalid amount: Stellar amounts support at most 7 decimal places and must be greater than 0");
  }

  // Defence in depth: the UI binds the From field to the connected wallet, but
  // a mismatch here would only surface as tx_bad_auth after signing. (#287)
  await assertActiveAccountMatches(sourceAddress);

  const server = await getHorizonServer(network);
  const passphrase = await getNetworkPassphrase(network);
  const asset = await resolveAsset(server, sourceAddress, assetCode, network);

  return buildSignAndSubmit(
    sourceAddress,
    destinationAddress,
    asset,
    amount,
    network,
    server,
    passphrase,
    onPhase
  );
}

/**
 * Bridges an asset from a classic G-address to a Soroban C-address.
 *
 * Classic Stellar payment operations cannot target a contract address — the
 * protocol's PaymentOp.destination is a MuxedAccount, which has no encoding
 * for C... StrKeys. Moving an asset onto a C-address requires invoking that
 * asset's Stellar Asset Contract via Soroban (simulate + prepareTransaction),
 * which isn't implemented yet (tracked in issue #284). Until that lands, this
 * fails loudly and specifically here instead of letting the SDK reject the
 * built operation with an opaque "destination is invalid", or letting a
 * classic payment silently target the wrong address.
 */
export async function bridgeViaContract(
  sourceAddress: string,
  cAddress: string,
  amount: string,
  assetCode: string,
  network: StellarNetwork,
  onPhase?: (phase: "signing" | "submitting") => void
): Promise<PaymentResult> {
  if (!isValidStellarAmount(amount)) {
    throw new Error("Invalid amount: Stellar amounts support at most 7 decimal places and must be greater than 0");
  }

  if (isCAddress(cAddress)) {
    const reason = BRIDGE_CONTRACT_ID
      ? "the configured bridge contract cannot yet be invoked from this app"
      : "no bridge contract is configured";
    throw new Error(
      `Bridging to a Soroban C-address isn't supported yet: classic Stellar payments can't target contract addresses, and ${reason}. Track progress on this in issue #284.`
    );
  }

  // Forward onPhase so the caller's "Signing..."/"Submitting..." states still
  // fire on this path; without it the UI sits on "Signing..." until the
  // transaction resolves.
  return buildAndSubmitPayment(sourceAddress, cAddress, amount, assetCode, network, onPhase);
}

// Fee cap enforced on a backend-supplied prepared transaction before it is
// ever shown to the wallet for signing (#929). Generous relative to
// getRecommendedFee's own 10 000-stroop cap, but still bounds how much a
// compromised/misconfigured "prepare" endpoint could get the user to pay.
const MAX_PREPARED_TX_FEE_STROOPS = 50_000;

/**
 * Decodes a backend-supplied unsigned transaction XDR and asserts it is safe
 * to hand to the wallet for signing (#929):
 *   - its source account is the connected account the caller expects to sign
 *     with, not some other account the backend substituted
 *   - its fee is within MAX_PREPARED_TX_FEE_STROOPS
 *   - every operation is an invokeHostFunction call against the configured
 *     bridge contract — never a payment, account merge, or a call into any
 *     other contract
 *
 * Fails closed: any operation that isn't a recognised, expected
 * invokeHostFunction against BRIDGE_CONTRACT_ID is rejected, as is a
 * transaction whose contract-id can't be determined at all. A backend (or
 * anyone able to tamper with its response) must not be able to hand the
 * wallet an arbitrary transaction — e.g. a payment draining the account —
 * disguised as a "prepared batch funding" transaction.
 */
function assertPreparedTransactionIsSafe(
  unsignedXdr: string,
  passphrase: string,
  expectedSourceAddress: string
): void {
  const decoded = TransactionBuilder.fromXDR(unsignedXdr, passphrase);
  const tx = "innerTransaction" in decoded ? decoded.innerTransaction : decoded;

  if (tx.source !== expectedSourceAddress) {
    throw new Error(
      `Prepared transaction's source account (${truncateAddress(tx.source)}) does not match the connected account (${truncateAddress(expectedSourceAddress)}) — refusing to sign.`
    );
  }

  if (BigInt(tx.fee) > BigInt(MAX_PREPARED_TX_FEE_STROOPS)) {
    throw new Error(`Prepared transaction's fee (${tx.fee} stroops) is higher than expected — refusing to sign.`);
  }

  if (tx.operations.length === 0) {
    throw new Error("Prepared transaction has no operations — refusing to sign.");
  }

  for (const op of tx.operations) {
    if (op.type !== "invokeHostFunction") {
      throw new Error(`Prepared transaction contains an unexpected "${op.type}" operation — refusing to sign.`);
    }
    if (!BRIDGE_CONTRACT_ID) {
      throw new Error("No bridge contract is configured — refusing to sign a prepared transaction.");
    }
    let invokedContractId: string | null = null;
    try {
      const hostFn = op.func;
      if (hostFn.switch().name === "hostFunctionTypeInvokeContract") {
        const contractAddress = hostFn.invokeContract().contractAddress();
        if (contractAddress.switch().name === "scAddressTypeContract") {
          invokedContractId = StrKey.encodeContract(contractAddress.contractId());
        }
      }
    } catch {
      invokedContractId = null;
    }
    if (invokedContractId !== BRIDGE_CONTRACT_ID) {
      throw new Error("Prepared transaction invokes an unexpected contract — refusing to sign.");
    }
  }
}

/**
 * Signs an already-built, unsigned transaction XDR — e.g. one a backend
 * "prepare" endpoint returned — through the same e2e-aware, kit-abstracted
 * path buildAndSubmitPayment's own signing step uses (#671).
 *
 * Unlike buildSignAndSubmit, this never builds the transaction itself, so
 * before anything is shown to the wallet it decodes the XDR and runs the
 * same network/source/shape guards that path has, plus XDR-content checks
 * of its own (#929): callers that need the active wallet to match a specific
 * address (as batch funding does) must still call assertActiveAccountMatches
 * themselves first, since that checks the *wallet's* active account, not the
 * prepared transaction's.
 */
export async function signPreparedTransaction(
  unsignedXdr: string,
  network: StellarNetwork,
  expectedSourceAddress: string
): Promise<string> {
  const passphrase = await getNetworkPassphrase(network);
  const e2eWallet = e2eWalletConfig();

  assertPreparedTransactionIsSafe(unsignedXdr, passphrase, expectedSourceAddress);

  if (!e2eWallet) {
    await assertWalletOnExpectedNetwork(network);
  }

  let signedResult: { signedTxXdr: string };
  if (e2eWallet) {
    if (e2eWallet.shouldRejectSign) {
      throw new Error("User declined access");
    }
    const tx = TransactionBuilder.fromXDR(unsignedXdr, passphrase);
    tx.sign(Keypair.fromSecret(e2eWallet.secret));
    signedResult = { signedTxXdr: tx.toXDR() };
  } else {
    const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
    signedResult = await StellarWalletsKit.signTransaction(unsignedXdr, {
      networkPassphrase: passphrase,
    });
  }

  return extractSignedXdr(signedResult);
}

export interface ClaimProof {
  message: string;
  signature: string;
  signerAddress?: string;
}

/**
 * Signs a one-time challenge proving the connected wallet controls
 * `claimant`, for attaching to a lock-claim request (#672).
 *
 * PLACEHOLDER SCHEME: the real /locks API this pairs with doesn't exist yet
 * (see src/lib/api.ts's claimLock), so there's no confirmed message format
 * or verification method to match. This signs a plain, human-readable
 * challenge via the wallet kit's SEP-53-style signMessage — a real signature
 * over a real message, so a false claim can't be forged, but the exact
 * message format and signature encoding must be reconciled against
 * whatever the backend actually verifies once that's designed. Under the
 * e2e test hook (#669), signs directly with the disposable keypair via
 * Keypair.sign rather than going through the kit's signMessage.
 */
export async function signClaimProof(claimant: string, lockId: string, network: StellarNetwork): Promise<ClaimProof> {
  const message = `Claim lock ${lockId} as ${claimant} on ${network} at ${Date.now()}`;
  const e2eWallet = e2eWalletConfig();

  if (e2eWallet) {
    if (e2eWallet.shouldRejectSign) {
      throw new Error("User declined access");
    }
    const signature = Keypair.fromSecret(e2eWallet.secret)
      .sign(Buffer.from(message, "utf-8"))
      .toString("base64");
    return { message, signature, signerAddress: e2eWallet.address };
  }

  const { StellarWalletsKit } = await import("@creit.tech/stellar-wallets-kit/sdk");
  const result = await StellarWalletsKit.signMessage(message, { address: claimant });
  if (typeof result.signedMessage !== "string" || !result.signedMessage) {
    throw new Error(
      "Wallet returned an unexpected response while signing — the signed message is missing or empty."
    );
  }
  return { message, signature: result.signedMessage, signerAddress: result.signerAddress };
}

/**
 * Builds a URL to view a transaction, account, or contract on stellar.expert.
 *
 * **Security audit (#338):**
 * - The base URL is always a hardcoded https:// literal for stellar.expert,
 *   derived only from the `network` parameter (which is a validated type).
 * - The `id` is concatenated into the path, not a query param, so URL-injection
 *   via & or # in `id` cannot alter the host or add params. A malicious `id`
 *   can only produce a 404 on stellar.expert, not an open redirect.
 * - Callers (e.g. Dashboard) should validate `id` is a legitimate address or
 *   hash before calling, but the function itself does not allow host/scheme
 *   changes regardless of the `id` value.
 */
export function getExplorerUrl(
  network: StellarNetwork,
  type: "tx" | "account" | "contract",
  id: string
): string {
  const base = network === "PUBLIC"
    ? "https://stellar.expert/explorer/public"
    : "https://stellar.expert/explorer/testnet";
  // Encode the id segment to prevent path-traversal or injection via a
  // crafted id value (e.g. one containing "../" or "?" characters).
  const safeId = encodeURIComponent(id);
  return `${base}/${type}/${safeId}`;
}

/** One base reserve, in stroops: 0.5 XLM. (#925) */
const BASE_RESERVE_STROOPS = 5_000_000n;

/**
 * Converts a Stellar amount string (up to 7 decimal places) to stroops as a
 * `bigint`, avoiding the float rounding a plain `Number` conversion produces
 * (e.g. `0.3 - 0.00002` in floats is `0.29998000000000004`). (#925)
 */
function toStroopsBigInt(amount: string): bigint {
  const [whole, frac = ""] = amount.split(".");
  const fracPadded = (frac + "0000000").slice(0, 7);
  return BigInt(whole || "0") * 10_000_000n + BigInt(fracPadded || "0");
}

/**
 * The account's current minimum XLM reserve, in stroops: on Stellar this is
 * `(2 + subentry_count + num_sponsoring - num_sponsored) × base_reserve`
 * (0.5 XLM per unit), not a flat 1 XLM — an account with a single trustline
 * (e.g. this app's USDC support) already needs 1.5 XLM. (#925)
 */
function minimumReserveStroops(balances: AccountBalances): bigint {
  const units =
    2n +
    BigInt(balances.subentryCount ?? 0) +
    BigInt(balances.numSponsoring ?? 0) -
    BigInt(balances.numSponsored ?? 0);
  // Never negative: sponsorship bookkeeping shouldn't be able to push the
  // reserve below the 2-unit floor every account carries.
  return (units < 2n ? 2n : units) * BASE_RESERVE_STROOPS;
}

/**
 * Human-readable (XLM) minimum balance for display.
 *
 * Without `balances` this falls back to the old flat "1.0" estimate — kept
 * only for callers that don't have fresh account state to hand; prefer
 * passing `balances` (from {@link getAccountBalances}) for an accurate
 * figure, since the real reserve depends on subentry/sponsorship counts that
 * aren't knowable otherwise. (#925)
 */
export function getAccountMinimumBalance(balances?: AccountBalances): string {
  if (!balances) return "1.0";
  const stroops = minimumReserveStroops(balances);
  const whole = stroops / 10_000_000n;
  const frac = stroops % 10_000_000n;
  return frac === 0n ? `${whole}.0` : `${whole}.${frac.toString().padStart(7, "0").replace(/0+$/, "")}`;
}

/** Percentiles of recently charged fees a bid may be taken from. (#758) */
export type FeePercentile = "p50" | "p70" | "p80" | "p90" | "p95" | "p99";

/** Network minimum base fee, in stroops; also the fallback bid. */
export const MIN_BASE_FEE_STROOPS = 100;
/** Default percentile of recently charged fees to bid. (#758) */
export const DEFAULT_FEE_PERCENTILE: FeePercentile = "p70";
/** Default ceiling on a fee bid, in stroops (0.01 XLM). (#758) */
export const DEFAULT_MAX_FEE_STROOPS = 100_000;

const FEE_PERCENTILES: readonly FeePercentile[] = ["p50", "p70", "p80", "p90", "p95", "p99"];

/** The parts of Horizon's `/fee_stats` response the fee bid uses. */
export interface HorizonFeeStats {
  last_ledger_base_fee?: string;
  fee_charged?: Partial<Record<FeePercentile, string>>;
}

export interface FeeBidOptions {
  /** Percentile of `fee_charged` to bid. Default {@link DEFAULT_FEE_PERCENTILE}. */
  percentile?: FeePercentile;
  /** Highest bid, in stroops. Default `NEXT_PUBLIC_MAX_FEE_STROOPS` or {@link DEFAULT_MAX_FEE_STROOPS}. */
  maxFeeStroops?: number;
}

function parseStroops(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value.trim())) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** The configured fee ceiling: `NEXT_PUBLIC_MAX_FEE_STROOPS` when valid, else the default. */
export function getMaxFeeStroops(): number {
  const configured = parseStroops(process.env.NEXT_PUBLIC_MAX_FEE_STROOPS);
  return configured !== null && configured >= MIN_BASE_FEE_STROOPS
    ? configured
    : DEFAULT_MAX_FEE_STROOPS;
}

/**
 * Compute a fee bid from Horizon fee stats: the chosen percentile of fees
 * actually charged in recent ledgers, never below the ledger's base fee and
 * never above the ceiling. Pure, so it is testable without network calls.
 *
 * The base fee alone is the network minimum, which is almost always 100
 * stroops; under surge pricing transactions bidding it wait until they time
 * out. Charged-fee percentiles track what is really being accepted. (#758)
 */
export function computeFeeBid(stats: HorizonFeeStats, options: FeeBidOptions = {}): number {
  const percentile =
    options.percentile && FEE_PERCENTILES.includes(options.percentile)
      ? options.percentile
      : DEFAULT_FEE_PERCENTILE;
  const ceiling = Math.max(
    MIN_BASE_FEE_STROOPS,
    Math.floor(options.maxFeeStroops ?? getMaxFeeStroops())
  );
  const baseFee = parseStroops(stats.last_ledger_base_fee) ?? MIN_BASE_FEE_STROOPS;
  const charged = parseStroops(stats.fee_charged?.[percentile]) ?? baseFee;
  return Math.min(Math.max(charged, baseFee), ceiling);
}

/**
 * Fetch Horizon fee stats and return a fee bid in stroops, as a string (see
 * {@link computeFeeBid}). Falls back to the minimum base fee if the request
 * fails, so the transaction is still submitted rather than blocked. (#301, #758)
 *
 * @param network - "PUBLIC" or "TESTNET"
 * @returns Fee in stroops as a string (e.g. "250")
 */
export async function getRecommendedFee(
  network: StellarNetwork,
  options: FeeBidOptions = {}
): Promise<string> {
  try {
    const feeStats = await fetchHorizonJson<HorizonFeeStats>(network, "/fee_stats");
    return String(computeFeeBid(feeStats, options));
  } catch {
    return String(MIN_BASE_FEE_STROOPS);
  }
}

/** Stroops per XLM (1 XLM = 10,000,000 stroops). */
const STROOPS_PER_XLM = 10_000_000;

/**
 * Stellar testnet friendbot faucet endpoint.
 */
const FAUCET_URL = "https://friendbot.stellar.org";

export interface FaucetRequest {
  success: boolean;
  message?: string;
}

/**
 * Requests test XLM from the Stellar friendbot faucet for the given address.
 *
 * - Rate-limited responses (HTTP 429) return a clear message instead of
 *   silently failing.
 * - Friendbot only funds testnet accounts, so anything but `TESTNET` is
 *   refused before any request is made: a mainnet user must never see a
 *   "Test XLM sent" message for an account on a different network. (#760)
 */
export async function requestTestXLM(
  address: string,
  network: StellarNetwork
): Promise<FaucetRequest> {
  if (network !== "TESTNET") {
    return {
      success: false,
      message: "Test XLM is only available on Testnet. Switch your wallet to Testnet to use the faucet.",
    };
  }

  if (!isValidEd25519PublicKey(address)) {
    return { success: false, message: "Invalid Stellar address." };
  }

  try {
    const response = await fetch(`${FAUCET_URL}?addr=${encodeURIComponent(address)}`);

    if (response.status === 429) {
      return {
        success: false,
        message: "Faucet is rate-limited. Please wait a few minutes before trying again.",
      };
    }

    if (!response.ok) {
      // Friendbot answers 400 with op_already_exists for funded accounts. (#1117)
      if (response.status === 400) {
        const body = typeof response.text === "function" ? await response.text().catch(() => "") : "";
        if (body.includes("op_already_exists") || body.toLowerCase().includes("already funded")) {
          return {
            success: false,
            message: "This account is already funded on Testnet, so the faucet can't fund it again. Your balance may just be failing to load; try refreshing.",
          };
        }
      }
      return {
        success: false,
        message: `Faucet request failed (${response.status}). Please try again.`,
      };
    }

    const data = (await response.json()) as { hash?: string };
    return {
      success: true,
      message: data.hash
        ? `Test XLM sent! Transaction: ${data.hash.slice(0, 8)}...${data.hash.slice(-8)}`
        : "Test XLM request submitted.",
    };
  } catch {
    return {
      success: false,
      message: "Network error while contacting faucet. Please check your connection and try again.",
    };
  }
}

/**
 * Fetch the current estimated network fee and return it as a human-readable
 * XLM string suitable for display on the review screen (e.g. "~0.0002 XLM").
 *
 * Calls {@link getRecommendedFee} which already handles the Horizon
 * fee-stats fetch and falls back to BASE_FEE on error, so this function
 * never throws. (#257)
 *
 * @param network - "PUBLIC" or "TESTNET"
 * @returns Fee string in the form "~X.XXXXXXX XLM"
 */
export async function getEstimatedFeeXLM(network: StellarNetwork): Promise<string> {
  const stroops = await getRecommendedFee(network);
  const xlm = Number(stroops) / STROOPS_PER_XLM;
  // Show up to 7 decimal places and strip trailing zeros so
  // "~0.00002 XLM" is shown rather than "~0.0000200 XLM".
  const formatted = xlm.toFixed(7).replace(/\.?0+$/, "") || "0";
  return `~${formatted} XLM`;
}

// ─── Transaction simulation (#478) ─────────────────────────────────────────────
//
// Before the wallet prompt the bridge flow shows what the transaction would
// do: the fee, the net amount the recipient receives, and whether the payment
// would fail at all, with the specific reason. The pure {@link simulatePayment}
// does the prediction from already-fetched account state; the async
// {@link simulateBridgeTransaction} feeds it from Horizon (it is also what the
// /api/simulate endpoint calls). Simulation is a prediction — state can change
// before submission — which the UI states explicitly.

/** Why a simulated transaction would fail. */
export type SimulationFailureReason =
  | "invalid_destination"
  | "invalid_amount"
  | "insufficient_balance"
  | "missing_trustline"
  | "unfunded_source"
  | "simulation_unavailable";

export interface SimulationSuccess {
  ok: true;
  /** Predicted fee in stroops. */
  feeStroops: string;
  /** Human-readable fee, e.g. "0.00002 XLM". */
  feeXlm: string;
  /**
   * Amount the recipient receives. On Stellar a `payment` operation delivers
   * exactly the requested amount — the network fee is charged to the
   * *source* account separately, on top of the payment, so this always
   * equals `grossAmount` (it is not fee-adjusted). (#923)
   */
  netAmount: string;
  /** The gross amount requested. */
  grossAmount: string;
  /** Who pays the network fee. Always "sender" on Stellar. (#923) */
  feePaidBy: "sender";
  asset: string;
  recipient: string;
}

export interface SimulationFailure {
  ok: false;
  reason: SimulationFailureReason;
  /** User-facing explanation of the specific failure. */
  message: string;
}

export type SimulationResult = SimulationSuccess | SimulationFailure;

export interface SimulatePaymentInput {
  sourceAddress: string;
  destinationAddress: string;
  amount: string;
  assetCode: string;
}

const SIMULATION_FAILURE_MESSAGES: Record<SimulationFailureReason, string> = {
  invalid_destination:
    "The destination address isn't a valid Stellar address, so the payment would be rejected.",
  invalid_amount:
    "The amount isn't valid — Stellar amounts are positive numbers with at most 7 decimal places.",
  insufficient_balance:
    "The source account doesn't have enough spendable balance for this payment plus fees.",
  missing_trustline:
    "The source account has no trustline for this asset, so the payment would be rejected.",
  unfunded_source:
    "The source account doesn't exist on this network yet, so it can't send a payment.",
  simulation_unavailable:
    "The transaction couldn't be simulated right now. Check your connection and review the details before submitting.",
};

/** Formats a fee in XLM without the "~" prefix used by the static estimate. */
function formatFeeXlm(xlm: number): string {
  const formatted = xlm.toFixed(7).replace(/\.?0+$/, "") || "0";
  return `${formatted} XLM`;
}

/**
 * Predicts the outcome of a Stellar payment from already-fetched account state.
 *
 * Pure and deterministic so every predicted failure reason is unit-testable
 * without a network: given the request plus the source account's balances and
 * the current fee bid, it returns either the fee/net-amount/recipient preview
 * or the specific reason the payment would fail.
 *
 * Fees are paid in XLM and always charged to the source account on top of
 * the payment (never deducted from the sent amount — see #923), so the fee
 * must be covered by spendable XLM regardless of which asset is sent.
 *
 * Spendable-balance checks are done in stroops as `bigint` (#925): the
 * minimum reserve is computed from the account's real subentry/sponsorship
 * counts rather than a flat 1 XLM, open sell offers (`sellingLiabilities`)
 * are excluded from what's spendable, and the fee is required on top of the
 * amount — for XLM against `total - reserve - sellingLiabilities`, and for
 * other assets against the XLM side separately from the token's own balance.
 */
export function simulatePayment(
  input: SimulatePaymentInput,
  balances: AccountBalances,
  feeStroops: number
): SimulationResult {
  const { destinationAddress, amount, assetCode } = input;

  if (!isValidStellarAddress(destinationAddress)) {
    return {
      ok: false,
      reason: "invalid_destination",
      message: SIMULATION_FAILURE_MESSAGES.invalid_destination,
    };
  }

  if (!isValidStellarAmount(amount)) {
    return {
      ok: false,
      reason: "invalid_amount",
      message: SIMULATION_FAILURE_MESSAGES.invalid_amount,
    };
  }

  if (balances.unfunded) {
    return {
      ok: false,
      reason: "unfunded_source",
      message: SIMULATION_FAILURE_MESSAGES.unfunded_source,
    };
  }

  const feeXlm = feeStroops / STROOPS_PER_XLM;
  const feeStroopsBig = BigInt(feeStroops);
  const reserveStroops = minimumReserveStroops(balances);
  const xlmEntry = balances.balances.find((b) => b.asset === "XLM");
  const xlmSellingLiabStroops = toStroopsBigInt(xlmEntry?.sellingLiabilities ?? "0");
  const totalStroops = toStroopsBigInt(balances.total || "0");
  // What's actually free to spend: total minus the reserve minus whatever is
  // tied up in open sell offers. (#925)
  const xlmSpendableStroops = totalStroops - reserveStroops - xlmSellingLiabStroops;

  if (assetCode === "XLM") {
    const amountStroops = toStroopsBigInt(amount);
    // The fee is charged on top of the amount, not carved out of it, so both
    // must fit in what's spendable. (#923, #925)
    if (amountStroops + feeStroopsBig > xlmSpendableStroops) {
      return {
        ok: false,
        reason: "insufficient_balance",
        message: SIMULATION_FAILURE_MESSAGES.insufficient_balance,
      };
    }
    return {
      ok: true,
      feeStroops: String(feeStroops),
      feeXlm: formatFeeXlm(feeXlm),
      // The fee is charged to the source account on top of the payment, not
      // deducted from it — a payment op for `amount` XLM delivers exactly
      // `amount` XLM to the recipient. (#923)
      netAmount: amount,
      grossAmount: amount,
      feePaidBy: "sender",
      asset: assetCode,
      recipient: destinationAddress,
    };
  }

  const balance = balances.balances.find((b) => b.asset === assetCode);
  if (!balance) {
    return {
      ok: false,
      reason: "missing_trustline",
      message: SIMULATION_FAILURE_MESSAGES.missing_trustline,
    };
  }
  // The token's own balance, net of whatever it has tied up in sell offers.
  const tokenAvailableStroops = toStroopsBigInt(balance.amount) - toStroopsBigInt(balance.sellingLiabilities ?? "0");
  if (toStroopsBigInt(amount) > tokenAvailableStroops) {
    return {
      ok: false,
      reason: "insufficient_balance",
      message: SIMULATION_FAILURE_MESSAGES.insufficient_balance,
    };
  }
  // The fee is still paid in XLM even when the payment is in another asset,
  // so the source's XLM side must separately cover it above its reserve.
  // (#925)
  if (feeStroopsBig > xlmSpendableStroops) {
    return {
      ok: false,
      reason: "insufficient_balance",
      message: SIMULATION_FAILURE_MESSAGES.insufficient_balance,
    };
  }
  return {
    ok: true,
    feeStroops: String(feeStroops),
    feeXlm: formatFeeXlm(feeXlm),
    netAmount: amount,
    grossAmount: amount,
    feePaidBy: "sender",
    asset: assetCode,
    recipient: destinationAddress,
  };
}

/**
 * Simulates a bridge payment against live account state (#478).
 *
 * Fetches the source account's balances and the current recommended fee from
 * Horizon and runs {@link simulatePayment}. Any failure to gather that state
 * (offline, Horizon unreachable, bad address) is reported as
 * `simulation_unavailable` rather than thrown, so the caller can degrade to a
 * plain review screen instead of blocking the flow on infrastructure.
 */
export async function simulateBridgeTransaction(
  input: SimulatePaymentInput,
  network: StellarNetwork
): Promise<SimulationResult> {
  try {
    const [balances, fee] = await Promise.all([
      getAccountBalances(input.sourceAddress, network),
      getRecommendedFee(network),
    ]);
    return simulatePayment(input, balances, Number(fee));
  } catch {
    return {
      ok: false,
      reason: "simulation_unavailable",
      message: SIMULATION_FAILURE_MESSAGES.simulation_unavailable,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* #471 — Real-time transaction status (SSE with polling fallback)             */
/* -------------------------------------------------------------------------- */

/** Default polling interval (ms) used when Server-Sent Events are not
 * available (e.g. offline first-load, jsdom, older browsers). */
const TRANSACTION_STATUS_POLL_MS = 5_000;
/** Number of consecutive SSE errors before permanently falling back to polling. (#952) */
const MAX_CONSECUTIVE_SSE_ERRORS = 3;

export interface TransactionStatusSubscription {
  /** True while the stream (EventSource) is connected. */
  connected: boolean;
  /** "sse" when the live stream is active, "polling" for the fallback. */
  transport: "sse" | "polling";
  /** Closes the stream and stops the polling timer. Safe to call twice. */
  unsubscribe: () => void;
}

/**
 * Base URL for the transaction status endpoint. Defaults to the app's own
 * `/api/transactions` route; override via NEXT_PUBLIC_TRANSACTION_STATUS_URL
 * when the API is hosted elsewhere (e.g. a separate serverless deployment).
 */
const TRANSACTION_STATUS_BASE_URL =
  process.env.NEXT_PUBLIC_TRANSACTION_STATUS_URL ?? "/api/transactions";

function getTransactionStatusUrl(hash: string, network: StellarNetwork): string {
  return `${TRANSACTION_STATUS_BASE_URL}/${encodeURIComponent(hash)}/status?network=${encodeURIComponent(network)}`;
}

/**
 * Subscribes to live status updates for a submitted transaction.
 *
 * Prefers an SSE stream (`/api/transactions/[hash]/status`). When the server
 * closes a stream window with `event: timeout`, the client transparently
 * reconnects over SSE rather than falling back to polling; polling only
 * takes over if EventSource is unavailable or fails repeatedly. (#471, #952)
 */
export function subscribeToTransactionStatus(params: {
  hash: string;
  network: StellarNetwork;
  onStatus: (status: BridgeTransactionStatus) => void;
  onError?: (error: Error) => void;
  pollIntervalMs?: number;
}): TransactionStatusSubscription {
  const { hash, network, onStatus, onError } = params;
  const pollIntervalMs = params.pollIntervalMs ?? TRANSACTION_STATUS_POLL_MS;
  const url = getTransactionStatusUrl(hash, network);

  let stopped = false;
  let fellBack = false;
  let consecutiveErrors = 0;
  let source: EventSource | null = null;
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  const stopPolling = () => {
    if (pollTimer !== null) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  };

  const stopSource = () => {
    if (source) {
      source.close();
      source = null;
    }
  };

  const cleanup = () => {
    stopped = true;
    stopSource();
    stopPolling();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    }
  };

  const emit = (status: BridgeTransactionStatus) => {
    if (stopped) return;
    onStatus(status);
    // Terminal state: close the stream so the browser stops reconnecting.
    if (status === "confirmed" || status === "failed") cleanup();
  };

  const poll = async () => {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      if (!res.ok) throw new Error(`Transaction status request failed (${res.status})`);
      const payload = (await res.json()) as { status?: BridgeTransactionStatus };
      if (payload.status) emit(payload.status);
    } catch (e) {
      if (!stopped) onError?.(e instanceof Error ? e : new Error(String(e)));
    } finally {
      // Don't reschedule while the tab is hidden; focus restarts the timer.
      const visible =
        typeof document === "undefined" || document.visibilityState !== "hidden";
      if (!stopped && visible) pollTimer = setTimeout(() => void poll(), pollIntervalMs);
    }
  };

  const startPolling = () => {
    stopPolling();
    void poll();
  };

  // Permanent fallback to polling after repeated consecutive SSE errors.
  // Pausing for a hidden tab or reconnecting on `event: timeout` does not
  // trigger fallback. (#952)
  const fallbackToPolling = () => {
    if (fellBack) return;
    fellBack = true;
    stopSource();
    startPolling();
  };

  const startSource = () => {
    if (stopped) return;
    try {
      const es = new EventSource(url);
      source = es;
      es.onmessage = (event: MessageEvent<string>) => {
        consecutiveErrors = 0;
        try {
          const payload = JSON.parse(event.data) as { status?: BridgeTransactionStatus };
          if (payload.status) emit(payload.status);
        } catch {
          // Malformed frame — ignore; the next event may still be valid.
        }
      };
      // Server sends `event: timeout` at the 30s cap before closing the stream;
      // reconnect cleanly over SSE instead of treating the close as an error. (#952)
      es.addEventListener("timeout", () => {
        if (stopped || fellBack) return;
        consecutiveErrors = 0;
        stopSource();
        startSource();
      });
      es.onerror = () => {
        if (stopped || fellBack || source !== es) return;
        consecutiveErrors += 1;
        if (consecutiveErrors >= MAX_CONSECUTIVE_SSE_ERRORS) {
          fallbackToPolling();
        }
      };
    } catch {
      source = null;
      fallbackToPolling();
    }
  };

  // No one is watching a hidden tab, so pause the stream (and the fallback
  // timer) instead of reconnecting in the background; focusing resumes it. The
  // listener is only attached when `document` exists, so this only runs in the
  // browser. (#471)
  const handleVisibilityChange = () => {
    if (stopped) return;
    if (document.visibilityState === "hidden") {
      stopSource();
      stopPolling();
    } else if (fellBack) {
      startPolling();
    } else {
      startSource();
    }
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", handleVisibilityChange);
  }

  if (typeof EventSource === "undefined") {
    startPolling();
    return {
      get connected() {
        return false;
      },
      get transport() {
        return "polling" as const;
      },
      unsubscribe: cleanup,
    };
  }

  startSource();
  return {
    get connected() {
      return source !== null && !fellBack && !stopped;
    },
    get transport() {
      return source !== null && !fellBack ? ("sse" as const) : ("polling" as const);
    },
    unsubscribe: cleanup,
  };
}



/* -------------------------------------------------------------------------- */
/* #474 — Transaction detail lookup                                            */
/* -------------------------------------------------------------------------- */

export interface TransactionDetails {
  hash: string;
  network: StellarNetwork;
  status: BridgeTransactionStatus;
  createdAt: string | null;
  ledger: number | null;
  /** Ledger close time (ISO) for the block that included the tx, if known. */
  ledgerClosedAt: string | null;
  /** Actual fee charged, in stroops. */
  feeChargedStroops: number;
  /** Max fee bid when built, in stroops. */
  feeStroops: number;
  fromAddress: string | null;
  toAddress: string | null;
  amount: string | null;
  asset: string | null;
  memo: string | null;
  sequence: number | null;
}

/** Matches Horizon/Soroban transaction hashes (sha256 hex, 64 chars). */
const TRANSACTION_HASH_PATTERN = /^[0-9a-fA-F]{64}$/;

/**
 * Loads full details for a single transaction from Horizon.
 *
 * - Returns `null` when the hash is malformed (nothing with that id can ever
 *   exist).
 * - Returns a `pending` record when the hash is well-formed but Horizon does
 *   not know it yet — the transaction may still be in flight — so the detail
 *   page can show a "still processing" state and keep polling instead of a
 *   dead-end "not found". (#474)
 */
export async function getTransactionByHash(
  hash: string,
  network: StellarNetwork
): Promise<TransactionDetails | null> {
  if (!TRANSACTION_HASH_PATTERN.test(hash)) return null;

  const basePath = `/transactions/${encodeURIComponent(hash)}`;
  let record: {
    hash?: string;
    successful?: boolean;
    created_at?: string;
    ledger_attr?: number;
    fee_charged?: number | string;
    max_fee?: number | string;
    memo?: string;
    source_account_sequence?: string;
  };
  try {
    record = await fetchHorizonJson(network, basePath);
  } catch (err) {
    // Only a 404 means "not ingested yet" — the transaction may still be in
    // flight. Any other failure (5xx, 429, network error) is an upstream
    // problem that must surface as an error, not a perpetual "pending" poll.
    if (!isHorizonNotFound(err)) throw err;
    return {
      hash,
      network,
      status: "pending",
      createdAt: null,
      ledger: null,
      ledgerClosedAt: null,
      feeChargedStroops: 0,
      feeStroops: 0,
      fromAddress: null,
      toAddress: null,
      amount: null,
      asset: null,
      memo: null,
      sequence: null,
    };
  }

  let fromAddress: string | null = null;
  let toAddress: string | null = null;
  let amount: string | null = null;
  let asset: string | null = null;

  // Payment-like operations carry the two ends of the transfer. Best-effort:
  // a failed fetch of the operations page still renders the record above.
  try {
    const operations = await fetchHorizonJson<HorizonCollection<HorizonPayment & {
      type?: string;
      transaction_successful?: boolean;
    }>>(network, `${basePath}/operations?limit=200`);
    const { extractTransferFromOps } = await import("./operationTransfer");
    const transfer = extractTransferFromOps(operations._embedded?.records ?? []);
    if (transfer) {
      fromAddress = transfer.fromAddress;
      toAddress = transfer.toAddress;
      amount = transfer.amount;
      asset = transfer.asset;
    }
  } catch {
    // Ignore — the record itself is enough to render the detail page.
  }

  // fee_charged / max_fee are typed `number | string` (Horizon returns
  // strings). Normalise either shape to a number for display.
  const toStroops = (value: number | string | undefined): number => {
    const n = typeof value === "string" ? Number(value) : value;
    return typeof n === "number" && Number.isFinite(n) ? n : 0;
  };
  // Best-effort ledger close time for the status timeline. The SDK types
  // LedgerCallBuilder#call() as CollectionPage even though a single-ledger call
  // returns the record itself, so read `closed_at` through a minimal shape.
  let ledgerClosedAt: string | null = null;
  if (record.ledger_attr != null) {
    try {
      const ledgerRecord = await fetchHorizonJson<{ closed_at?: string | null }>(
        network,
        `/ledgers/${record.ledger_attr}`
      );
      ledgerClosedAt = ledgerRecord.closed_at ?? null;
    } catch {
      // Best-effort — the record alone is enough to render the detail page.
    }
  }
  const sequenceNumber = Number(record.source_account_sequence);

  return {
    hash: record.hash ?? hash,
    network,
    status: record.successful ? "confirmed" : "failed",
    createdAt: record.created_at ?? null,
    ledger: record.ledger_attr ?? null,
    ledgerClosedAt,
    feeChargedStroops: toStroops(record.fee_charged),
    feeStroops: toStroops(record.max_fee),
    fromAddress,
    toAddress,
    amount,
    asset,
    memo: record.memo ?? null,
    sequence: Number.isFinite(sequenceNumber) ? sequenceNumber : null,
  };
}

/**
 * Resolve a transaction hash to details, trying the wallet's network first and
 * falling back to the other on 404. When `linkNetwork` is provided, only that
 * network is consulted (#717). Any non-404 error (5xx, 429, network failure)
 * is rethrown so the caller can surface a retryable error instead of polling
 * forever.
 */
export async function findTransactionByHash(
  hash: string,
  walletNetwork: StellarNetwork,
  linkNetwork: StellarNetwork | null = null,
): Promise<TransactionDetails | null> {
  if (linkNetwork) {
    return getTransactionByHash(hash, linkNetwork);
  }
  try {
    return await getTransactionByHash(hash, walletNetwork);
  } catch (err) {
    if (!isHorizonNotFound(err)) throw err;
    // 404 — try the other network
    const otherNetwork: StellarNetwork = walletNetwork === "TESTNET" ? "PUBLIC" : "TESTNET";
    return getTransactionByHash(hash, otherNetwork);
  }
}

/* -------------------------------------------------------------------------- */
/* #673 — Fee-tier rebate lookup (Soroban RPC)                                 */
/* -------------------------------------------------------------------------- */

/** Well-known valid G-address used only as the simulation source account. */
const REBATE_SIMULATION_SOURCE = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";

/**
 * Reads an account's cumulative tier-qualifying volume from the bridge
 * contract's `rebate_for(user)` view function via a Soroban RPC simulation
 * (#673). A simulation is read-only and needs no signature or submission,
 * so this can run for any address, connected or not.
 *
 * PLACEHOLDER SHAPE: no contract ABI/bindings for `rebate_for` exist in this
 * repo — only its name, from the backend's own contract (per issue #673).
 * The single-Address argument is unambiguous (Soroban's standard Address
 * ScVal encoding, the same ScVal shape every wallet/SDK produces), but the
 * RETURN value's meaning is a best guess: assumed to be the account's
 * cumulative volume (a plain count, not stroops) rather than an
 * already-computed rate, because feeTiers.ts's tier logic
 * (progressToNextTier, computeTieredFee) is built entirely around comparing
 * a volume against tier thresholds — a returned rate would leave nothing to
 * compute a progress bar from. Must be reconciled against the real contract
 * once its interface is documented; until then this is the same kind of
 * best-guess this codebase already carries for #467/#468/#469's routes.
 *
 * Returns null on any failure — invalid address, no contract configured,
 * RPC error, a simulation that errored, or a result whose retval doesn't
 * decode to a number — rather than throwing, matching this area's existing
 * never-throws contract (see getFeeTierPreview in src/lib/api.ts).
 */
export async function getRebateVolume(address: string, network: StellarNetwork): Promise<number | null> {
  if (!BRIDGE_CONTRACT_ID) return null;
  if (!isValidStellarAddress(address)) return null;

  try {
    const server = await getSorobanRpcServer(network);
    const passphrase = await getNetworkPassphrase(network);
    const contract = new Contract(BRIDGE_CONTRACT_ID);
    // The source account only needs to be a syntactically valid G-address for
    // the envelope — this transaction is simulated, never submitted. The queried
    // address may be a C-address, which Account cannot wrap, so use a fixed placeholder.
    const account = new Account(REBATE_SIMULATION_SOURCE, "0");
    const tx = new TransactionBuilder(account, {
      fee: BASE_FEE,
      networkPassphrase: passphrase,
    })
      .addOperation(contract.call("rebate_for", Address.fromString(address).toScVal()))
      .setTimeout(30)
      .build();

    const simulation = await server.simulateTransaction(tx);
    if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) return null;

    const native = scValToNative(simulation.result.retval);
    const volume = Number(native);
    return Number.isFinite(volume) ? volume : null;
  } catch (error) {
    console.debug("getRebateVolume failed", error);
    return null;
  }
}

/**
 * Looks a transaction up by hash. When the link names a network only that one
 * is tried; otherwise the wallet's network is tried first, then the other. (#717, #853)
 */
export async function findTransactionByHash(
  hash: string,
  walletNetwork: StellarNetwork,
  linkNetwork?: StellarNetwork | null
): Promise<TransactionDetails | null> {
  const other: StellarNetwork = walletNetwork === "PUBLIC" ? "TESTNET" : "PUBLIC";
  const order: StellarNetwork[] = linkNetwork ? [linkNetwork] : [walletNetwork, other];
  for (const net of order) {
    const result = await getTransactionByHash(hash, net);
    if (result) return result;
  }
  return null;
}