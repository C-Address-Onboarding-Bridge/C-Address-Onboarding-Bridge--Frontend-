import { describe, expect, it } from "vitest";
import { computeWindow } from "../virtualWindow";

describe("computeWindow (#1161)", () => {
  it("renders a small slice of 5,000 rows at the top", () => {
    const w = computeWindow({ count: 5000, rowHeight: 80, scrollTop: 0, viewportHeight: 640 });
    expect(w.start).toBe(0);
    expect(w.end).toBeLessThan(30);
    expect(w.padTop).toBe(0);
    expect(w.padBottom).toBe((5000 - w.end) * 80);
  });
  it("keeps total height constant while scrolling", () => {
    const w = computeWindow({ count: 5000, rowHeight: 80, scrollTop: 80000, viewportHeight: 640 });
    expect(w.start).toBeGreaterThan(900);
    expect(w.padTop + (w.end - w.start) * 80 + w.padBottom).toBe(5000 * 80);
  });
  it("handles empty lists and clamps past the end", () => {
    expect(computeWindow({ count: 0, rowHeight: 80, scrollTop: 0, viewportHeight: 640 }).end).toBe(0);
    const w = computeWindow({ count: 10, rowHeight: 80, scrollTop: 99999, viewportHeight: 640 });
    expect(w.end).toBe(10);
  });
});
