"use client";

import { useEffect, useState } from "react";
import {
  applyWaitingWorker,
  isCriticalOperationInProgress,
  watchForWaitingWorker,
} from "@/lib/swUpdate";

type Worker = { postMessage(m: unknown): void };

/**
 * Non-blocking "Update available" toast (#1164). Dismissible; the reload is
 * refused while a transaction is in progress. Renders nothing without a
 * waiting worker, so it is inert when the SW feature flag is off.
 */
export function SwUpdatePrompt() {
  const [worker, setWorker] = useState<Worker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [busyNotice, setBusyNotice] = useState(false);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker?.getRegistration) return;
    let cancelled = false;
    void navigator.serviceWorker.getRegistration().then((reg) => {
      if (cancelled || !reg) return;
      watchForWaitingWorker(reg, setWorker, !!navigator.serviceWorker.controller);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!worker || dismissed) return null;

  const update = () => {
    if (isCriticalOperationInProgress()) {
      setBusyNotice(true);
      return;
    }
    navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
    applyWaitingWorker(worker);
  };

  return (
    <div role="status" data-testid="sw-update-prompt" className="fixed bottom-4 right-4 z-50 card p-4 flex items-center gap-3">
      <span className="text-sm">{busyNotice ? "Finish your transaction, then update." : "Update available"}</span>
      <button type="button" onClick={update} className="text-sm text-[var(--primary)] hover:underline">
        Reload
      </button>
      <button type="button" onClick={() => setDismissed(true)} aria-label="Dismiss update prompt" className="text-sm">
        ×
      </button>
    </div>
  );
}

export default SwUpdatePrompt;
