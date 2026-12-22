import { describe, it, expect } from "vitest";
import { formatFeeFiatEstimate } from "../fiatEstimate";

describe("formatFeeFiatEstimate (#1176)", () => {
  it("formats a fee with an estimate label when a rate is available", () => {
    const result = formatFeeFiatEstimate("2.5", { rate: 0.4, currency: "USD" });
    expect(result.available).toBe(true);
    if (result.available) {
      expect(result.text).toContain("estimate");
      expect(result.text).toContain("$1.00");
    }
  });

  it("falls back gracefully when no rate is available", () => {
    const result = formatFeeFiatEstimate("2.5", null);
    expect(result).toEqual({ available: false, reason: "no-rate" });
  });

  it("falls back gracefully for an unparseable amount", () => {
    const result = formatFeeFiatEstimate("not-a-number", { rate: 0.4, currency: "USD" });
    expect(result).toEqual({ available: false, reason: "invalid-amount" });
  });

  it("falls back gracefully for a negative amount", () => {
    const result = formatFeeFiatEstimate("-5", { rate: 0.4, currency: "USD" });
    expect(result.available).toBe(false);
  });

  it("respects the selected currency", () => {
    const result = formatFeeFiatEstimate("10", { rate: 0.9, currency: "EUR" });
    expect(result.available).toBe(true);
    if (result.available) expect(result.text).toMatch(/€|EUR/);
  });

  it("treats a zero amount as valid (not an error)", () => {
    const result = formatFeeFiatEstimate("0", { rate: 0.4, currency: "USD" });
    expect(result.available).toBe(true);
  });
});
