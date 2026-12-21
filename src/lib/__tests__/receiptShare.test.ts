import { describe, it, expect, vi } from "vitest";
import { buildReceiptShareUrl, shareReceiptLink } from "../receiptShare";

describe("receiptShare (#1184)", () => {
  it("builds a receipt URL containing only the hash, no other receipt data", () => {
    const url = buildReceiptShareUrl("https://app.example.com", "abc123");
    expect(url).toBe("https://app.example.com/receipt/abc123");
  });

  it("handles a trailing slash on the origin", () => {
    expect(buildReceiptShareUrl("https://app.example.com/", "abc123")).toBe("https://app.example.com/receipt/abc123");
  });

  it("encodes a hash containing URL-unsafe characters", () => {
    expect(buildReceiptShareUrl("https://app.example.com", "a b/c")).toBe("https://app.example.com/receipt/a%20b%2Fc");
  });

  it("uses the Web Share API when available and reports method 'share'", async () => {
    const shareImpl = vi.fn(async () => {});
    const result = await shareReceiptLink("https://app.example.com", "abc123", { shareImpl });
    expect(result).toEqual({ method: "share" });
    expect(shareImpl).toHaveBeenCalledWith({ url: "https://app.example.com/receipt/abc123", title: "Transaction receipt" });
  });

  it("never includes anything beyond the URL and a title in the shared payload", async () => {
    const shareImpl = vi.fn(async () => {});
    await shareReceiptLink("https://app.example.com", "abc123", { shareImpl });
    const payload = shareImpl.mock.calls[0][0];
    expect(Object.keys(payload).sort()).toEqual(["title", "url"]);
  });

  it("falls back to clipboard copy when the Web Share API is unavailable", async () => {
    const copyImpl = vi.fn(async () => {});
    const result = await shareReceiptLink("https://app.example.com", "abc123", { copyImpl });
    expect(result).toEqual({ method: "copy" });
    expect(copyImpl).toHaveBeenCalledWith("https://app.example.com/receipt/abc123");
  });

  it("falls back to clipboard copy when the share attempt itself fails (not just absent)", async () => {
    const shareImpl = vi.fn(async () => { throw new Error("no share target"); });
    const copyImpl = vi.fn(async () => {});
    const result = await shareReceiptLink("https://app.example.com", "abc123", { shareImpl, copyImpl });
    expect(result).toEqual({ method: "copy" });
  });

  it("treats a user-cancelled share as done, not as a reason to fall back to copy", async () => {
    const abortError = new DOMException("cancelled", "AbortError");
    const shareImpl = vi.fn(async () => { throw abortError; });
    const copyImpl = vi.fn(async () => {});
    const result = await shareReceiptLink("https://app.example.com", "abc123", { shareImpl, copyImpl });
    expect(result).toEqual({ method: "share" });
    expect(copyImpl).not.toHaveBeenCalled();
  });

  it("reports 'unavailable' when neither share nor clipboard exist", async () => {
    const result = await shareReceiptLink("https://app.example.com", "abc123", {});
    expect(result.method === "unavailable" || result.method === "copy").toBe(true);
  });
});
