import { describe, it, expect, beforeEach } from "vitest";
import { switchAccount, loadLastAccount, persistLastAccount, ACCOUNT_SCOPED_CACHE_PREFIXES } from "../accountSwitcher";

class FakeStorage implements Storage {
  private store = new Map<string, string>();
  get length() { return this.store.size; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string): void { this.store.set(key, value); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

describe("accountSwitcher (#1169)", () => {
  let storage: FakeStorage;
  beforeEach(() => { storage = new FakeStorage(); });

  it("persists and reloads the last account per network, scoped independently", () => {
    persistLastAccount("mainnet", "GMAIN", storage);
    persistLastAccount("testnet", "GTEST", storage);
    expect(loadLastAccount("mainnet", storage)).toBe("GMAIN");
    expect(loadLastAccount("testnet", storage)).toBe("GTEST");
  });

  it("returns null when nothing has been persisted yet", () => {
    expect(loadLastAccount("mainnet", storage)).toBeNull();
  });

  it("switching accounts persists the new choice and reports the previous one", () => {
    persistLastAccount("mainnet", "GOLD", storage);
    const result = switchAccount("mainnet", "GNEW", storage);
    expect(result.previousAccountId).toBe("GOLD");
    expect(result.nextAccountId).toBe("GNEW");
    expect(loadLastAccount("mainnet", storage)).toBe("GNEW");
  });

  it("invalidates account-scoped cache prefixes plus the previous account id when switching to a different account", () => {
    persistLastAccount("mainnet", "GOLD", storage);
    const result = switchAccount("mainnet", "GNEW", storage);
    expect(result.invalidatedCacheKeyPrefixes).toEqual(expect.arrayContaining([...ACCOUNT_SCOPED_CACHE_PREFIXES, "GOLD"]));
  });

  it("does not add the previous account id when switching to the same account (no-op reselect)", () => {
    persistLastAccount("mainnet", "GOLD", storage);
    const result = switchAccount("mainnet", "GOLD", storage);
    expect(result.invalidatedCacheKeyPrefixes).toEqual(ACCOUNT_SCOPED_CACHE_PREFIXES);
  });

  it("switching one network's account does not affect the other network's persisted account", () => {
    persistLastAccount("mainnet", "GMAIN", storage);
    persistLastAccount("testnet", "GTEST", storage);
    switchAccount("mainnet", "GMAIN2", storage);
    expect(loadLastAccount("testnet", storage)).toBe("GTEST");
  });
});
