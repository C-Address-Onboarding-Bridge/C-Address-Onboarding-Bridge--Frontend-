import { describe, it, expect } from "vitest";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { extractAddressFromScan, resolveScannedAddress } from "../addressScan";

const G = Keypair.random().publicKey();
const C = StrKey.encodeContract(Keypair.random().rawPublicKey());

describe("addressScan (#1166)", () => {
  it("extracts a bare address", () => {
    expect(extractAddressFromScan(`  ${G}\n`)).toBe(G);
  });
  it("extracts the destination from a SEP-7 URI", () => {
    expect(extractAddressFromScan(`web+stellar:pay?destination=${C}&amount=1`)).toBe(C);
  });
  it("returns null for a SEP-7 URI without destination or empty input", () => {
    expect(extractAddressFromScan("web+stellar:pay?amount=1")).toBeNull();
    expect(extractAddressFromScan("")).toBeNull();
  });
  it("accepts valid addresses and rejects invalid ones", () => {
    expect(resolveScannedAddress(`web+stellar:pay?destination=${G}`)).toEqual({ ok: true, address: G });
    expect(resolveScannedAddress("not-an-address").ok).toBe(false);
  });
});
