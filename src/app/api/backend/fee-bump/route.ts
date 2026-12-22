import { proxyToBackend } from "@/lib/backendProxy";

/** Proxies lib/feeBump.ts to the backend's sponsor fee-bump endpoint (#1165). Endpoint path is a design assumption, see docs/fee-bump-design.md. */
export async function POST(request: Request) {
  return proxyToBackend(request, "/api/v1/fee-bump");
}
