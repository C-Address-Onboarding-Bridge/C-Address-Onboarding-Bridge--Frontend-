import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  validateCustomNetworkSettings,
  saveCustomNetworkSettings,
  loadCustomNetworkSettings,
  resetCustomNetworkSettings,
  checkHorizonConnectivity,
  NetworkSettingsError,
} from "../networkSettings";

class FakeStorage implements Storage {
  private store = new Map<string, string>();
  get length() { return this.store.size; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string): void { this.store.set(key, value); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

describe("networkSettings (#1172)", () => {
  let storage: FakeStorage;
  beforeEach(() => { storage = new FakeStorage(); });

  it("rejects a non-https Horizon URL", () => {
    expect(() => validateCustomNetworkSettings("testnet", { horizonUrl: "http://example.com", rpcUrl: "https://rpc.example.com" })).toThrow(NetworkSettingsError);
  });

  it("rejects a malformed RPC URL", () => {
    expect(() => validateCustomNetworkSettings("testnet", { horizonUrl: "https://h.example.com", rpcUrl: "not a url" })).toThrow(NetworkSettingsError);
  });

  it("requires explicit confirmation for mainnet", () => {
    expect(() => validateCustomNetworkSettings("mainnet", { horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com" })).toThrow(/confirmation/);
    expect(() =>
      validateCustomNetworkSettings("mainnet", { horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com", mainnetConfirmed: true }),
    ).not.toThrow();
  });

  it("does not require confirmation for testnet", () => {
    expect(() => validateCustomNetworkSettings("testnet", { horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com" })).not.toThrow();
  });

  it("saves and loads settings per network", () => {
    saveCustomNetworkSettings("testnet", { horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com" }, storage);
    expect(loadCustomNetworkSettings("testnet", storage)).toEqual({ horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com" });
    expect(loadCustomNetworkSettings("mainnet", storage)).toBeNull();
  });

  it("never persists invalid settings", () => {
    expect(() => saveCustomNetworkSettings("testnet", { horizonUrl: "http://insecure.example.com", rpcUrl: "https://rpc.example.com" }, storage)).toThrow();
    expect(loadCustomNetworkSettings("testnet", storage)).toBeNull();
  });

  it("reset clears a saved override, reverting to defaults", () => {
    saveCustomNetworkSettings("testnet", { horizonUrl: "https://h.example.com", rpcUrl: "https://rpc.example.com" }, storage);
    resetCustomNetworkSettings("testnet", storage);
    expect(loadCustomNetworkSettings("testnet", storage)).toBeNull();
  });

  it("connectivity check returns true for a reachable, ok endpoint", async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true } as Response));
    expect(await checkHorizonConnectivity("https://h.example.com", { fetchImpl })).toBe(true);
  });

  it("connectivity check returns false on network failure rather than throwing", async () => {
    const fetchImpl = vi.fn(async () => { throw new Error("network down"); });
    expect(await checkHorizonConnectivity("https://h.example.com", { fetchImpl })).toBe(false);
  });
});
