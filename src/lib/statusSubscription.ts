/**
 * Faster status updates via event subscription, with a backoff polling
 * fallback (#1177).
 *
 * Status today uses a polling loop that can pile up requests (#1114) --
 * this adds a single-in-flight scheduler: a live subscription (Soroban
 * event stream / backend WebSocket) is tried first, and polling with
 * exponential backoff kicks in automatically only once the subscription
 * fails or isn't available, never running both at once.
 */

export interface StatusSubscriptionOptions {
  /** Attempts to open a live subscription; resolves with an unsubscribe function, or rejects/never resolves if unavailable. */
  subscribe: (onUpdate: () => void) => Promise<() => void>;
  /** One poll attempt. */
  poll: () => Promise<void>;
  /** Base backoff delay in ms before the first retry poll. */
  baseDelayMs?: number;
  /** Cap on the backoff delay. */
  maxDelayMs?: number;
  setTimeoutImpl?: typeof setTimeout;
  clearTimeoutImpl?: typeof clearTimeout;
}

export interface StatusSubscriptionHandle {
  /** True while a subscribe attempt or a poll is in flight -- used to guarantee only one of either runs at a time. */
  isInFlight(): boolean;
  /** True once polling fallback has taken over because the subscription failed/isn't available. */
  isPollingFallback(): boolean;
  stop(): void;
}

/**
 * Starts the subscription-first, polling-fallback status loop. Only one
 * poll (or one subscribe attempt) is ever in flight: a poll is never
 * scheduled while the previous one -- or the initial subscribe attempt --
 * is still outstanding.
 */
export function startStatusSubscription(options: StatusSubscriptionOptions): StatusSubscriptionHandle {
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const maxDelayMs = options.maxDelayMs ?? 30000;
  const scheduleTimeout = options.setTimeoutImpl ?? setTimeout;
  const cancelTimeout = options.clearTimeoutImpl ?? clearTimeout;

  let stopped = false;
  let inFlight = false;
  let pollingFallback = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;

  function scheduleNextPoll() {
    if (stopped) return;
    const delay = Math.min(baseDelayMs * 2 ** attempt, maxDelayMs);
    attempt += 1;
    timer = scheduleTimeout(runPoll, delay);
  }

  async function runPoll() {
    if (stopped || inFlight) return;
    inFlight = true;
    try {
      await options.poll();
    } finally {
      inFlight = false;
      if (!stopped) scheduleNextPoll();
    }
  }

  async function startSubscribe() {
    inFlight = true;
    try {
      unsubscribe = await options.subscribe(() => {
        // A live update resets backoff, since the connection is healthy.
        attempt = 0;
      });
    } catch {
      pollingFallback = true;
    } finally {
      inFlight = false;
      if (!stopped && pollingFallback) scheduleNextPoll();
    }
  }

  startSubscribe();

  return {
    isInFlight: () => inFlight,
    isPollingFallback: () => pollingFallback,
    stop: () => {
      stopped = true;
      if (timer) cancelTimeout(timer);
      unsubscribe?.();
    },
  };
}
