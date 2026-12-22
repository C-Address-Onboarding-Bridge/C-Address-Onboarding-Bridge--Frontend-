/**
 * Wallet connection health and reconnect handling (#1174).
 *
 * If the wallet extension locks or the account/network changes mid-session,
 * the app otherwise keeps stale state until reload. This re-validates the
 * connected account and network right before every signing action (mirroring
 * the existing pre-sign network re-check in `stellar.ts`'s
 * `buildAndSubmitPayment`, generalized to also cover the account itself),
 * so a stale account can never be used to sign.
 */

export type WalletHealthStatus = "ok" | "account_changed" | "network_changed" | "disconnected";

export interface WalletHealthCheck {
  getCurrentAccount: () => Promise<string | null>;
  getCurrentNetwork: () => Promise<string | null>;
}

export interface WalletHealthResult {
  status: WalletHealthStatus;
  /** A clear, user-facing reconnect message; undefined only when status is "ok". */
  message?: string;
}

/**
 * Re-validates that the wallet's current account and network still match
 * what the app expects, right before a signing action is allowed to
 * proceed. Returns a non-"ok" status (never throws) so the caller can
 * block signing and show the reconnect message, rather than this module
 * deciding how that's surfaced.
 */
export async function checkWalletHealth(
  expectedAccount: string,
  expectedNetwork: string,
  wallet: WalletHealthCheck,
): Promise<WalletHealthResult> {
  const currentAccount = await wallet.getCurrentAccount();
  if (currentAccount === null) {
    return { status: "disconnected", message: "The wallet is no longer connected. Reconnect to continue." };
  }
  if (currentAccount !== expectedAccount) {
    return {
      status: "account_changed",
      message: `The active account in your wallet has changed (now ${currentAccount.slice(0, 6)}...${currentAccount.slice(-4)}). Reconnect to continue with the current account.`,
    };
  }

  const currentNetwork = await wallet.getCurrentNetwork();
  if (currentNetwork === null) {
    return { status: "disconnected", message: "The wallet is no longer connected. Reconnect to continue." };
  }
  if (currentNetwork !== expectedNetwork) {
    return {
      status: "network_changed",
      message: `The wallet switched networks (now ${currentNetwork}, expected ${expectedNetwork}). Reconnect on the correct network to continue.`,
    };
  }

  return { status: "ok" };
}

/**
 * Convenience guard for a signing action: resolves to `true` only when the
 * wallet is healthy, otherwise returns the `WalletHealthResult` describing
 * why signing must be blocked -- a stale account/network can never reach
 * `true` here, so a caller that checks this before every sign can never
 * sign with stale state.
 */
export async function assertWalletHealthyBeforeSigning(
  expectedAccount: string,
  expectedNetwork: string,
  wallet: WalletHealthCheck,
): Promise<true | WalletHealthResult> {
  const result = await checkWalletHealth(expectedAccount, expectedNetwork, wallet);
  return result.status === "ok" ? true : result;
}
