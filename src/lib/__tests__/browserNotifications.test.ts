import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { buildTerminalTransactionNotification, requestBrowserNotificationPermission, showTerminalTransactionNotification } from "../browserNotifications";

describe("browserNotifications (#1185)", () => {
  it("builds notification content with only status and a shortened hash", () => {
    const { title, body } = buildTerminalTransactionNotification("passed", "abcdefghijklmnopqrstuvwxyz");
    expect(title).toBe("Transaction completed");
    expect(body).toBe("abcdef...wxyz");
    expect(body).not.toContain("ghijklmnopqrstuv");
  });

  it("labels a failed transaction distinctly", () => {
    expect(buildTerminalTransactionNotification("failed", "hash1234567890").title).toBe("Transaction failed");
  });

  describe("requestBrowserNotificationPermission", () => {
    let originalNotification: typeof Notification | undefined;
    beforeEach(() => { originalNotification = (globalThis as any).Notification; });
    afterEach(() => { (globalThis as any).Notification = originalNotification; });

    it("returns 'denied' when the Notification API is unavailable", async () => {
      // @ts-expect-error -- simulating an environment without Notification
      delete globalThis.Notification;
      expect(await requestBrowserNotificationPermission()).toBe("denied");
    });

    it("requests permission only when not already decided", async () => {
      const requestPermission = vi.fn(async () => "granted" as NotificationPermission);
      (globalThis as any).Notification = { permission: "default", requestPermission };
      expect(await requestBrowserNotificationPermission()).toBe("granted");
      expect(requestPermission).toHaveBeenCalledTimes(1);
    });

    it("does not re-request when permission is already granted or denied", async () => {
      const requestPermission = vi.fn();
      (globalThis as any).Notification = { permission: "granted", requestPermission };
      expect(await requestBrowserNotificationPermission()).toBe("granted");
      expect(requestPermission).not.toHaveBeenCalled();
    });
  });

  describe("showTerminalTransactionNotification", () => {
    let originalNotification: typeof Notification | undefined;
    beforeEach(() => { originalNotification = (globalThis as any).Notification; });
    afterEach(() => { (globalThis as any).Notification = originalNotification; });

    it("does nothing when permission is not granted", () => {
      (globalThis as any).Notification = function () {};
      (globalThis as any).Notification.permission = "default";
      const shown = showTerminalTransactionNotification("passed", "hash123", { isTabHidden: true, transactionNotificationsEnabled: true });
      expect(shown).toBe(false);
    });

    it("does nothing when the tab is visible (not hidden)", () => {
      const ctor = vi.fn();
      (globalThis as any).Notification = ctor;
      (globalThis as any).Notification.permission = "granted";
      const shown = showTerminalTransactionNotification("passed", "hash123", { isTabHidden: false, transactionNotificationsEnabled: true });
      expect(shown).toBe(false);
      expect(ctor).not.toHaveBeenCalled();
    });

    it("does nothing when the transaction preference kind is disabled", () => {
      const ctor = vi.fn();
      (globalThis as any).Notification = ctor;
      (globalThis as any).Notification.permission = "granted";
      const shown = showTerminalTransactionNotification("passed", "hash123", { isTabHidden: true, transactionNotificationsEnabled: false });
      expect(shown).toBe(false);
      expect(ctor).not.toHaveBeenCalled();
    });

    it("shows a notification when permission is granted, tab is hidden, and preference is enabled", () => {
      const ctor = vi.fn();
      (globalThis as any).Notification = ctor;
      (globalThis as any).Notification.permission = "granted";
      const shown = showTerminalTransactionNotification("passed", "hash1234567890", { isTabHidden: true, transactionNotificationsEnabled: true });
      expect(shown).toBe(true);
      expect(ctor).toHaveBeenCalledWith("Transaction completed", { body: "hash12...7890" });
    });
  });
});
