import { describe, it, expect, beforeEach } from "vitest";
import {
  defaultNotificationPreferences,
  loadNotificationPreferences,
  saveNotificationPreferences,
  isNotificationKindEnabled,
  NOTIFICATION_PREFERENCE_KINDS,
} from "../notificationPreferences";

class FakeStorage implements Storage {
  private store = new Map<string, string>();
  get length() { return this.store.size; }
  key(index: number): string | null { return Array.from(this.store.keys())[index] ?? null; }
  getItem(key: string): string | null { return this.store.has(key) ? this.store.get(key)! : null; }
  setItem(key: string, value: string): void { this.store.set(key, value); }
  removeItem(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

describe("notificationPreferences (#1186)", () => {
  let storage: FakeStorage;
  beforeEach(() => { storage = new FakeStorage(); });

  it("defaults match current behaviour: every kind enabled", () => {
    const defaults = defaultNotificationPreferences();
    for (const kind of NOTIFICATION_PREFERENCE_KINDS) {
      expect(defaults[kind]).toBe(true);
    }
  });

  it("loading with nothing saved returns the defaults", () => {
    expect(loadNotificationPreferences(storage)).toEqual(defaultNotificationPreferences());
  });

  it("saves and reloads a muted kind", () => {
    saveNotificationPreferences({ ...defaultNotificationPreferences(), schedule: false }, storage);
    const loaded = loadNotificationPreferences(storage);
    expect(loaded.schedule).toBe(false);
    expect(loaded.transaction).toBe(true);
  });

  it("fills in the default for a kind missing from a partially-saved record", () => {
    storage.setItem("wallet:notificationPreferences", JSON.stringify({ transaction: false }));
    const loaded = loadNotificationPreferences(storage);
    expect(loaded.transaction).toBe(false);
    expect(loaded.schedule).toBe(true);
    expect(loaded.claimable).toBe(true);
    expect(loaded.referral).toBe(true);
  });

  it("falls back to defaults entirely for corrupt stored JSON", () => {
    storage.setItem("wallet:notificationPreferences", "not json");
    expect(loadNotificationPreferences(storage)).toEqual(defaultNotificationPreferences());
  });

  it("isNotificationKindEnabled treats a muted kind as disabled and everything else as enabled", () => {
    const prefs = { ...defaultNotificationPreferences(), claimable: false };
    expect(isNotificationKindEnabled(prefs, "claimable")).toBe(false);
    expect(isNotificationKindEnabled(prefs, "transaction")).toBe(true);
  });
});
