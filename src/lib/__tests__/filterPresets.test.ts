import { describe, it, expect, beforeEach } from "vitest";
import {
  loadFilterPresets,
  saveFilterPreset,
  deleteFilterPreset,
  restoreFilterPreset,
  isRenderablePreset,
  isEmptyFilterSet,
  MAX_FILTER_PRESETS,
  PRESET_NAME_MAX_LENGTH,
  type TransactionFilters,
} from "../filterPresets";

const EMPTY_FILTERS: TransactionFilters = { q: "", status: "all", asset: "all", direction: "all", from: "", to: "" };
const SOME_FILTERS: TransactionFilters = { q: "abc", status: "pending", asset: "all", direction: "all", from: "", to: "" };

beforeEach(() => {
  window.localStorage.clear();
});

describe("isEmptyFilterSet", () => {
  it("is true for the all-default filter set", () => {
    expect(isEmptyFilterSet(EMPTY_FILTERS)).toBe(true);
  });

  it("is false once any field diverges from default", () => {
    expect(isEmptyFilterSet(SOME_FILTERS)).toBe(false);
    expect(isEmptyFilterSet({ ...EMPTY_FILTERS, from: "2026-01-01" })).toBe(false);
  });
});

describe("saveFilterPreset / loadFilterPresets", () => {
  it("saves and loads a preset", () => {
    const saved = saveFilterPreset("Pending CEX", SOME_FILTERS);
    expect(saved).not.toBeNull();
    const loaded = loadFilterPresets();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].name).toBe("Pending CEX");
    expect(loaded[0].filters).toEqual(SOME_FILTERS);
  });

  it("rejects an empty name", () => {
    expect(saveFilterPreset("   ", SOME_FILTERS)).toBeNull();
    expect(loadFilterPresets()).toHaveLength(0);
  });

  it("rejects a name over the max length", () => {
    expect(saveFilterPreset("x".repeat(PRESET_NAME_MAX_LENGTH + 1), SOME_FILTERS)).toBeNull();
  });

  it("rejects an empty filter set", () => {
    expect(saveFilterPreset("Nothing", EMPTY_FILTERS)).toBeNull();
  });

  it("enforces the cap", () => {
    for (let i = 0; i < MAX_FILTER_PRESETS; i++) {
      expect(saveFilterPreset(`Preset ${i}`, { ...SOME_FILTERS, q: `q${i}` })).not.toBeNull();
    }
    expect(saveFilterPreset("One too many", SOME_FILTERS)).toBeNull();
    expect(loadFilterPresets()).toHaveLength(MAX_FILTER_PRESETS);
  });

  it("drops corrupted entries on read", () => {
    window.localStorage.setItem(
      "transactionHistory:filterPresets:v1",
      JSON.stringify([{ id: "1", name: "bad", filters: { q: 1 }, createdAt: Date.now() }])
    );
    expect(loadFilterPresets()).toHaveLength(0);
  });
});

describe("deleteFilterPreset / restoreFilterPreset", () => {
  it("deletes a preset and returns it for undo", () => {
    const saved = saveFilterPreset("Keep me", SOME_FILTERS)!;
    const removed = deleteFilterPreset(saved.id);
    expect(removed?.id).toBe(saved.id);
    expect(loadFilterPresets()).toHaveLength(0);
  });

  it("returns null deleting a non-existent id", () => {
    expect(deleteFilterPreset("nope")).toBeNull();
  });

  it("restores a deleted preset via undo", () => {
    const saved = saveFilterPreset("Undo me", SOME_FILTERS)!;
    const removed = deleteFilterPreset(saved.id)!;
    expect(restoreFilterPreset(removed)).toBe(true);
    const loaded = loadFilterPresets();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(saved.id);
  });
});

describe("isRenderablePreset", () => {
  it("accepts a well-formed preset", () => {
    expect(isRenderablePreset({ id: "1", name: "ok", filters: EMPTY_FILTERS, createdAt: 1 })).toBe(true);
  });

  it("rejects malformed values", () => {
    expect(isRenderablePreset(null)).toBe(false);
    expect(isRenderablePreset({ id: "1", name: "", filters: EMPTY_FILTERS, createdAt: 1 })).toBe(false);
    expect(isRenderablePreset({ id: "1", name: "ok", filters: { q: 1 }, createdAt: 1 })).toBe(false);
    expect(isRenderablePreset({ id: "1", name: "ok", filters: EMPTY_FILTERS, createdAt: "x" })).toBe(false);
  });
});
