import { describe, it, expect, vi } from "vitest";
import { applyWaitingWorker, beginCriticalOperation, isCriticalOperationInProgress, watchForWaitingWorker } from "../swUpdate";

describe("swUpdate (#1164)", () => {
  it("reports an already-waiting worker only when a controller exists", () => {
    const waiting = { postMessage: vi.fn() };
    const reg = { waiting, installing: null, addEventListener: vi.fn() };
    const cb = vi.fn();
    watchForWaitingWorker(reg, cb, true);
    expect(cb).toHaveBeenCalledWith(waiting);
    const cb2 = vi.fn();
    watchForWaitingWorker(reg, cb2, false);
    expect(cb2).not.toHaveBeenCalled();
  });

  it("fires when a simulated installing worker reaches installed", () => {
    const waiting = { postMessage: vi.fn() };
    let stateChange: () => void = () => {};
    const installing = { state: "installing", addEventListener: (_: "statechange", f: () => void) => { stateChange = f; } };
    const reg = { waiting: null as typeof waiting | null, installing, addEventListener: (_: "updatefound", f: () => void) => f() };
    const cb = vi.fn();
    watchForWaitingWorker(reg, cb, true);
    installing.state = "installed";
    reg.waiting = waiting;
    stateChange();
    expect(cb).toHaveBeenCalledWith(waiting);
  });

  it("tracks in-progress operations and posts SKIP_WAITING", () => {
    const release = beginCriticalOperation();
    expect(isCriticalOperationInProgress()).toBe(true);
    release();
    release();
    expect(isCriticalOperationInProgress()).toBe(false);
    const w = { postMessage: vi.fn() };
    applyWaitingWorker(w);
    expect(w.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  });
});
