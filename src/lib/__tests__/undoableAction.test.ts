import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { startUndoableAction, UNDO_WINDOW_MS } from "../undoableAction";

describe("startUndoableAction (#1189)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("commits automatically after the undo window elapses", () => {
    const commit = vi.fn();
    const ctrl = startUndoableAction(commit);
    expect(ctrl.isPending()).toBe(true);
    vi.advanceTimersByTime(UNDO_WINDOW_MS - 1);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(ctrl.isPending()).toBe(false);
  });

  it("cancel prevents commit from ever running", () => {
    const commit = vi.fn();
    const ctrl = startUndoableAction(commit);
    ctrl.cancel();
    vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    expect(commit).not.toHaveBeenCalled();
    expect(ctrl.isPending()).toBe(false);
  });

  it("commitNow runs the action immediately and only once", () => {
    const commit = vi.fn();
    const ctrl = startUndoableAction(commit);
    ctrl.commitNow();
    expect(commit).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(UNDO_WINDOW_MS + 1000);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("cancel after commitNow is a no-op (doesn't throw, doesn't double-run)", () => {
    const commit = vi.fn();
    const ctrl = startUndoableAction(commit);
    ctrl.commitNow();
    expect(() => ctrl.cancel()).not.toThrow();
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it("respects a custom window", () => {
    const commit = vi.fn();
    startUndoableAction(commit, 2000);
    vi.advanceTimersByTime(1999);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledTimes(1);
  });
});
