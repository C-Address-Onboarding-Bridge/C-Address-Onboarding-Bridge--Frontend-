import { describe, it, expect } from "vitest";
import { checkDestinationTrustline } from "../destinationTrustline";

describe("checkDestinationTrustline (#1170)", () => {
  it("skips native XLM entirely, regardless of balances", () => {
    const result = checkDestinationTrustline([], "XLM");
    expect(result.missingTrustline).toBe(false);
    expect(result.reserveImpact).toBeUndefined();
  });

  it("detects a destination without any trustline for the asset", () => {
    const result = checkDestinationTrustline([{ asset_type: "native" }], "USDC", "GISSUER");
    expect(result.missingTrustline).toBe(true);
    expect(result.reserveImpact).toMatch(/0\.5 XLM/);
  });

  it("recognizes an existing trustline for the asset+issuer", () => {
    const result = checkDestinationTrustline(
      [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GISSUER" }],
      "USDC",
      "GISSUER",
    );
    expect(result.missingTrustline).toBe(false);
  });

  it("does not match a trustline for the same code from a different issuer", () => {
    const result = checkDestinationTrustline(
      [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GOTHER" }],
      "USDC",
      "GISSUER",
    );
    expect(result.missingTrustline).toBe(true);
  });

  it("matches on code alone when no issuer is specified", () => {
    const result = checkDestinationTrustline(
      [{ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "GANY" }],
      "USDC",
    );
    expect(result.missingTrustline).toBe(false);
  });
});
