# Sponsored fee-bump transactions (#1165)

Design record. New users without XLM cannot pay fees to fund a C-address.

## Flow

1. The client builds the inner transaction and the **user signs only the inner transaction**.
2. The client POSTs `{ xdr, networkPassphrase }` to `/api/backend/fee-bump` (same-origin proxy that attaches the API key server-side).
3. The backend validates the request against sponsorship limits, wraps the inner transaction in a fee-bump envelope signed by the sponsor key, and returns `{ xdr }`.
4. `src/lib/feeBump.ts` verifies the envelope is a `FeeBumpTransaction` whose inner hash equals the hash of what the user signed, then the client submits it.
5. On any failure (`FeeBumpError`) the UI falls back to the user paying their own fee.

## Server-side limits (backend responsibility)

- Per-account and per-IP daily sponsorship caps, global budget cap.
- Only allow-listed operation types/contracts (bridge funding), maximum fee-bump base fee.
- Sponsor key never leaves the backend; the browser never sees it.

## Status

Client helper, proxy route and tests are in this repo. The backend endpoint `/api/v1/fee-bump` is an assumption that must be reconciled with the backend; no UI toggle is wired yet, so existing flows are unchanged.
