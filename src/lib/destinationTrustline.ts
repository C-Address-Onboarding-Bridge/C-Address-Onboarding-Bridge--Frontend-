/**
 * Destination trustline helper (#1170).
 *
 * Funding a token the destination hasn't trusted fails late (after
 * simulation looked fine, or even after submission). This detects a
 * missing destination trustline up front from the destination account's
 * own balance list (as returned by Horizon's account-balances response),
 * and explains the reserve impact of adding one so the guided add-trustline
 * step can show it before the user commits.
 *
 * Deliberately skipped for native XLM -- there is no trustline concept for
 * the native asset, so this never flags it as missing.
 */

export interface DestinationBalanceLike {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
}

/** Minimum extra XLM reserved per additional trustline, per the Stellar base reserve (0.5 XLM as of this writing; kept as a named constant so a protocol change only needs updating here). */
export const TRUSTLINE_RESERVE_XLM = "0.5";

export interface TrustlineCheckResult {
  /** True if the destination needs (and lacks) a trustline for this asset. False for native XLM, or when the destination already holds the trustline. */
  missingTrustline: boolean;
  assetCode: string;
  assetIssuer?: string;
  /** Human-readable reserve-impact explanation, present only when `missingTrustline` is true. */
  reserveImpact?: string;
}

/**
 * Checks whether `destinationBalances` (the destination account's own
 * Horizon balance list) already includes a trustline for `assetCode`.
 * Always returns `missingTrustline: false` for native XLM.
 */
export function checkDestinationTrustline(
  destinationBalances: DestinationBalanceLike[],
  assetCode: string,
  assetIssuer?: string,
): TrustlineCheckResult {
  if (assetCode === "XLM") {
    return { missingTrustline: false, assetCode };
  }

  const hasTrustline = destinationBalances.some(
    (balance) =>
      balance.asset_code === assetCode &&
      (assetIssuer === undefined || balance.asset_issuer === assetIssuer),
  );

  if (hasTrustline) {
    return { missingTrustline: false, assetCode, assetIssuer };
  }

  return {
    missingTrustline: true,
    assetCode,
    assetIssuer,
    reserveImpact: `Adding a trustline for ${assetCode} will lock an additional ${TRUSTLINE_RESERVE_XLM} XLM as part of the destination account's minimum balance, released again only if the trustline is later removed.`,
  };
}
