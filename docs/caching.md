# Caching & Client Storage

This document is the map of every cache and every piece of persisted state in the frontend: what is cached, how long for, what invalidates it, and the rules for adding a new one. Caching here happens in four places — in-process (a `Map` in a module), in the browser's Web Storage (`localStorage` / `sessionStorage`), in the service worker's Cache Storage, and in Next.js's own build-hashed asset caching — and each is easy to get subtly wrong.

The app does have server-side code: Next.js route handlers under `src/app/api/**` and a proxy to the bridge backend (`src/lib/backendProxy.ts`). None of them keeps a cache of its own; `backendProxy.ts` holds only an in-memory per-IP rate-limit window.

Related: [Sequence Number Caching](sequence-numbers.md) covers the sequence-number cache's correctness invariant in depth.

`src/__tests__/caching-doc.test.ts` fails if a storage key constant in `src/` is not mentioned in this document — add a row below when you add a key.

## At a glance

### In-process and framework caches

| Cache | Location | Scope & key | Lifetime | Invalidated by |
|---|---|---|---|---|
| Account balances | `src/lib/stellar.ts` | Module `Map`, key `address:network` | 10 s TTL | TTL expiry, failed fetch (evicted), `clearAccountBalancesCache()` |
| Account sequence numbers | `src/lib/sequenceManager.ts` | Module `Map`, key `network:accountId` | 30 s TTL for the on-chain base; reservations until committed/released | TTL expiry, `invalidateSequenceCache()`, `clearAllSequenceCache()`, `tx_bad_seq` retry |
| Transaction list identity | `src/components/routes/dashboard-page.tsx` | React state, per mount | Component lifetime | A poll tick whose `id`/`status` set differs |
| Service-worker cache | `public/sw.js` | Cache Storage bucket `c-address-bridge-<CACHE_VERSION>`, keyed by request URL | Until the worker version changes | A new `CACHE_VERSION` (old buckets deleted on `activate`), query-string entries evicted on write, clearing site data |
| Static assets / RSC payloads | Next.js | Per build | Build hash | Redeploy |

### `localStorage`

