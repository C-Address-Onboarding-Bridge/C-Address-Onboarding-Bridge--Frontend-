# Sequence Number Caching Strategy

This document describes the invariant that `src/lib/sequenceManager.ts` maintains, why it matters, and how to verify it hasn't regressed. It reflects the reserve → commit/release model introduced in #933 and the per-network cache key from #290.

## The invariant

`getNextSequenceNumber(accountId, server, network)` **reserves and returns the next unused sequence number** for that account on that network — the sequence number the caller must use in the transaction they are about to build and submit. Once a cache entry exists, no two calls receive the same number while the earlier one is still outstanding.

> **Known gap:** two calls that race on an **empty or expired** entry each await their own network fetch before either writes the cache, so both can be handed `networkSequence + 1`. `sequenceManager.test.ts` › "hands out distinct, increasing sequences to two concurrent callers" covers this case and currently fails. Until it is fixed, don't start concurrent builds for the same account before one reservation has resolved.

```ts
getNextSequenceNumber(
  accountId: string,
  server: Horizon.Server | rpc.Server,
  network: StellarNetwork, // "PUBLIC" | "TESTNET"
): Promise<bigint>
```

Concretely:

| Scenario | What `getNextSequenceNumber` returns |
|---|---|
| **Cache miss** (no entry or TTL expired), nothing pending | `networkSequence + 1`, where `networkSequence` is what the network currently has on record for this account. |
| **Cache miss**, reservations still pending above `networkSequence` | `highWaterMark + 1` — the high-water mark is never moved backwards underneath a pending build. |
| **Cache hit** (within the 30 s TTL) | `highWaterMark + 1`. The new number becomes the high-water mark and is added to `pending`. |

