import { describe, it, expect } from "vitest";
import { xlmToStroops, stroopsToXlm, computeMinimumReserveStroops, buildBalanceOverviewPage, type HorizonAccountRecord } from "../balanceOverview";

describe("balanceOverview (#1173)", () => {
  it("converts XLM decimal strings to exact stroops and back without float drift", () => {
    expect(xlmToStroops("10.5")).toBe(105_000_000n);
    expect(stroopsToXlm(105_000_000n)).toBe("10.5");
    expect(xlmToStroops("0.0000001")).toBe(1n);
    expect(stroopsToXlm(1n)).toBe("0.0000001");
    expect(xlmToStroops("100")).toBe(1_000_000_000n);
  });

  it("computes the minimum reserve from subentry count (2 base units minimum)", () => {
    const account: HorizonAccountRecord = { balances: [], subentry_count: 0 };
    expect(computeMinimumReserveStroops(account)).toBe(10_000_000n); // 2 * 5,000,000
  });

  it("adds one base-reserve unit per subentry (e.g. a trustline)", () => {
    const account: HorizonAccountRecord = { balances: [], subentry_count: 3 };
    expect(computeMinimumReserveStroops(account)).toBe(25_000_000n); // 5 * 5,000,000
  });

  it("accounts for net sponsorship (sponsored entries reduce the account's own reserve need)", () => {
    const account: HorizonAccountRecord = { balances: [], subentry_count: 3, num_sponsored: 2, num_sponsoring: 0 };
    expect(computeMinimumReserveStroops(account)).toBe(15_000_000n); // (2 + 3 - 2) * 5,000,000
  });

  it("computes spendable XLM as balance minus reserve minus selling liabilities", () => {
    const account: HorizonAccountRecord = {
      subentry_count: 1,
      balances: [{ asset_type: "native", balance: "100" }],
    };
    const page = buildBalanceOverviewPage(account, 0, 10);
    // reserve = 3 * 5,000,000 = 15,000,000 stroops = 1.5 XLM
    expect(page.rows[0]).toEqual({ assetCode: "XLM", balance: "100", spendable: "98.5" });
  });

  it("subtracts selling liabilities from spendable XLM", () => {
    const account: HorizonAccountRecord = {
      subentry_count: 0,
      balances: [{ asset_type: "native", balance: "100", liabilities: { buying: "0", selling: "10" } }],
    };
    const page = buildBalanceOverviewPage(account, 0, 10);
    expect(page.rows[0].spendable).toBe("89"); // 100 - 1 (reserve) - 10 (liabilities)
  });

  it("never reports negative spendable even if liabilities exceed the naive remainder", () => {
    const account: HorizonAccountRecord = {
      subentry_count: 0,
      balances: [{ asset_type: "native", balance: "1", liabilities: { buying: "0", selling: "10" } }],
    };
    const page = buildBalanceOverviewPage(account, 0, 10);
    expect(page.rows[0].spendable).toBe("0");
  });

  it("does not attach a spendable figure to non-native assets", () => {
    const account: HorizonAccountRecord = {
      subentry_count: 1,
      balances: [
        { asset_type: "native", balance: "100" },
        { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GISSUER", balance: "50" },
      ],
    };
    const page = buildBalanceOverviewPage(account, 0, 10);
    expect(page.rows[1]).toEqual({ assetCode: "USDC", assetIssuer: "GISSUER", balance: "50" });
  });

  it("paginates hundreds of assets without requiring every row to be returned at once", () => {
    const balances = Array.from({ length: 250 }, (_, i) => ({
      asset_type: "credit_alphanum4",
      asset_code: `AST${i}`,
      asset_issuer: "GISSUER",
      balance: "1",
    }));
    const account: HorizonAccountRecord = { balances, subentry_count: 250 };

    const page1 = buildBalanceOverviewPage(account, 0, 100);
    expect(page1.rows).toHaveLength(100);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(100);

    const page3 = buildBalanceOverviewPage(account, 200, 100);
    expect(page3.rows).toHaveLength(50);
    expect(page3.hasMore).toBe(false);
  });
});
