import { describe, it, expect } from "vitest";
import { highlightSegments } from "../textHighlight";

describe("highlightSegments", () => {
  it("returns a single unmatched segment for an empty query", () => {
    expect(highlightSegments("hello world", "")).toEqual([{ text: "hello world", matched: false }]);
    expect(highlightSegments("hello world", "   ")).toEqual([{ text: "hello world", matched: false }]);
  });

  it("returns a single unmatched segment when there is no match", () => {
    expect(highlightSegments("hello world", "zzz")).toEqual([{ text: "hello world", matched: false }]);
  });

  it("splits around a single match, case-insensitively", () => {
    expect(highlightSegments("hello world", "WORLD")).toEqual([
      { text: "hello ", matched: false },
      { text: "world", matched: true },
    ]);
  });

  it("matches at the very start and end of the text", () => {
    expect(highlightSegments("world hello world", "world")).toEqual([
      { text: "world", matched: true },
      { text: " hello ", matched: false },
      { text: "world", matched: true },
    ]);
  });

  it("handles overlapping-looking repeated matches without infinite looping", () => {
    expect(highlightSegments("aaaa", "aa")).toEqual([
      { text: "aa", matched: true },
      { text: "aa", matched: true },
    ]);
  });

  it("preserves original casing in matched/unmatched segments", () => {
    expect(highlightSegments("Hash ABC123", "abc123")).toEqual([
      { text: "Hash ", matched: false },
      { text: "ABC123", matched: true },
    ]);
  });
});