Every reservation must later be **committed** or **released** exactly once (see [Call-site contract](#call-site-contract)).

The caller (typically `buildSignAndSubmit` in `src/lib/stellar.ts`) receives a value that is the sequence the transaction will carry. It does **not** need to add anything to it.

### The `Account` constructor caveat

The Stellar SDK's `Account` constructor expects the **current** on-chain sequence number, not the "next" one, and `TransactionBuilder` increments it when it builds. Because `getNextSequenceNumber` returns the next-to-use value, the call site must subtract `1n` before passing it to `Account`:

```ts
const sequence = await getSequence();
const account = new Account(sourceAddress, (sequence - 1n).toString());
```

This subtraction is intentional and happens only inside `buildSignAndSubmit` in `src/lib/stellar.ts`. Every other consumer of the returned value uses it as-is.

## Why this matters

Stellar transactions require an exact, non-repeating sequence number. If two transactions for the same account are submitted with the same sequence number, the second one fails with `tx_bad_seq`. If a number is skipped — reserved but never submitted, and never handed back — every later transaction is built past a gap and is also rejected with `tx_bad_seq`. And if the cached value drifts from what the network actually has (e.g. because another client submitted a transaction for the same account), the transaction will be rejected until the cache is invalidated and re-fetched.

Two classes of bug have caused real failures here:

- **Off-by-one** — returning `networkSequence` instead of `networkSequence + 1`, or failing to advance on cache hits.
- **Concurrency** — before #933 the cache returned the same value to every caller until a commit, so a batch submission and a single payment (or a double-clicked confirm button) built concurrently were both handed `N`, and one always failed with `tx_bad_seq`.

This document exists to prevent regressions of both.

## How the cache works

The cache is a module-level `Map` keyed by `` `${network}:${accountId}` ``. The same G-address exists independently on testnet and mainnet with unrelated sequence numbers; keying on the address alone let a Freighter network switch inside the TTL serve the other chain's sequence (#290).

Each entry holds:

| Field | Meaning |
|---|---|
| `baseSequence` | Last sequence known to have been consumed on-chain — the value fetched from the network, advanced by commits. |
| `fetchedAt` | When `baseSequence` was last fetched; the entry is re-fetched once it is `CACHE_TTL_MS` (30 s) old. |
| `highWaterMark` | Highest sequence handed out so far. Only reservations and commits move it forward. |
| `pending` | Set of sequences that have been reserved but not yet committed or released. |

The lifecycle:

1. **Reserve.** `getNextSequenceNumber` re-fetches from Horizon / Soroban RPC if the entry is missing or older than the TTL, then does `highWaterMark += 1n`, adds the new value to `pending`, and returns it. On a re-fetch, `highWaterMark` is reset to the network's sequence **only if `pending` is empty** (or the network is already ahead); otherwise outstanding reservations keep it where it is.
2. **Commit.** `commitSequenceNumber(accountId, network, sequence)` removes `sequence` from `pending` and advances `baseSequence` (and `highWaterMark`, if needed) to at least `sequence`. Use it when the transaction reached the ledger.
3. **Release.** `releaseSequenceNumber(accountId, network, sequence)` removes `sequence` from `pending`. If it was the most recent reservation (`sequence === highWaterMark`), the high-water mark steps back by one so the number is reused. If a higher reservation is still outstanding, the mark is left alone — that later transaction already depends on this number, so it cannot be handed out again.
4. **Invalidate.** `invalidateSequenceCache(accountId, network)` deletes only that `(network, account)` entry, so the next reservation re-fetches. The same address on the other network is untouched. `clearAllSequenceCache()` drops every entry (tests, or a full reset).

Commit and release are no-ops if the entry has already been invalidated.

## Commit, release, or retry?

Whether a reserved number was **consumed** depends on whether the transaction reached the ledger. `wasSubmittedToLedger(error)` answers that from a Horizon error: it returns `true` when the error carries a transaction result code other than `tx_bad_seq` / `tx_too_late`.

| Outcome | Sequence consumed? | Action |
|---|---|---|
| Success | Yes | `commitSequenceNumber` |
| `tx_failed` (e.g. `op_underfunded`) or any other ledger result code | Yes — a failed transaction still burns its sequence | `commitSequenceNumber` |
| `tx_bad_seq` | No — rejected before being applied | `releaseSequenceNumber`, then `invalidateSequenceCache` and retry |
| `tx_too_late` | No — rejected before being applied | `releaseSequenceNumber` |
| Wallet rejection / prompt cancelled | No — never submitted | `releaseSequenceNumber` |
| Network error building or sending the request (no result envelope) | No | `releaseSequenceNumber` |

`withSequenceRetry` applies this table for you:

```ts
withSequenceRetry(
  accountId,
  async (getSequence) => { /* build, sign, submit */ },
  server,
  network,
  maxRetries = 1,
)
```

- On success it commits the sequence returned by `getSequence`.
- On `tx_bad_seq`, if retries remain, it releases the sequence, invalidates the `(network, account)` entry, waits `200 ms × attempt`, and calls `fn` again with a fresh reservation.
- On any other error (or once retries are exhausted) it commits if `wasSubmittedToLedger(error)` is true and releases otherwise, then rethrows.

## Call-site contract

Anyone calling `getNextSequenceNumber` or working with `withSequenceRetry` must preserve these rules:

- **Do** use `withSequenceRetry` for any transaction submission. It handles reservation, commit/release and `bad_seq` recovery. Call the `getSequence` it passes you **once per attempt**: it only tracks the most recent reservation, so a second call inside the same attempt leaks the first.
- **Do** pass the `network` that `server` points at, to every function above. All of them are keyed by `(network, account)`.
- **Do not** call `getNextSequenceNumber` directly unless you also guarantee exactly one `commitSequenceNumber` or `releaseSequenceNumber` for the returned value on every path, including thrown errors. A reservation that is never settled stays in `pending` for the life of the page. That stops a TTL refetch from moving the high-water mark back to the network's value, so after an external transaction or a dropped submission every later build is past a gap and fails with `tx_bad_seq`.
- **Do not** adjust the returned value (add/subtract) except at the `Account` constructor inside `buildSignAndSubmit` in `src/lib/stellar.ts`.
- **Do not** submit two transactions with the same reserved value — each reservation is for exactly one transaction.
- **Do** call `invalidateSequenceCache(accountId, network)` if you know the account's sequence has been altered externally (e.g. a `tx_bad_seq` error outside `withSequenceRetry`). Release any outstanding reservation first, as `withSequenceRetry` does.

## Regression tests

The following test suites guard this invariant:

| Test file | What it verifies |
|---|---|
| `src/__tests__/sequenceManager.test.ts` — `getNextSequenceNumber`, `invalidateSequenceCache`, `clearAllSequenceCache` | Cache miss fetches `networkSequence + 1`, cache hits advance by one, TTL expiry re-fetches, a failed fetch caches nothing (#529), invalidation is a no-op for unknown entries (#530) and forces a re-fetch. |
| `sequenceManager.test.ts` — "network scoping" | The same address is independent across networks, each network's entry advances on its own, and invalidation (direct or via `withSequenceRetry`) drops only the `(network, account)` pair (#290). |
| `sequenceManager.test.ts` — "concurrent reservations" (#933) | Two concurrent callers get distinct, increasing sequences (currently failing on a cold cache — see [Known gap](#the-invariant)); releasing the latest reservation lets it be reused; releasing a non-tail reservation leaves the high-water mark alone; commit advances the base while a higher reservation is pending; a TTL refetch never moves the high-water mark backwards while reservations are pending. |
| `sequenceManager.test.ts` — "wasSubmittedToLedger" (#933) | `tx_bad_seq` and `tx_too_late` count as not submitted, `tx_failed` counts as submitted, and a wallet rejection with no result envelope counts as not submitted. |
| `sequenceManager.test.ts` — "withSequenceRetry", "withSequenceRetry sequence lifecycle" | Retries once on `bad_seq` with backoff and invalidates between attempts, doesn't retry other errors, commits on `tx_failed`, and releases on wallet rejection. |
| `sequenceManager.test.ts` — "isBadSequenceError" | Horizon and message-based `tx_bad_seq` detection. |
| `src/__tests__/stellar-sequence-integration.test.ts` | End-to-end: `buildAndSubmitPayment` uses consecutive, strictly incrementing sequence numbers (100, 101) across two calls, re-fetches the fresh network sequence (102) after TTL expiry without collision, and never carries a testnet sequence into a mainnet transaction. |

Run both suites to verify the invariant:

```bash
npm run test -- --run src/__tests__/sequenceManager.test.ts src/__tests__/stellar-sequence-integration.test.ts
```
