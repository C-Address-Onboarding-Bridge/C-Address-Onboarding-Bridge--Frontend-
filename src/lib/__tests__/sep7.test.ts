import { describe, it, expect } from "vitest";
import { buildSep7PayUri, parseSep7PayUri, Sep7Error } from "../sep7";

const DEST = "A".repeat(56);

describe("sep7 (#1167)", () => {
  it("round-trips a simple payment URI", () => {
    const uri = buildSep7PayUri({ destination: DEST, amount: "10.5" });
    expect(uri.startsWith("web+stellar:pay?")).toBe(true);
    const parsed = parseSep7PayUri(uri);
    expect(parsed.destination).toBe(DEST);
    expect(parsed.amount).toBe("10.5");
  });

  it("round-trips an asset + memo payment, matching a Freighter-style URI shape", () => {
    const freighterStyle = `web+stellar:pay?destination=${DEST}&amount=42&asset_code=USDC&asset_issuer=${DEST}&memo=order-123&memo_type=MEMO_TEXT`;
    const parsed = parseSep7PayUri(freighterStyle);
    expect(parsed).toEqual({
      destination: DEST,
      amount: "42",
      assetCode: "USDC",
      assetIssuer: DEST,
      memo: "order-123",
      memoType: "MEMO_TEXT",
      message: undefined,
    });
    const rebuilt = buildSep7PayUri(parsed);
    expect(parseSep7PayUri(rebuilt)).toEqual(parsed);
  });

  it("rejects a non-SEP-7 scheme", () => {
    expect(() => parseSep7PayUri("https://example.com/pay")).toThrow(Sep7Error);
  });

  it("rejects a missing destination", () => {
    expect(() => parseSep7PayUri("web+stellar:pay?amount=5")).toThrow(Sep7Error);
  });

  it("rejects a malformed (too short) destination", () => {
    expect(() => parseSep7PayUri("web+stellar:pay?destination=GSHORT")).toThrow(Sep7Error);
  });

  it("rejects an oversized URI", () => {
    const huge = `web+stellar:pay?destination=${DEST}&msg=${"x".repeat(3000)}`;
    expect(() => parseSep7PayUri(huge)).toThrow(Sep7Error);
  });

  it("rejects asset_issuer without asset_code", () => {
    expect(() => parseSep7PayUri(`web+stellar:pay?destination=${DEST}&asset_issuer=${DEST}`)).toThrow(Sep7Error);
  });

  it("buildSep7PayUri rejects an invalid destination before producing a URI", () => {
    expect(() => buildSep7PayUri({ destination: "not-an-address" })).toThrow(Sep7Error);
  });

  it("buildSep7PayUri rejects a MEMO_TEXT longer than 28 bytes", () => {
    expect(() => buildSep7PayUri({ destination: DEST, memo: "x".repeat(29) })).toThrow(Sep7Error);
  });
});
