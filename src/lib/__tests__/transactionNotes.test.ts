import { describe, it, expect, beforeEach } from "vitest";
import { getTransactionNote, setTransactionNote, clearTransactionNotes, escapeNoteForRender, NOTE_MAX_LENGTH } from "../transactionNotes";
import { buildTransactionsCsv } from "../transactionExport";
import type { BridgeTransactionData } from "../types";

describe("transactionNotes (#1175)", () => {
  beforeEach(() => window.localStorage.clear());

  it("returns null for a transaction with no note", () => {
    expect(getTransactionNote("tx1")).toBeNull();
  });

  it("saves and reads back a note", () => {
    expect(setTransactionNote("tx1", "paid rent")).toEqual({ ok: true });
    expect(getTransactionNote("tx1")).toBe("paid rent");
  });

  it("rejects a note over the max length", () => {
    const result = setTransactionNote("tx1", "x".repeat(NOTE_MAX_LENGTH + 1));
    expect(result.ok).toBe(false);
  });

  it("rejects a note with control characters", () => {
    const result = setTransactionNote("tx1", "line1\nline2");
    expect(result.ok).toBe(false);
  });

  it("setting an empty note clears it", () => {
    setTransactionNote("tx1", "something");
    expect(setTransactionNote("tx1", "")).toEqual({ ok: true });
    expect(getTransactionNote("tx1")).toBeNull();
  });

  it("clearTransactionNotes removes every stored note (cleared with other local data)", () => {
    setTransactionNote("tx1", "a");
    setTransactionNote("tx2", "b");
    clearTransactionNotes();
    expect(getTransactionNote("tx1")).toBeNull();
    expect(getTransactionNote("tx2")).toBeNull();
  });

  it("escapeNoteForRender escapes HTML-significant characters", () => {
    expect(escapeNoteForRender(`<script>"it's"</script>`)).toBe("&lt;script&gt;&quot;it&#39;s&quot;&lt;/script&gt;");
  });

  it("notes are included in CSV export only when passed, and escaped in CSV", () => {
    const tx: BridgeTransactionData = {
      id: "tx1",
      type: "bridge",
      status: "completed",
      amount: "10",
      asset: "USDC",
      toAddress: "GADDR",
      hash: "h1",
      timestamp: Date.now(),
    } as BridgeTransactionData;

    const withoutNotes = buildTransactionsCsv([tx]);
    expect(withoutNotes).not.toContain("notes");

    setTransactionNote("tx1", 'has a "quote", and a comma');
    const note = getTransactionNote("tx1")!;
    const withNotes = buildTransactionsCsv([tx], { tx1: note });
    expect(withNotes.split("\n")[0]).toContain("notes");
    expect(withNotes).toContain('"has a ""quote"", and a comma"');
  });
});
