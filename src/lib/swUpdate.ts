/**
 * Service-worker update helpers (#1164): detect a waiting worker and apply it
 * without ever reloading mid-transaction.
 */

let inFlight = 0;

/** Call before a signing/submission flow; returns a release function. */
export function beginCriticalOperation(): () => void {
  inFlight += 1;
  let released = false;
  return () => {
    if (!released) {
      released = true;
      inFlight = Math.max(0, inFlight - 1);
    }
  };
}

export function isCriticalOperationInProgress(): boolean {
  return inFlight > 0;
}

interface RegistrationLike {
  waiting: { postMessage(m: unknown): void } | null;
  installing: { state: string; addEventListener(t: "statechange", cb: () => void): void } | null;
  addEventListener(t: "updatefound", cb: () => void): void;
}

/**
 * Calls `onWaiting` with the waiting worker now (if any) and whenever a new
 * one finishes installing while an existing worker controls the page.
 */
export function watchForWaitingWorker(
  reg: RegistrationLike,
  onWaiting: (worker: { postMessage(m: unknown): void }) => void,
  hasController: boolean,
): void {
  if (reg.waiting && hasController) onWaiting(reg.waiting);
  reg.addEventListener("updatefound", () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener("statechange", () => {
      if (installing.state === "installed" && hasController && reg.waiting) onWaiting(reg.waiting);
    });
  });
}

/** Asks the waiting worker to activate; the caller reloads on `controllerchange`. */
export function applyWaitingWorker(worker: { postMessage(m: unknown): void }): void {
  worker.postMessage({ type: "SKIP_WAITING" });
}
