import { describe, it, expect, vi } from "vitest";
import {
  filterCommandItems,
  isTypingTarget,
  isCommandPaletteShortcut,
  isCommandPaletteCloseKey,
  type CommandItem,
} from "../commandPalette";

function makeItems(): CommandItem[] {
  return [
    { id: "dashboard", label: "Go to Dashboard", group: "Navigate", onSelect: vi.fn() },
    { id: "bridge", label: "Go to Bridge", keywords: "fund c-address", group: "Navigate", onSelect: vi.fn() },
    { id: "schedules", label: "Go to Schedules", group: "Navigate", onSelect: vi.fn() },
    { id: "theme", label: "Toggle theme", keywords: "dark light", group: "Actions", onSelect: vi.fn() },
  ];
}

describe("filterCommandItems", () => {
  it("returns all items in order for an empty query", () => {
    const items = makeItems();
    expect(filterCommandItems(items, "")).toEqual(items);
    expect(filterCommandItems(items, "   ")).toEqual(items);
  });

  it("matches by label, case-insensitively", () => {
    const items = makeItems();
    const result = filterCommandItems(items, "bridge");
    expect(result.map((i) => i.id)).toEqual(["bridge"]);
  });

  it("matches by keywords when label doesn't match", () => {
    const items = makeItems();
    const result = filterCommandItems(items, "dark");
    expect(result.map((i) => i.id)).toEqual(["theme"]);
  });

  it("ranks exact match above prefix above substring", () => {
    const items: CommandItem[] = [
      { id: "a", label: "zz bridge zz", group: "g", onSelect: vi.fn() },
      { id: "b", label: "bridge zz", group: "g", onSelect: vi.fn() },
      { id: "c", label: "bridge", group: "g", onSelect: vi.fn() },
    ];
    const result = filterCommandItems(items, "bridge");
    expect(result.map((i) => i.id)).toEqual(["c", "b", "a"]);
  });

  it("excludes items that match neither label nor keywords", () => {
    const items = makeItems();
    expect(filterCommandItems(items, "zzzznomatch")).toEqual([]);
  });
});

describe("isTypingTarget", () => {
  it("is true for input/textarea/select and contentEditable", () => {
    expect(isTypingTarget({ tagName: "INPUT" })).toBe(true);
    expect(isTypingTarget({ tagName: "textarea" })).toBe(true);
    expect(isTypingTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTypingTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
  });

  it("is false for plain elements, null, or undefined", () => {
    expect(isTypingTarget({ tagName: "DIV" })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
    expect(isTypingTarget(undefined)).toBe(false);
  });
});

describe("isCommandPaletteShortcut", () => {
  it("fires on Cmd+K outside a typing context", () => {
    expect(isCommandPaletteShortcut({ key: "k", metaKey: true, target: { tagName: "DIV" } })).toBe(true);
  });

  it("fires on Ctrl+K outside a typing context", () => {
    expect(isCommandPaletteShortcut({ key: "K", ctrlKey: true, target: { tagName: "BODY" } })).toBe(true);
  });

  it("does not fire without a modifier", () => {
    expect(isCommandPaletteShortcut({ key: "k", target: { tagName: "DIV" } })).toBe(false);
  });

  it("does not fire while typing in an input", () => {
    expect(isCommandPaletteShortcut({ key: "k", metaKey: true, target: { tagName: "INPUT" } })).toBe(false);
  });

  it("does not fire with Alt or Shift held", () => {
    expect(isCommandPaletteShortcut({ key: "k", metaKey: true, altKey: true, target: { tagName: "DIV" } })).toBe(false);
    expect(isCommandPaletteShortcut({ key: "k", ctrlKey: true, shiftKey: true, target: { tagName: "DIV" } })).toBe(false);
  });

  it("does not fire for other keys", () => {
    expect(isCommandPaletteShortcut({ key: "j", metaKey: true, target: { tagName: "DIV" } })).toBe(false);
  });
});

describe("isCommandPaletteCloseKey", () => {
  it("is true only for Escape", () => {
    expect(isCommandPaletteCloseKey({ key: "Escape" })).toBe(true);
    expect(isCommandPaletteCloseKey({ key: "k" })).toBe(false);
  });
});
