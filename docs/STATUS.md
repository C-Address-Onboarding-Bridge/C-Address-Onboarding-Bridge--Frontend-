# User-Facing Status and Incident Visibility

This document explains how the C-Address Bridge surfaces service health and incident status to users (#498).

## Overview

When the API is degraded or dependencies are unhealthy, users need to know:
1. That there's a problem (not blaming their wallet or network)
2. Which parts of the service are affected
3. When it recovers

The status system automatically polls the API health endpoint and shows contextual errors based on what actually failed.

## Architecture

### Components

1. **API Client** (`src/lib/api.ts`) — Fetches health status and classifies errors
2. **Health Hook** (`src/hooks/useHealthStatus.ts`) — Polls at regular intervals
3. **Status Banner** (`src/components/status-banner.tsx`) — Displays user-facing messages
4. **Error Classification** (`classifyError` in `src/lib/api.ts`) — Buckets errors into wallet, network, service or unknown

### Health Endpoint

The backend exposes a health check at:

```
GET /health
```

Real response format (note: `ok`, not `healthy`; `dependencies`/`circuits`, not `services`/`circuitBreakers`):

```json
{
  "status": "ok" | "degraded" | "unhealthy",
  "timestamp": "2026-08-27T12:00:00Z",
  "dependencies": {
    "horizon": "up" | "down" | "degraded",
    "soroban_rpc": "up" | "down" | "degraded",
    "api": "up" | "down" | "degraded"
  },
  "circuits": {
    "transaction_submission": {
      "state": "closed" | "open" | "half-open",
      "failures": 5,
      "lastFailure": "2026-08-27T11:55:00Z"
    }
  }
}
```

`getHealthStatus` (`src/lib/api.ts`) passes this through `parseHealthResponse`,
which validates it at runtime and maps it into the UI's stable `HealthStatus`
model — `ok`/`healthy` both normalize to `status: 'healthy'`, `dependencies`
becomes `services`, and `circuits` becomes `circuitBreakers`. Dependency/
circuit key names aren't assumed beyond having a recognized state value, and
a response that doesn't parse degrades to empty maps rather than throwing, so
a further backend shape change can't crash the banner the way this one did.

## User-Facing Behavior

### Status Banner

A banner at the top of the page shows:

- **Degraded service:** Yellow banner with "Service Degradation" heading and affected services
- **Unhealthy service:** Red banner with "Service Unavailable" heading
- **Recovered:** Banner automatically dismisses after 5 seconds of stable health

### Banner Messaging

The banner body is the string returned by `getStatusMessage(health)`
(`src/lib/api.ts`). There are only these outcomes:

| `health.status` | Banner text |
| --- | --- |
| `healthy` | none — `getStatusMessage` returns `null` |
| `degraded`, some services not `up` | `Service degradation detected: <services>. Features may be slower.` |
| `degraded`, every service `up` | `Service degradation detected. Features may be slower.` |
| `unhealthy` | `Service is currently unavailable. Please try again later.` |

`<services>` is the comma-separated list of `health.services` keys whose state
is not `up`, with underscores replaced by spaces — e.g.
`Service degradation detected: horizon, soroban rpc. Features may be slower.`

There is no per-service copy (e.g. a separate Horizon or Soroban message), and
nothing reads `health.circuitBreakers` to produce a circuit-breaker message: an
open circuit only shows up in the banner if the backend also reports an
overall `degraded`/`unhealthy` status.

### Error Classification

`classifyError(error)` (`src/lib/api.ts`) maps a caught error to a coarse
category. It takes **one argument** and returns a bare string — it does not
read the health status and does not produce a message:

```typescript
export type ErrorCategory = 'wallet' | 'network' | 'service' | 'unknown';
export function classifyError(error: unknown): ErrorCategory;
```

It lower-cases the error's `name`, `code` and `message` and matches substrings,
in this order (first match wins):

| Category | Matches on |
| --- | --- |
| `wallet` | `wallet`, `freighter`, `user rejected`, `user denied`, `rejected by user`, `not connected`, `no account` |
| `network` | `network`, `timeout`, `timed out`, `offline`, `fetch failed`, `failed to fetch` |
| `service` | `service`, `unavailable`, `horizon`, `soroban`, `rpc`, `500`, `502`, `503` |
| `unknown` | anything else |

Wallet is checked first so a wallet error that mentions the network (e.g.
"Network changed in Freighter") is still classified as `wallet`.

There is no `user` category: validation failures (invalid address,
insufficient balance, …) are handled by the form validators before a request
is made, and fall through to `unknown` if they ever reach `classifyError`.
Choosing the user-facing copy for each category is the caller's job — see
[In Error Messages](#in-error-messages).

## Implementation

### Polling Strategy

The health hook:
1. Starts polling 2 seconds after page load (avoids startup noise)
2. Polls every 30 seconds during normal operation
3. Automatically stops on unmount (no leak)
4. Retains degraded status for 5 seconds after recovery (prevents flashing)

### Transient Blips

To avoid alarming users with brief outages:
- A single failed health check doesn't show the banner immediately
- The banner appears when the API returns `degraded` or `unhealthy` status
- Once shown, the banner remains for 5 seconds even after recovery
- This filters out transient failures while remaining responsive to real incidents

### Configuration

In `src/hooks/useHealthStatus.ts`:

```typescript
const DEFAULT_POLL_INTERVAL = 30000; // 30 seconds
const DEFAULT_INITIAL_DELAY = 2000; // 2 seconds before first poll
const DEFAULT_RETAIN_TIME = 5000; // Keep banner for 5 seconds after recovery
```

Adjust these for different detection/response times:
- **Faster detection:** Lower `DEFAULT_INITIAL_DELAY` and `DEFAULT_POLL_INTERVAL`
- **Less flashing:** Raise `DEFAULT_RETAIN_TIME`

## Usage

### In Components

The hook returns `{ health, isDegraded, isLoading, error, refresh }`:

```tsx
import { useHealthStatus } from '@/hooks/useHealthStatus';

export function MyComponent() {
  const { health, isDegraded } = useHealthStatus();

  if (isDegraded) {
    return <div>Service is slow right now...</div>;
  }
  // `health` is null until the first check completes.
  return null;
}
```

### In Error Messages

`classifyError` returns an `ErrorCategory` string; map it to your own copy:

```typescript
import { classifyError, type ErrorCategory } from '@/lib/api';

const MESSAGES: Record<ErrorCategory, string> = {
  wallet: 'Please check your wallet connection and try again.',
  network: 'Network issue detected. Please check your connection.',
  service: 'Service is experiencing issues. Please try again soon.',
  unknown: 'Something went wrong. Please try again.',
};

try {
  await submitTransaction();
} catch (error) {
  const category = classifyError(error); // 'wallet' | 'network' | 'service' | 'unknown'
  showError(MESSAGES[category]);
}
```

## Testing

### Manual Testing

There are no in-browser debug hooks (no `window.__MOCK_HEALTH__`,
`__HEALTH_STATUS__` or `__HEALTH_REFETCH__`). To simulate degradation, point
`NEXT_PUBLIC_API_URL` at a stub that serves `GET /health`:

1. **Run a stub health endpoint** (this one uses Node; any server works):
   ```bash
   node -e '
   require("http").createServer((req, res) => {
     res.writeHead(200, {
       "Content-Type": "application/json",
       "Access-Control-Allow-Origin": "*",
       "Access-Control-Allow-Headers": "Content-Type",
     });
     res.end(JSON.stringify({
       status: "degraded",
       timestamp: new Date().toISOString(),
       dependencies: { horizon: "degraded", soroban_rpc: "up", api: "up" },
       circuits: {},
     }));
   }).listen(4000);
   '
   ```
   Use `status: "unhealthy"` for the red banner, or stop the stub entirely —
   an unreachable endpoint is reported as `unhealthy` after one retry.

2. **Start the app against it:**
   ```bash
   NEXT_PUBLIC_API_URL=http://localhost:4000 npm run dev
   ```
   `NEXT_PUBLIC_*` values are inlined at build time, so restart the dev server
   after changing it.

3. **Test banner dismissal:**
   - Wait ~2 seconds for the first poll and see the yellow banner
   - Click X to dismiss — it stays hidden until the severity or message changes
   - Switch the stub back to `status: "ok"`; after the next poll (30 s) and
     the 5-second retain window, `isDegraded` clears

### Automated Tests

- `src/__tests__/useHealthStatus.test.ts` — degraded/unhealthy detection,
  retaining status after recovery, fetch errors, poll interval and initial
  delay, timer cleanup on unmount, manual refresh
- `src/__tests__/useHealthStatus.polling.test.ts` — polling cadence across
  state transitions and tab visibility changes
- `src/__tests__/health-status-retry.test.ts` — the single retry in
  `getHealthStatus` and its `unhealthy` fallback

Run tests:

```bash
npm run test -- useHealthStatus health-status-retry
```

## Monitoring

To observe health status in production:

1. **Network tab:** look for `GET <NEXT_PUBLIC_API_URL>/health` requests every
   30 seconds while the tab is visible (polling pauses while it is hidden and
   re-checks immediately when it becomes visible again).

2. **React DevTools:** inspect the `StatusBanner` component's
   `useHealthStatus` hook state (`health`, `isDegraded`, `error`).

3. **Console:** status changes are not logged. The only console output is a
   `console.error` from `getHealthStatus` when a health request fails
   (`Failed to fetch health status, retrying: …` / `… after retry: …`).

## Future Improvements

- [ ] Per-feature status (wallet connectivity, transaction submission, etc.)
- [ ] Countdown timers ("maintenance window ends in...")
- [ ] Status page link ("Learn more" → status.example.com)
- [ ] Different banners for scheduled maintenance vs. incidents
- [ ] Persistent storage of recent incidents (for post-mortem)

