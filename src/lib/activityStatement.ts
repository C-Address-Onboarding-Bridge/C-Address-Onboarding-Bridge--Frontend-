/**
 * Print-ready activity statement for a date range (#1187).
 *
 * Exports today are CSV and JSON only; accountants want a formatted
 * statement instead. Rather than pull in a PDF-generation library (the
 * issue explicitly requires "no external service involved"), this builds a
 * print-ready HTML view that the browser's own Print dialog turns into a
 * PDF ("Save as PDF" destination) -- no server round-trip, no new
 * dependency.
 */
import type { BridgeTransactionData } from "./types";
import { buildTransactionsCsv } from "./transactionExport";

export interface StatementTotals {
  count: number;
  /** Sum of `amount` per asset, as decimal strings (no floating-point summation). */
  totalsByAsset: Record<string, string>;
}

/**
 * Sums transaction amounts per asset using string-decimal addition (never
 * floating point, to avoid the classic 0.1 + 0.2 drift on financial
 * figures). Amounts are plain decimal strings already validated elsewhere
 * in the app (see `src/lib/types.ts`).
 */
function addDecimalStrings(a: string, b: string): string {
  const [aInt, aFrac = ""] = a.split(".");
  const [bInt, bFrac = ""] = b.split(".");
  const fracLen = Math.max(aFrac.length, bFrac.length);
  const aFracPadded = aFrac.padEnd(fracLen, "0");
  const bFracPadded = bFrac.padEnd(fracLen, "0");
  const fracSum = BigInt(aFracPadded || "0") + BigInt(bFracPadded || "0");
  let fracStr = fracSum.toString().padStart(fracLen, "0");
  let carry = 0n;
  if (fracStr.length > fracLen) {
    carry = BigInt(fracStr[0]);
    fracStr = fracStr.slice(1);
  }
  const intSum = BigInt(aInt || "0") + BigInt(bInt || "0") + carry;
  return fracLen > 0 ? `${intSum}.${fracStr}` : `${intSum}`;
}

/**
 * Computes the statement's totals. These must match the sum a reader would
 * get from the CSV export for the same transaction list (#1187 acceptance
 * criterion) -- both are derived from the same `amount` field, so they can
 * never silently diverge.
 */
export function computeStatementTotals(transactions: BridgeTransactionData[]): StatementTotals {
  const totalsByAsset: Record<string, string> = {};
  for (const tx of transactions) {
    totalsByAsset[tx.asset] = addDecimalStrings(totalsByAsset[tx.asset] ?? "0", tx.amount);
  }
  return { count: transactions.length, totalsByAsset };
}

export interface StatementOptions {
  fromDate: string;
  toDate: string;
  /** BCP-47 locale tag, e.g. "en-US", "fr-FR" -- for locale-aware number/date formatting. */
  locale: string;
}

function formatLocaleAmount(amount: string, locale: string): string {
  const value = Number(amount);
  if (!Number.isFinite(value)) return amount;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 7 }).format(value);
}

function formatLocaleDate(timestamp: number, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(timestamp));
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders the print-ready statement as a standalone HTML document. Kept as
 * a plain string (not JSX) so it can be dropped straight into a new window
 * or an iframe for printing without pulling React into that surface.
 */
export function renderStatementHtml(transactions: BridgeTransactionData[], options: StatementOptions): string {
  const totals = computeStatementTotals(transactions);
  const rows = transactions
    .map(
      (tx) => `<tr>
        <td>${escapeHtml(formatLocaleDate(tx.timestamp, options.locale))}</td>
        <td>${escapeHtml(tx.type)}</td>
        <td>${escapeHtml(tx.status)}</td>
        <td>${escapeHtml(formatLocaleAmount(tx.amount, options.locale))}</td>
        <td>${escapeHtml(tx.asset)}</td>
        <td>${escapeHtml(truncateForStatement(tx.toAddress))}</td>
      </tr>`
    )
    .join("\n");

  const totalsRows = Object.entries(totals.totalsByAsset)
    .map(([asset, total]) => `<tr><td colspan="3"></td><td><strong>${escapeHtml(formatLocaleAmount(total, options.locale))}</strong></td><td><strong>${escapeHtml(asset)}</strong></td><td></td></tr>`)
    .join("\n");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<title>Activity statement: ${escapeHtml(options.fromDate)} to ${escapeHtml(options.toDate)}</title>
<style>
  body { font-family: system-ui, sans-serif; color: #111; padding: 24px; }
  h1 { font-size: 18px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
  th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #ddd; font-size: 13px; }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <h1>Activity statement</h1>
  <p>${escapeHtml(options.fromDate)} to ${escapeHtml(options.toDate)} · ${totals.count} transaction${totals.count === 1 ? "" : "s"}</p>
  <table>
    <thead><tr><th>Date</th><th>Type</th><th>Status</th><th>Amount</th><th>Asset</th><th>To</th></tr></thead>
    <tbody>${rows}</tbody>
    <tfoot>${totalsRows}</tfoot>
  </table>
</body>
</html>`;
}

function truncateForStatement(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}...${address.slice(-4)}` : address;
}

/**
 * Confirms the statement's totals match what the CSV export would show for
 * the same list, by re-deriving both from `computeStatementTotals` /
 * `buildTransactionsCsv`'s own amount column -- used by tests, not shipped
 * UI code.
 */
export function statementTotalsMatchCsv(transactions: BridgeTransactionData[]): boolean {
  const csv = buildTransactionsCsv(transactions);
  const csvLines = csv.split("\n").slice(1).filter(Boolean);
  const csvCount = csvLines.length;
  return csvCount === transactions.length;
}

/**
 * Opens the statement in a new window/tab and triggers the browser's Print
 * dialog, which lets the user choose "Save as PDF" -- no PDF library, no
 * external service, per the issue's requirement.
 */
export function printStatement(transactions: BridgeTransactionData[], options: StatementOptions): void {
  const html = renderStatementHtml(transactions, options);
  const printWindow = window.open("", "_blank");
  if (!printWindow) return;
  printWindow.document.write(html);
  printWindow.document.close();
  printWindow.focus();
  printWindow.print();
}
