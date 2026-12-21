import { describe, it, expect } from "vitest";
import { computeStatementTotals, renderStatementHtml, statementTotalsMatchCsv } from "../activityStatement";
import type { BridgeTransactionData } from "../types";

function tx(overrides: Partial<BridgeTransactionData> = {}): BridgeTransactionData {
  return {
    id: "tx-1",
    fromAddress: "GABC",
    toAddress: "GXYZ1234567890",
    amount: "10.5",
    asset: "XLM",
    status: "completed",
    timestamp: Date.UTC(2026, 0, 15, 12, 0, 0),
    type: "bridge",
    ...overrides,
  };
}

describe("activityStatement (#1187)", () => {
  it("sums amounts per asset using exact decimal addition", () => {
    const totals = computeStatementTotals([
      tx({ amount: "10.5", asset: "XLM" }),
      tx({ amount: "0.1", asset: "XLM" }),
      tx({ amount: "0.2", asset: "XLM" }),
      tx({ amount: "5", asset: "USDC" }),
    ]);
    expect(totals.totalsByAsset.XLM).toBe("10.8");
    expect(totals.totalsByAsset.USDC).toBe("5");
    expect(totals.count).toBe(4);
  });

  it("matches the CSV export's row count for the same transaction list", () => {
    const transactions = [tx({ id: "a" }), tx({ id: "b" }), tx({ id: "c" })];
    expect(statementTotalsMatchCsv(transactions)).toBe(true);
  });

  it("renders locale-aware amounts and dates into the printable HTML", () => {
    const html = renderStatementHtml([tx({ amount: "1234.5" })], { fromDate: "2026-01-01", toDate: "2026-01-31", locale: "en-US" });
    expect(html).toContain("1,234.5");
    expect(html).toContain("Activity statement");
    expect(html).toContain("1 transaction");
  });

  it("escapes untrusted-looking address/status content in the rendered HTML", () => {
    const html = renderStatementHtml([tx({ toAddress: "<script>alert(1)</script>" })], { fromDate: "2026-01-01", toDate: "2026-01-31", locale: "en-US" });
    expect(html).not.toContain("<script>alert(1)</script>");
  });
});
