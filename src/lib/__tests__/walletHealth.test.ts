import { describe, it, expect, vi } from "vitest";
import { checkWalletHealth, assertWalletHealthyBeforeSigning, type WalletHealthCheck } from "../walletHealth";

/** Mock wallet fixture, matching the lightweight inline-mock convention used by this repo's other wallet-adjacent tests. */
function mockWallet(overrides: Partial<WalletHealthCheck> = {}): WalletHealthCheck {
  return {
    getCurrentAccount: vi.fn(async () => "GACCOUNT1234567890"),
    getCurrentNetwork: vi.fn(async () => "testnet"),
    ...overrides,
  };
}

describe("walletHealth (#1174)", () => {
  it("reports ok when account and network both match", async () => {
    const wallet = mockWallet();
    const result = await checkWalletHealth("GACCOUNT1234567890", "testnet", wallet);
    expect(result).toEqual({ status: "ok" });
  });

  it("detects a stale account with a clear reconnect message", async () => {
    const wallet = mockWallet({ getCurrentAccount: vi.fn(async () => "GDIFFERENT999") });
    const result = await checkWalletHealth("GACCOUNT1234567890", "testnet", wallet);
    expect(result.status).toBe("account_changed");
    expect(result.message).toMatch(/Reconnect/);
  });

  it("detects a network change with a clear reconnect message", async () => {
    const wallet = mockWallet({ getCurrentNetwork: vi.fn(async () => "mainnet") });
    const result = await checkWalletHealth("GACCOUNT1234567890", "testnet", wallet);
    expect(result.status).toBe("network_changed");
    expect(result.message).toMatch(/Reconnect/);
  });

  it("detects a fully disconnected wallet", async () => {
    const wallet = mockWallet({ getCurrentAccount: vi.fn(async () => null) });
    const result = await checkWalletHealth("GACCOUNT1234567890", "testnet", wallet);
    expect(result.status).toBe("disconnected");
  });

  it("assertWalletHealthyBeforeSigning resolves true only when healthy, blocking a stale account from signing", async () => {
    const healthyWallet = mockWallet();
    expect(await assertWalletHealthyBeforeSigning("GACCOUNT1234567890", "testnet", healthyWallet)).toBe(true);

    const staleWallet = mockWallet({ getCurrentAccount: vi.fn(async () => "GDIFFERENT999") });
    const guard = await assertWalletHealthyBeforeSigning("GACCOUNT1234567890", "testnet", staleWallet);
    expect(guard).not.toBe(true);
    expect((guard as { status: string }).status).toBe("account_changed");
  });
});
