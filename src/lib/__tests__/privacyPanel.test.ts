import { describe, it, expect, beforeEach } from "vitest";
import { getLocalDataSummary, clearLocalData, WALLET_SESSION_KEYS } from "../privacyPanel";

class FakeStorage implements Storage {
  private store = new Map<string, string>();
  get length() { return this.store.size; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string): void { this.store.set(key, value); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

describe("privacyPanel (#1190)", () => {
  let storage: FakeStorage;
  beforeEach(() => {
    storage = new FakeStorage();
    storage.setItem("ui:theme", "dark");
    storage.setItem("addressBook:recipients:mainnet", JSON.stringify([{ id: "1" }]));
    storage.setItem(WALLET_SESSION_KEYS[0], JSON.stringify({ token: "secret" }));
  });

  it("summarizes category sizes without including wallet session keys", () => {
    const summary = getLocalDataSummary(storage);
    const theme = summary.find((s) => s.id === "theme")!;
    expect(theme.entryCount).toBe(1);
    expect(theme.sizeBytes).toBeGreaterThan(0);

    const total = summary.reduce((sum, s) => sum + s.entryCount, 0);
    // ui:theme + addressBook:recipients:mainnet = 2 entries total across all categories,
    // never the wallet session key.
    expect(total).toBe(2);
  });

  it("clear-all removes every documented category but never a wallet session key", () => {
    const result = clearLocalData(undefined, storage);
    expect(result.clearedKeys).toContain("ui:theme");
    expect(result.clearedKeys).toContain("addressBook:recipients:mainnet");
    expect(result.clearedKeys).not.toContain(WALLET_SESSION_KEYS[0]);
    expect(storage.getItem(WALLET_SESSION_KEYS[0])).not.toBeNull();
  });

  it("clearing a single category leaves other categories' data untouched", () => {
    const result = clearLocalData(["theme"], storage);
    expect(result.clearedKeys).toEqual(["ui:theme"]);
    expect(storage.getItem("addressBook:recipients:mainnet")).not.toBeNull();
  });

  it("returns empty summary and no-ops clearing when storage is unavailable (SSR)", () => {
    expect(getLocalDataSummary(null)).toHaveLength(8);
    expect(clearLocalData(undefined, null)).toEqual({ clearedKeys: [], skippedWalletKeys: [] });
  });
});
