# Environment Variables

Variables prefixed with `NEXT_PUBLIC_` are inlined into the browser bundle by Next.js at build time and are visible to every visitor. Never place secrets, private API keys, or credentials in `NEXT_PUBLIC_*` variables.

## Publishable vs. Secret Keys

- **Publishable (public) keys** such as `NEXT_PUBLIC_MOONPAY_API_KEY` and `NEXT_PUBLIC_TRANSAK_API_KEY` identify your app to third-party client SDKs/widgets. They are safe to expose in the browser because they are domain-restricted or intended for client-side widget initialization.
- **Secret keys** such as `BACKEND_API_KEY`, `MOONPAY_SECRET_KEY`, and `TRANSAK_SECRET_KEY` grant privileged access or sign requests. They must remain **server-only** (never prefixed with `NEXT_PUBLIC_`) so they are only read by Next.js Route Handlers and server code.

## Variable Reference

| Variable | Visibility | Reason |
|---|---|---|
| `NEXT_PUBLIC_STELLAR_NETWORK` | Public | Client and server both need to know whether to target `TESTNET` or `PUBLIC`. |
| `NEXT_PUBLIC_API_URL` | Public | Base URL of the backend API used by client and server proxy helpers. |
| `BACKEND_API_KEY` | Server-only | Backend `X-API-Key` attached exclusively by `src/app/api/backend/` proxy routes; exposing it would leak privileged API access. |
| `NEXT_PUBLIC_SOROBAN_RPC_URL_TESTNET` | Public | Public Soroban RPC endpoint used by browser wallet/contract calls on Testnet. |
| `NEXT_PUBLIC_SOROBAN_RPC_URL_PUBLIC` | Public | Public Soroban RPC endpoint used by browser wallet/contract calls on Mainnet. |
| `NEXT_PUBLIC_SOROBAN_RPC_URL` | Public | Optional RPC URL alias read by client and CSP configuration. |
| `NEXT_PUBLIC_SOROBAN_RPC_TESTNET_URL` | Public | Optional Testnet RPC URL alias read by client and CSP configuration. |
| `NEXT_PUBLIC_SOROBAN_RPC_MAINNET_URL` | Public | Optional Mainnet RPC URL alias read by client and CSP configuration. |
| `NEXT_PUBLIC_HORIZON_URL_PUBLIC` | Public | Custom Horizon endpoint override for Mainnet browser queries. |
| `NEXT_PUBLIC_HORIZON_URL_TESTNET` | Public | Custom Horizon endpoint override for Testnet browser queries. |
| `NEXT_PUBLIC_BRIDGE_CONTRACT_ID` | Public | Public on-chain Soroban bridge contract address. |
| `NEXT_PUBLIC_MOONPAY_API_KEY` | Public | Publishable MoonPay client key used to initialize the onramp widget. (`MOONPAY_SECRET_KEY` must remain server-only.) |
| `NEXT_PUBLIC_TRANSAK_API_KEY` | Public | Publishable Transak client key used to initialize the onramp widget. (`TRANSAK_SECRET_KEY` must remain server-only.) |
| `NEXT_PUBLIC_CEX_BRIDGE_DEPOSIT_ADDRESS` | Public | Public deposit address shown in the CEX routing UI. |
| `WIDGET_ALLOWED_ORIGINS` | Server-only | Controls allowed parent frame origins in server-side embed headers. |
| `NEXT_PUBLIC_ENABLE_SW` | Public | Client toggle (`"true"`) to register the browser service worker. |
| `NEXT_PUBLIC_SITE_URL` | Public | Canonical site URL used for metadata, `sitemap.xml`, and `robots.txt`. |
| `NEXT_PUBLIC_TRANSACTION_STATUS_URL` | Public | Endpoint URL polled by the browser for transaction status updates. |
| `FEATURE_FLAGS_JSON` | Server-only | Server-side JSON override for feature flags before serialization. |
| `NEXT_PUBLIC_FEATURE_FLAGS` | Public | Client-side feature flags JSON bundled into the browser. |
| `INDEXER_EVENTS_URL` | Server-only | Internal/indexer endpoint queried only by the `/api/activity` route handler. |
| `NEXT_PUBLIC_INITIAL_JS_BUDGET_KB` | Build-only | Read only by `next.config.ts` during the build to enforce the JS bundle budget; not emitted to the browser. |
