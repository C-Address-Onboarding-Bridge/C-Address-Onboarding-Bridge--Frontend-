/**
 * Per-kind notification preferences (#1186).
 *
 * Every notification kind is on today with no way to mute a category. This
 * stores an opt-out preference per kind, applied to both in-app
 * (`src/lib/notifications.ts`) and browser (`src/lib/browserNotifications.ts`)
 * notifications alike -- a single source of truth so the two surfaces can
 * never disagree about whether a kind is muted.
 */

/**
 * Deliberately a separate, slightly broader kind list than
 * `NotificationKind` in `src/lib/notifications.ts` (which only has
 * transaction/claimable/schedule/failure) -- #1186 explicitly asks for a
 * "referral" preference category, which the in-app notification type
 * doesn't model yet. Keeping this list independent means adding "referral"
 * here doesn't require widening `AppNotification`'s own kind union.
 */
export type NotificationPreferenceKind = "transaction" | "schedule" | "claimable" | "referral";

export const NOTIFICATION_PREFERENCE_KINDS: NotificationPreferenceKind[] = ["transaction", "schedule", "claimable", "referral"];

export type NotificationPreferences = Record<NotificationPreferenceKind, boolean>;

/** Every kind defaults to enabled, matching current (pre-#1186) behaviour where nothing could be muted. */
export function defaultNotificationPreferences(): NotificationPreferences {
  return { transaction: true, schedule: true, claimable: true, referral: true };
}

const STORAGE_KEY = "wallet:notificationPreferences";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Loads saved preferences, filling in the default (enabled) for any kind that's missing or has an invalid stored value, rather than rejecting the whole record. */
export function loadNotificationPreferences(storage: Storage | null = getStorage()): NotificationPreferences {
  const defaults = defaultNotificationPreferences();
  const raw = storage?.getItem(STORAGE_KEY);
  if (!raw) return defaults;

  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return defaults;
    const merged = { ...defaults };
    for (const kind of NOTIFICATION_PREFERENCE_KINDS) {
      if (typeof parsed[kind] === "boolean") merged[kind] = parsed[kind];
    }
    return merged;
  } catch {
    return defaults;
  }
}

export function saveNotificationPreferences(preferences: NotificationPreferences, storage: Storage | null = getStorage()): void {
  storage?.setItem(STORAGE_KEY, JSON.stringify(preferences));
}

/** Convenience check applied identically by both the in-app and browser notification surfaces. */
export function isNotificationKindEnabled(preferences: NotificationPreferences, kind: NotificationPreferenceKind): boolean {
  return preferences[kind] !== false;
}
