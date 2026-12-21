/**
 * Approximate fiat value for fees (#1176).
 *
 * The network/bridge fee is shown in asset units only today. This adds a
 * pure formatting helper for an approximate fiat value next to it, always
 * labelled "estimate" (never presented as exact), that falls back
 * gracefully -- renders nothing misleading -- when no FX rate is available
 * for the asset/currency pair.
 */

export interface FiatRate {
  /** Units of fiat currency per 1 unit of the asset. */
  rate: number;
  currency: string;
}

export type FiatEstimateResult =
  | { available: true; text: string }
  | { available: false; reason: "no-rate" | "invalid-amount" };

/**
 * Formats `amount` (asset units, as a decimal string) as an approximate
 * fiat value using `rate`, e.g. "~$12.34 (estimate)". Returns
 * `available: false` instead of a misleading "$0.00" or "$NaN" when the
 * amount can't be parsed or no rate was supplied for the selected currency.
 */
export function formatFeeFiatEstimate(amount: string, rate: FiatRate | null): FiatEstimateResult {
  if (!rate) return { available: false, reason: "no-rate" };

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return { available: false, reason: "invalid-amount" };
  }

  const fiatValue = numericAmount * rate.rate;
  const formatted = fiatValue.toLocaleString(undefined, {
    style: "currency",
    currency: rate.currency,
    maximumFractionDigits: 2,
  });

  return { available: true, text: `~${formatted} (estimate)` };
}
