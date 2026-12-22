/**
 * Opt-in browser notifications for terminal transaction states (#1185).
 *
 * The in-app notification centre only helps a user who still has the tab
 * open. This adds Notification API support, shown only while the tab is
 * hidden, for a transaction reaching a terminal state -- gated by both an
 * explicit opt-in (permission is only ever requested from a user action,
 * never automatically) and by `notificationPreferences`'s "transaction"
 * kind, so muting that category in-app also mutes the browser popup.
 */
import { isNotificationKindEnabled, loadNotificationPreferences } from "./notificationPreferences";

export type TerminalTransactionStatus = "passed" | "failed" | "cancelled";

function shortenHash(hash: string): string {
  return hash.length > 10 ? `${hash.slice(0, 6)}...${hash.slice(-4)}` : hash;
}

/**
 * Builds the notification's title/body. Deliberately includes nothing
 * beyond the status and a shortened hash (#1185's "no notification content
 * beyond status and short hash" criterion) -- never the amount, the
 * destination address, or any other transaction detail, since a desktop
 * notification can be visible to anyone glancing at the user's screen.
 */
export function buildTerminalTransactionNotification(status: TerminalTransactionStatus, hash: string): { title: string; body: string } {
  const label = status === "passed" ? "Transaction completed" : status === "failed" ? "Transaction failed" : "Transaction cancelled";
  return { title: label, body: shortenHash(hash) };
}

/**
 * Requests the Notification permission. Must only ever be called from a
 * direct user action (e.g. a settings toggle's own click handler) -- this
 * function doesn't enforce that itself (there is no way to detect "was
 * this called from a user gesture" after the fact), it is the caller's
 * responsibility, same as any other permission-request API.
 */
export async function requestBrowserNotificationPermission(): Promise<NotificationPermission> {
  if (typeof Notification === "undefined" || typeof Notification.requestPermission !== "function") {
    return "denied";
  }
  if (Notification.permission === "granted" || Notification.permission === "denied") {
    return Notification.permission;
  }
  return Notification.requestPermission();
}

export interface ShowTerminalNotificationOptions {
  /** Overridable for tests; defaults to `document.hidden`. */
  isTabHidden?: boolean;
  /** Overridable for tests; defaults to reading `notificationPreferences` from localStorage. */
  transactionNotificationsEnabled?: boolean;
}

/**
 * Shows a browser notification for a terminal transaction state, but only
 * when all three gates pass: permission already granted (never requested
 * here -- that only ever happens from `requestBrowserNotificationPermission`
 * on a user action), the tab is hidden, and the "transaction" preference
 * kind is enabled. Returns whether it actually showed one, so a caller/test
 * can assert on the outcome without needing a real `Notification` mock in
 * every case.
 */
export function showTerminalTransactionNotification(
  status: TerminalTransactionStatus,
  hash: string,
  options: ShowTerminalNotificationOptions = {},
): boolean {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return false;

  const isTabHidden = options.isTabHidden ?? (typeof document !== "undefined" && document.hidden);
  if (!isTabHidden) return false;

  const enabled = options.transactionNotificationsEnabled ?? isNotificationKindEnabled(loadNotificationPreferences(), "transaction");
  if (!enabled) return false;

  const { title, body } = buildTerminalTransactionNotification(status, hash);
  try {
    new Notification(title, { body });
  } catch {
    // Ignore Notification constructor errors in restricted environments,
    // matching the existing notification-toggle pattern in dashboard.tsx.
    return false;
  }
  return true;
}
