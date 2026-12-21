/**
 * Shared undo controller for destructive local actions (#1189).
 *
 * Address book, schedules and templates all delete something that only
 * exists in `localStorage` with a single click and no confirmation. Rather
 * than add a confirm dialog (friction on every delete), this defers the
 * actual destructive `commit` for a window so the user can `cancel` it from
 * an undo toast instead.
 */

export const UNDO_WINDOW_MS = 8_000;

export interface UndoController {
  /** Cancels the pending action; `commit` will never run. Idempotent. */
  cancel: () => void;
  /** Runs `commit` immediately instead of waiting out the window. Idempotent. */
  commitNow: () => void;
  /** True until the action has either committed or been cancelled. */
  isPending: () => boolean;
}

/**
 * Starts a pending destructive action. `commit` runs automatically after
 * `windowMs` unless `cancel` or `commitNow` is called first.
 */
export function startUndoableAction(
  commit: () => void,
  windowMs: number = UNDO_WINDOW_MS,
): UndoController {
  let settled = false;
  const timer = setTimeout(() => {
    if (settled) return;
    settled = true;
    commit();
  }, windowMs);

  return {
    cancel: () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
    },
    commitNow: () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      commit();
    },
    isPending: () => !settled,
  };
}
