import { proxyToBackend } from "@/lib/backendProxy";

/** Proxies lib/cexWithdrawal.ts to the backend's CEX withdrawal registration (#1115). Path follows the backend's routeCexWithdrawal; reconcile if it differs. */
export async function POST(request: Request) {
  return proxyToBackend(request, "/api/v1/cex/withdrawals");
}
