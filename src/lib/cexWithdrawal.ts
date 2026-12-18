/**
 * Registers a CEX withdrawal with the backend (#1115) so the deposit memo
 * the user attaches can be matched to the full target C-address. The page
 * must show the memo/reference the backend returns, never a locally derived
 * truncated suffix.
 */
export interface CexWithdrawalRegistration {
  memo: string;
}

export async function registerCexWithdrawal(
  exchange: string,
  targetCAddress: string,
  fetchImpl: typeof fetch = fetch,
): Promise<CexWithdrawalRegistration> {
  const response = await fetchImpl("/api/backend/cex/withdrawals", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exchange: exchange.toLowerCase(), targetCAddress }),
  });
  if (!response.ok) throw new Error(`Withdrawal registration failed (${response.status})`);
  const body = (await response.json().catch(() => null)) as { memo?: unknown; reference?: unknown } | null;
  const memo = typeof body?.memo === "string" ? body.memo : typeof body?.reference === "string" ? body.reference : "";
  if (!memo) throw new Error("Backend returned no deposit memo");
  return { memo };
}