| Key | Defined in | Scope | Lifetime | Cleared by |
|---|---|---|---|---|
| `wallet:session` | `src/lib/session.ts` | Origin-wide | 12 h TTL (`SESSION_TTL_MS`) | Overwritten on connect/disconnect; `clearSession()`; TTL lapse or a corrupt/future-dated record on read |
| `wallet:notifications:<network>:<address>` | `src/lib/notifications.ts` | Per wallet + network (URI-encoded) | Until cleared; capped at 50 entries (`MAX_NOTIFICATIONS`) | "Clear all" in the notification centre (`clearNotifications(scope)`) |
| `wallet:notifications` | `src/lib/notifications.ts` | Origin-wide fallback used when no wallet is connected | Until cleared | `clearNotifications()` with no scope |
| `wallet:lastActivity` | `src/lib/inactivityTimeout.ts` | Origin-wide (shared across tabs) | Rewritten on user activity (throttled) | Never removed — only overwritten |
| `wallet:reauthRequired` | `src/lib/inactivityTimeout.ts` | Origin-wide | Set on inactivity timeout, until re-confirmed | `clearReauthRequired()` from `ReauthGate` after the user re-confirms |
| `telemetry:consent` | `src/lib/telemetry.ts` | Origin-wide | Until changed | `setConsentStatus()` overwrites; `clearTelemetryConsent()` |
| `telemetry:firstVisit` | `src/lib/telemetry.ts` | Origin-wide | Written once on first consent choice | `clearTelemetryConsent()` |
| `telemetry:enabled` | `src/lib/telemetry.ts` | Origin-wide | Until changed | `enableTelemetry()` / `disableTelemetry()` overwrite; `clearTelemetryConsent()` |
| `telemetry:events` | `src/lib/telemetry.ts` | Origin-wide buffer, capped at 100 events | Until flushed | Flush; consent `denied`; `clearTelemetryConsent()` |
| `addressBook:recipients:<network>` | `src/lib/addressBook.ts` | Per network (not per wallet) | Until removed | Deleting recipients in the UI; clearing site data |
| `addressBook:recipients` | `src/lib/addressBook.ts` | Legacy, pre-network-split | Migration only | Migrated into the per-network key and removed on first load |
| `fundingSchedules:v1:<network>` | `src/lib/fundingSchedules.ts` | Per network (not per wallet) | Until removed | Deleting schedules in the UI; clearing site data |
| `fundingSchedules:v1` | `src/lib/fundingSchedules.ts` | Legacy, pre-network-split | Migration only | Migrated into the per-network key and removed (left in place if the write fails) |
| `profile:<address>:name` | `src/lib/profile.ts` | Per address | Until removed | "Clear" on the profile page (`clearDisplayName`) |
| `avatar:<address>` | `src/lib/avatar.ts` | Per address | Until removed | "Remove" button (`removeAvatar`); clearing site data |
| `referral:capturedCode:<network>` | `src/lib/referrals.ts` | Per network | 30 days (`REFERRAL_CODE_TTL_MS`) | TTL lapse or corrupt value on read; `clearStoredReferralCode()` |
| `onboarding:guided:v1` | `src/components/onboarding-flow.tsx` | Origin-wide; last step index, or `"completed"` | Until cleared | Never cleared by the app |
| `onboarding:guided:route:v1` | `src/components/onboarding-flow.tsx` | Origin-wide | Until cleared | Choosing no route on the routes step |
| `onboarding:checklist` | `src/components/OnboardingChecklist.tsx` | Origin-wide | Until cleared | Overwritten when steps change or the checklist is dismissed |
| `ui:theme` | `src/contexts/ThemeContext.tsx` (also read pre-hydration by `public/theme-init.js`) | Origin-wide | Until changed | Theme toggle overwrites |
| `ui:locale` | `src/contexts/LocaleContext.tsx` | Origin-wide | Until changed | Locale switcher overwrites |
| `ff_remote_cache` | `src/lib/featureFlags.ts` | Origin-wide | Until the next successful `/api/feature-flags` fetch (no TTL) | Overwritten on every successful fetch; used only as the fallback when the fetch fails |
| `ff_bucket_id` | `src/lib/featureFlags.ts` | Origin-wide random rollout bucket | Permanent | Clearing site data |
| `ff_dev_overrides` | `src/lib/featureFlags.ts` | Origin-wide; read in `development` builds only | Until cleared | Dev panel reset |

### `sessionStorage` (per tab, gone when the tab closes)

