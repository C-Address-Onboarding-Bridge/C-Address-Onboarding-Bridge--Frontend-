/**
 * Multi-token balance overview (#1173).
 *
 * Balances appear per-flow today; this computes a single account-wide view
 * of every asset the account holds, sourced from a Horizon account record,
 * with the account's minimum-balance reserve (base reserve + per-subentry
 * + per-liability-line reserve) and any payment liabilities factored out
 * of the spendable amount shown for native XLM. All arithmetic is done in
 * integer stroops (BigInt), never floating point, to avoid rounding drift
 * on financial figures -- float division/multiplication on stroop counts
 * is exactly the kind of bug this module exists to prevent.
 */

export const STROOPS_PER_XLM = 10_000_000n;

/** Stellar's base reserve as of this writing, in stroops (0.5 XLM). A protocol change only needs updating here. */
export const BASE_RESERVE_STROOPS = 5_000_000n;

export function xlmToStroops(xlm: string): bigint {
  const [whole, frac = ""] = xlm.split(".");
  const fracPadded = (frac + "0000000").slice(0, 7);
  return BigInt(whole || "0") * STROOPS_PER_XLM + BigInt(fracPadded || "0") * (whole.startsWith("-") ? -1n : 1n);
}

export function stroopsToXlm(stroops: bigint): string {
  const negative = stroops < 0n;
  const abs = negative ? -stroops : stroops;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, "0").replace(/0+$/, "");
  return frac === "" ? `${negative ? "-" : ""}${whole}` : `${negative ? "-" : ""}${whole}.${frac}`;
}

export interface HorizonBalanceRecord {
  asset_type: string;
  asset_code?: string;
  asset_issuer?: string;
  balance: string;
  limit?: string;
  liabilities?: { buying: string; selling: string };
}

export interface HorizonAccountRecord {
  balances: HorizonBalanceRecord[];
  subentry_count: number;
  num_sponsoring?: number;
  num_sponsored?: number;
}

export interface AssetBalanceRow {
  assetCode: string;
  assetIssuer?: string;
  balance: string;
  /** For native XLM only: balance minus the account's minimum reserve minus selling liabilities. Undefined for non-native assets (reserve logic is XLM-specific). */
  spendable?: string;
  /** Approximate fiat value, when a fiat-rate lookup is available -- always explicitly marked as an estimate by the caller's rendering, never treated as exact. */
  estimatedFiatValue?: number;
}

export interface BalanceOverviewPage {
  rows: AssetBalanceRow[];
  nextOffset: number;
  hasMore: boolean;
}

/** Computes the account's minimum balance reserve in stroops: (2 + subentries + net sponsorship) * base reserve, per the Stellar protocol's reserve formula. */
export function computeMinimumReserveStroops(account: HorizonAccountRecord): bigint {
  // Sponsoring another account's entries increases this account's own
  // reserve requirement; being sponsored reduces it.
  const netSponsoring = BigInt((account.num_sponsoring ?? 0) - (account.num_sponsored ?? 0));
  const reserveUnits = 2n + BigInt(account.subentry_count) + netSponsoring;
  return (reserveUnits < 2n ? 2n : reserveUnits) * BASE_RESERVE_STROOPS;
}

/**
 * Builds a page of the balance overview, handling hundreds of assets via
 * simple offset/limit pagination (the full Horizon balance list is already
 * in memory per the account record -- no additional network round-trip is
 * needed to paginate it client-side). Native XLM's row includes `spendable`
 * (balance minus reserve minus selling liabilities); no other asset gets a
 * `spendable` figure, since the reserve/liabilities model is specific to
 * the native asset's role in funding the account itself.
 */
export function buildBalanceOverviewPage(
  account: HorizonAccountRecord,
  offset: number,
  limit: number,
): BalanceOverviewPage {
  const reserve = computeMinimumReserveStroops(account);

  const rows: AssetBalanceRow[] = account.balances.map((b) => {
    if (b.asset_type === "native") {
      const balanceStroops = xlmToStroops(b.balance);
      const sellingLiabilities = xlmToStroops(b.liabilities?.selling ?? "0");
      const spendableStroops = balanceStroops - reserve - sellingLiabilities;
      return {
        assetCode: "XLM",
        balance: b.balance,
        spendable: stroopsToXlm(spendableStroops < 0n ? 0n : spendableStroops),
      };
    }
    return {
      assetCode: b.asset_code ?? "UNKNOWN",
      assetIssuer: b.asset_issuer,
      balance: b.balance,
    };
  });

  const page = rows.slice(offset, offset + limit);
  return { rows: page, nextOffset: offset + page.length, hasMore: offset + page.length < rows.length };
}
