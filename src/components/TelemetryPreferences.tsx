"use client";

import { useState } from "react";
import { useTelemetry } from "@/contexts/TelemetryContext";
import { TELEMETRY_INFO } from "@/lib/telemetry";
import LiveRegion from "@/components/live-region";

/**
 * Telemetry preferences section (#1227).
 *
 * Shows the current consent state, explains what is collected, and lets the
 * user flip consent with a single toggle. The toggle writes through
 * `useTelemetry().setConsent`, which persists the decision and — on revoke —
 * clears the buffered events, so the change takes effect immediately.
 */
export function TelemetryPreferences() {
  const { consent, setConsent } = useTelemetry();
  const [notice, setNotice] = useState("");
  const granted = consent === "granted";

  const handleToggle = () => {
    const next = granted ? "denied" : "granted";
    setConsent(next);
    setNotice(
      next === "granted"
        ? "Telemetry enabled. Thank you for helping us improve the bridge."
        : "Telemetry disabled. Buffered events were cleared.",
    );
  };

  return (
    <section aria-labelledby="telemetry-preferences" className="card p-6 mb-6">
      <h2 id="telemetry-preferences" className="text-lg font-semibold mb-1">
        Telemetry preferences
      </h2>
      <p className="text-sm text-[var(--text-muted)] mb-4">
        Current state:{" "}
        <span className="font-medium text-[var(--text)]">
          {granted ? "Enabled" : "Disabled"}
        </span>
      </p>

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <button
          type="button"
          role="switch"
          aria-checked={granted}
          aria-describedby="telemetry-preferences-hint"
          onClick={handleToggle}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary-light)] ${
            granted
              ? "bg-[var(--primary)] text-white hover:bg-[var(--primary)]/90"
              : "border border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--text-muted)]"
          }`}
        >
          {granted ? "Turn off telemetry" : "Turn on telemetry"}
        </button>
        <p id="telemetry-preferences-hint" className="text-xs text-[var(--text-muted)]">
          Changes take effect immediately. Turning telemetry off clears any
          buffered events.
        </p>
      </div>

      <div className="space-y-3 text-sm">
        <div>
          <h3 className="font-semibold mb-1">What we collect</h3>
          <ul className="list-disc pl-5 space-y-1 text-[var(--text-muted)]">
            {TELEMETRY_INFO.events.map((event) => (
              <li key={event}>{event}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="font-semibold mb-1">Why we collect it</h3>
          <ul className="list-disc pl-5 space-y-1 text-[var(--text-muted)]">
            {TELEMETRY_INFO.purposes.map((purpose) => (
              <li key={purpose}>{purpose}</li>
            ))}
          </ul>
        </div>
        <p className="text-[var(--text-muted)]">
          Data retention: {TELEMETRY_INFO.retention}. No personally identifiable
          information is collected.
        </p>
      </div>

      <LiveRegion message={notice} />
    </section>
  );
}
