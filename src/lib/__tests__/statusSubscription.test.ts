import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startStatusSubscription } from "../statusSubscription";

describe("statusSubscription (#1177)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("uses the live subscription and never falls back to polling when it succeeds", async () => {
    const poll = vi.fn();
    const subscribe = vi.fn(async () => () => {});
    const handle = startStatusSubscription({ subscribe, poll, baseDelayMs: 100 });
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(10000);
    expect(handle.isPollingFallback()).toBe(false);
    expect(poll).not.toHaveBeenCalled();
    handle.stop();
  });

  it("falls back to polling automatically when the subscription fails", async () => {
    const poll = vi.fn(async () => {});
    const subscribe = vi.fn(async () => { throw new Error("no socket"); });
    const handle = startStatusSubscription({ subscribe, poll, baseDelayMs: 100 });

    await vi.advanceTimersByTimeAsync(0);
    expect(handle.isPollingFallback()).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(poll).toHaveBeenCalledTimes(1);
    handle.stop();
  });

  it("backs off exponentially between poll attempts, capped at maxDelayMs", async () => {
    const poll = vi.fn(async () => {});
    const subscribe = vi.fn(async () => { throw new Error("no socket"); });
    const handle = startStatusSubscription({ subscribe, poll, baseDelayMs: 100, maxDelayMs: 500 });

    await vi.advanceTimersByTimeAsync(0);
    expect(handle.isPollingFallback()).toBe(true);
    await vi.advanceTimersByTimeAsync(100); // 1st poll at 100ms
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(199); // 2nd poll scheduled at 200ms, not yet
    expect(poll).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1); // now at 200ms
    expect(poll).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(400); // 3rd poll at 400ms
    expect(poll).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(500); // would be 800ms uncapped, capped at 500ms
    expect(poll).toHaveBeenCalledTimes(4);
    handle.stop();
  });

  it("never has more than one poll in flight at a time", async () => {
    let resolvePoll: () => void = () => {};
    const poll = vi.fn(() => new Promise<void>((resolve) => { resolvePoll = resolve; }));
    const subscribe = vi.fn(async () => { throw new Error("no socket"); });
    const handle = startStatusSubscription({ subscribe, poll, baseDelayMs: 10 });

    await vi.advanceTimersByTimeAsync(0);
    expect(handle.isPollingFallback()).toBe(true);
    await vi.advanceTimersByTimeAsync(10);
    expect(poll).toHaveBeenCalledTimes(1);
    expect(handle.isInFlight()).toBe(true);

    await vi.advanceTimersByTimeAsync(1000);
    expect(poll).toHaveBeenCalledTimes(1); // still only 1 -- no overlap while in flight

    resolvePoll();
    await vi.advanceTimersByTimeAsync(20);
    expect(poll).toHaveBeenCalledTimes(2);
    handle.stop();
  });

  it("stop() prevents any further polls", async () => {
    const poll = vi.fn(async () => {});
    const subscribe = vi.fn(async () => { throw new Error("no socket"); });
    const handle = startStatusSubscription({ subscribe, poll, baseDelayMs: 50 });
    await vi.advanceTimersByTimeAsync(0);
    expect(handle.isPollingFallback()).toBe(true);
    handle.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(poll).not.toHaveBeenCalled();
  });
});
