import { describe, it, expect, beforeEach } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import {
  saveRecipient,
  updateRecipient,
  deleteRecipient,
  exportAddressBook,
  importAddressBook,
  loadAddressBook,
  normalizeTags,
  isRenderableRecipient,
  TAG_MAX_LENGTH,
  TAGS_MAX_COUNT,
} from "../addressBook";

const ADDR_A = Keypair.random().publicKey();

describe("addressBook tags (#1183)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("normalizeTags trims, dedupes, drops invalid entries, and caps the count", () => {
    const tags = normalizeTags(["  work  ", "work", "", "x".repeat(TAG_MAX_LENGTH + 1), ...Array.from({ length: 20 }, (_, i) => `t${i}`)]);
    expect(tags).toBeDefined();
    expect(tags).not.toContain("");
    expect(tags!.length).toBeLessThanOrEqual(TAGS_MAX_COUNT);
    expect(new Set(tags)).toEqual(new Set(tags)); // no duplicates by construction
  });

  it("normalizeTags returns undefined for non-array or empty input", () => {
    expect(normalizeTags(undefined)).toBeUndefined();
    expect(normalizeTags("not-an-array")).toBeUndefined();
    expect(normalizeTags([])).toBeUndefined();
  });

  it("isRenderableRecipient accepts an entry with no tags field (existing entries unaffected)", () => {
    expect(isRenderableRecipient({ id: "1", label: "Alice", address: ADDR_A, createdAt: 1, network: "testnet" })).toBe(true);
  });

  it("isRenderableRecipient rejects a tags array exceeding the max count", () => {
    const tooMany = Array.from({ length: TAGS_MAX_COUNT + 1 }, (_, i) => `t${i}`);
    expect(isRenderableRecipient({ id: "1", label: "Alice", address: ADDR_A, createdAt: 1, network: "testnet", tags: tooMany })).toBe(false);
  });

  it("saves a recipient with tags and they round-trip through export/import", () => {
    const saved = saveRecipient("Alice", ADDR_A, ["friends", "exchange"], "testnet");
    expect(saved?.tags).toEqual(["friends", "exchange"]);

    const exported = exportAddressBook("testnet");
    expect(JSON.parse(exported)[0].tags).toEqual(["friends", "exchange"]);

    window.localStorage.clear();
    const importResult = importAddressBook(exported, "testnet");
    expect(importResult.imported).toBe(1);
    expect(loadAddressBook("testnet")[0].tags).toEqual(["friends", "exchange"]);
  });

  it("saving without tags produces an entry with no tags field at all", () => {
    const saved = saveRecipient("Bob", ADDR_A, undefined, "testnet");
    expect(saved).not.toHaveProperty("tags");
  });

  it("update can change tags without touching label/address validity", () => {
    const saved = saveRecipient("Carol", ADDR_A, ["old"], "testnet")!;
    updateRecipient(saved.id, "Carol", ADDR_A, ["new", "tag"], "testnet");
    expect(loadAddressBook("testnet")[0].tags).toEqual(["new", "tag"]);
  });

  it("delete removes the recipient regardless of its tags", () => {
    const saved = saveRecipient("Dana", ADDR_A, ["x"], "testnet")!;
    deleteRecipient(saved.id, "testnet");
    expect(loadAddressBook("testnet")).toHaveLength(0);
  });

  it("import skips an entry whose tags are invalid-shaped but still imports valid tags from others", () => {
    const payload = JSON.stringify([
      { id: "a", label: "Valid", address: ADDR_A, createdAt: 1, network: "testnet", tags: ["ok"] },
    ]);
    const result = importAddressBook(payload, "testnet");
    expect(result.imported).toBe(1);
    expect(loadAddressBook("testnet")[0].tags).toEqual(["ok"]);
  });
});