| Key | Defined in | Holds | Cleared by |
|---|---|---|---|
| `bridge:form-state:v1` | `src/app/bridge/page.tsx` | In-progress bridge form (`form`/`review` steps) across a mobile-wallet hand-off | Wallet not connected on the bridge page; `clearSensitiveState()` on inactivity timeout |
| `bridge:in-flight` | `src/components/error-boundary.tsx` | Submitted-but-unconfirmed transaction, so the error boundary can link to it after a crash | Bridge page reset (`clearInFlightTransaction`); transaction details page once the status is `confirmed`/`failed`. **Not** cleared by `clearSensitiveState()` (#939) |
| `bridge:mainnet-confirmed` | `src/lib/mainnetConfirmation.ts` | `"1"` once the user confirmed mainnet transactions this session | Closing the tab |

### What disconnect and inactivity timeout wipe

Neither action is a "log out and clear everything":

- **Wallet disconnect** (`WalletProvider.disconnect`) writes a `disconnected` record to `wallet:session` (`markDisconnected`) and resets in-memory wallet state. It removes nothing from storage. On the bridge page, the now-disconnected wallet also triggers removal of `bridge:form-state:v1`.
- **Inactivity timeout** sets `wallet:reauthRequired` and calls `clearSensitiveState()`, which removes only the keys in its `SENSITIVE_SESSION_STORAGE_KEYS` allow-list — currently `bridge:form-state:v1`. It is deliberately an allow-list rather than `sessionStorage.clear()`, so the `bridge:in-flight` record of a possibly-successful transaction survives (#939).

Per-wallet data (`wallet:notifications:<network>:<address>`, `profile:<address>:name`, `avatar:<address>`) is isolated by its key rather than wiped: connecting a different wallet reads a different key (#694). Address book and funding schedules are keyed per network only, so they are shared by every wallet used in the same browser.

## Network caches (in-process)

### Account balances — 10 s, promise-level

`getAccountBalances(address, network)` in `src/lib/stellar.ts` is called from two places that often run seconds apart: the Bridge page's "Use connected wallet" check, and the Dashboard on mount plus every 30 s poll tick. Without a shared cache, navigating between those pages issues a fresh Horizon round-trip for data that was just fetched.

Three properties are load-bearing:

1. **The entry stores the in-flight promise, not the resolved value.** Concurrent callers inside the window share a single Horizon request instead of racing to start their own.
2. **Failures are evicted.** `getAccountBalances` never rejects — it falls back to `{ total: "0", balances: [] }` (or `unfunded: true` on a 404). Caching that fallback would pin a bogus zero balance for the whole TTL, so the entry is deleted in a `.catch()` and the next call retries the network.
3. **The TTL is shorter than the Dashboard poll interval** (10 s vs 30 s). This is what keeps the poll meaningful: every tick misses the cache and fetches fresh data. **If you shorten `DASHBOARD_POLL_INTERVAL_MS` below `BALANCE_CACHE_TTL_MS`, the poll silently starts serving cached data.** Keep that ordering.

The key includes the network because the same address exists independently on testnet and mainnet.

### Sequence numbers — 30 s base, reserve then commit/release

`getNextSequenceNumber(accountId, server, network)` caches the on-chain sequence per `network:accountId` for 30 s. Each call *reserves* the next number by advancing a per-entry `highWaterMark` and adding it to a `pending` set, so concurrent builders always get distinct numbers (#933). Every reservation must then be either **committed** (`commitSequenceNumber` — the transaction reached the ledger, including a `tx_failed` result) or **released** (`releaseSequenceNumber` — it never did, e.g. a wallet cancel). `withSequenceRetry` does this for you.

It is the one cache in the codebase where a stale hit causes a *failed transaction* (`tx_bad_seq`) rather than stale pixels, so it has its own document and its own regression suites — read [sequence-numbers.md](sequence-numbers.md) before touching it.

Two rules from that document are worth repeating here:

- The key must include the network. Keying on the address alone let a Freighter network switch inside the TTL serve the other chain's sequence (#290).
- `withSequenceRetry` releases the reservation and invalidates the entry between attempts, so a `bad_seq` recovers on the next try instead of looping on the same bad value.

## Render-level memoisation

The Dashboard's 30 s poll re-fetches transactions on every tick, but the underlying Horizon records are immutable — the only meaningful changes are which transactions exist and their status. `areTransactionsEqual` compares `id` and `status` pairwise and, when nothing changed, `setTransactions` is called with the **previous array reference**. React then bails out of re-rendering the memoised `<TransactionHistory>`.

This is a cache in the sense that matters for performance: the payload is refreshed, the reference is not. If you add a field to `BridgeTransactionData` that can change after a transaction is first seen, add it to `areTransactionsEqual` or the UI will keep showing the old value.

## Service-worker cache

`public/sw.js` is registered only when `NEXT_PUBLIC_ENABLE_SW=true` (`src/lib/serviceWorker.ts`, which holds the same constants and routing rules as tested pure functions; `src/__tests__/serviceWorker.test.ts` asserts the two agree). When it is registered, it is the cache most likely to serve stale content after a deploy (#887, #890).

**Storage.** One Cache Storage bucket named `CACHE_PREFIX + CACHE_VERSION` (`c-address-bridge-v1` by default). Nothing is pre-cached on `install`.

**What it caches.**

- *Cache-first:* same-origin `GET` requests for static files by extension (`.css`, `.js`, `.png`, `.svg`, `.woff2`, …). In practice this is meant for `/_next/static/*`, whose filenames are content-hashed.
- *Network-first:* every other same-origin `GET` (documents). The response is stored, but the cache is read only as an offline fallback.

**What it never caches.**

- Non-`GET` requests, non-HTTP(S) URLs, and anything cross-origin.
- `/api` and `/api/*`.
- Horizon and Soroban RPC origins (`NEVER_CACHE_ORIGINS`) — stale consensus state would produce invalid transactions.
- Unhashed public files: `/theme-init*`, `/aframp-widget*`, `/cex/*` (#887).
- Non-OK, partial (`206`) and opaque responses.
- After every cache-first write, any stored entry whose URL has a query string (funding links, form prefills, `?_rsc=` payloads) is evicted (#890).

**How a version bump evicts it.** On `activate`, the worker deletes every bucket that starts with `CACHE_PREFIX` but is not the current `CACHE_NAME`, then claims open clients. A new `CACHE_VERSION` therefore drops everything the previous worker cached. The version lives in two places that must agree: `SW_CACHE_VERSION` in `src/lib/serviceWorker.ts` and `CACHE_VERSION` in `public/sw.js`. `scripts/sync-sw-version.mjs` rewrites the latter from `NEXT_PUBLIC_BUILD_ID` / `VERCEL_GIT_COMMIT_SHA` / `GITHUB_SHA` for a per-deploy version. It is not part of `npm run build`, so run it in your deploy pipeline or bump both constants by hand. Never derive the version from `Date.now()`: the worker script is re-evaluated on every idle wake-up (#998).

## Browser storage

All persisted state is namespaced with a `<domain>:` prefix (except the `ff_*` feature-flag keys) and lives behind a small module rather than direct `localStorage` calls at the point of use. Every one of those modules follows the same three rules:

1. **SSR-safe.** `typeof window === "undefined"` returns a default; the `window.localStorage` access is itself wrapped in `try/catch` because it throws outright in some privacy modes.
2. **Never read during render.** Components read storage in an effect after mount (see `AvatarUpload`) or lazily on first use behind a ref (see `WalletProvider`). Reading it during render makes server and client output differ and breaks hydration — the same class of bug as #291.
3. **Treat stored values as untrusted input.** `localStorage` is user-writable and survives across deploys, so values are re-validated on read: a corrupt wallet session falls back to a clean one, an avatar that is not a `data:image/...;base64,...` URL is discarded rather than handed to an `<img src>`, and stored notification hrefs are re-checked before rendering (#695). The app's CSP (`img-src 'self' data:`) is the second layer of that defence.

### `wallet:session` — 12 h

Holds the answer to "did the user press Disconnect?", plus the address it applied to and a write timestamp. The connection poller runs every 3–10 s and would otherwise re-adopt the wallet from Freighter immediately after a reload, silently undoing the disconnect (#288 fixed this in memory; #343 made it survive reloads).

The record lapses after `SESSION_TTL_MS` so a disconnect from days ago does not suppress the wallet forever, and a record stamped in the future — a clock change or hand-edited storage — is treated as expired. `WalletProvider` hydrates the flag **once**, on the first poll, and reads a ref afterwards, so the poll itself does no storage work.

### `wallet:notifications:<network>:<address>` — per wallet

Notifications are keyed per wallet and network so one wallet never sees another's history in the same browser (#694). The unscoped `wallet:notifications` key is only used when no wallet is connected. The list is capped at `MAX_NOTIFICATIONS` (50), newest first. The notification centre listens for `storage` events so other tabs stay in sync.

### `wallet:lastActivity` / `wallet:reauthRequired` — inactivity re-auth

`wallet:lastActivity` is shared by every tab so activity in one tab keeps the others alive. When it is older than `INACTIVITY_TIMEOUT_MS` (15 min), `wallet:reauthRequired` is set and stays set — across reloads — until `ReauthGate` clears it after the user re-confirms (#935).

### `avatar:<address>` — until removed

The avatar is a base64 data URL, capped at 512 KB before encoding (`AVATAR_MAX_BYTES`). It is keyed per address so connecting a different account shows that account's own image. Nothing is uploaded anywhere; clearing site data removes it. Keep the cap small: the encoded string is ~33% larger than the file and the ~5 MB origin quota is shared with every other key above. `saveAvatar` returns `false` on a quota failure so the UI can say so instead of losing the image silently.

### Feature flags: `ff_remote_cache`, `ff_bucket_id`, `ff_dev_overrides`

`ff_remote_cache` is the last successful response from `/api/feature-flags`, used only when a later fetch fails (otherwise every flag falls back to off). `ff_bucket_id` is a random id that keeps the user in the same rollout bucket across visits. `ff_dev_overrides` holds developer-only overrides, read in `development` builds only and ahead of both the env-var override and the rollout bucket. See `src/lib/featureFlags.ts`.

### `bridge:in-flight` — must survive timeouts

Written when a bridge transaction is submitted and cleared when it reaches a terminal state. The error boundary reads it to tell the user that a transaction may still be confirming. Never add it to a blanket clear: wiping it would hide a real, possibly-successful transaction (#939).

## HTTP & framework caching

The app sets no `Cache-Control` headers of its own. `next.config.ts` adds static security headers (`X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, and the relaxed `/widget` variants); since #879 the Content-Security-Policy itself — including the per-request nonce and the widget's `frame-ancestors` allowlist — is set per request in `src/proxy.ts`. Static assets and RSC payloads are cached by Next.js under the build hash and are invalidated by a redeploy.

Horizon and Soroban RPC responses are **not** HTTP-cached, and the service worker never caches them; the only layer in front of them is the in-process caches above. If you add a fetch to a new origin, remember it must also be added to the CSP `connect-src` list in `src/proxy.ts`.

## Adding a new cache

1. **Put the network in the key** if the value can differ between testnet and mainnet.
2. **Pick a TTL shorter than the fastest consumer's refresh interval**, and write down why in a comment next to the constant.
3. **Do not cache failures or fallback values.** Evict on rejection so the next call retries.
4. **Export a `clear…Cache()` function.** Tests need to reset module-level state between cases; module `Map`s persist for the lifetime of the module.
5. **Reset it in `beforeEach`** in any suite that exercises it, or a passing test will leak into the next one.
6. **Add it to the tables above**, with scope, lifetime and what clears it — and decide whether disconnect or `clearSensitiveState()` should remove it.

## Verifying cache behaviour

```bash
# Balance cache: TTL hit, per-key isolation, failure eviction
npm test -- src/__tests__/stellar.test.ts

# Sequence cache: reservations, commit/release, TTL expiry, invalidation, bad_seq retry
npm test -- src/__tests__/sequenceManager.test.ts src/__tests__/stellar-sequence-integration.test.ts

# Browser storage: session TTL/corruption, avatar validation and per-address keys
npm test -- src/__tests__/session.test.ts src/__tests__/avatar.test.ts

# Service worker: routing rules and sw.js / serviceWorker.ts agreement
npm test -- src/__tests__/serviceWorker.test.ts

# Every storage key constant in src/ is listed in this document
npm test -- src/__tests__/caching-doc.test.ts

# Poll behaviour while the tab is hidden
npm test -- src/__tests__/pollingVisibility.test.ts
```

## Retiring a broken service worker

When `NEXT_PUBLIC_ENABLE_SW` is not `true`, the registrar calls `unregisterServiceWorkers()` on load. It unregisters every registration whose script is `/sw.js` and deletes caches starting with `c-address-bridge-`. To retire a broken worker, redeploy with the flag off; each browser cleans up on its next visit (the old worker may serve that one page load).
