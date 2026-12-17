"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useTelemetry } from "@/contexts/TelemetryContext";
import { TELEMETRY_INFO, type TelemetryConsent } from "@/lib/telemetry";

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * First-visit telemetry consent dialog.
 *
 * It is a real modal (`aria-modal="true"`), so it behaves like one: focus
 * moves to its heading on open, Tab/Shift+Tab are trapped inside it, Escape
 * maps to "Decline", and focus returns to where it was once it closes. The
 * guided onboarding flow waits for this prompt to be answered, so it is the
 * only modal on a first visit.
 */
export function TelemetryConsentPrompt() {
  const { consent, setConsent, isFirstVisit } = useTelemetry();
  // Close as soon as the user answers, without waiting for the provider to
  // re-render with the stored consent.
  const [answered, setAnswered] = useState(false);
  const open = isFirstVisit && consent === "pending" && !answered;

  if (!open) {
    return null;
  }

  const answer = (value: Exclude<TelemetryConsent, "pending">) => {
    setAnswered(true);
    setConsent(value);
  };

  return <ConsentDialog onAnswer={answer} />;
}

function ConsentDialog({
  onAnswer,
}: {
  onAnswer: (value: Exclude<TelemetryConsent, "pending">) => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onAnswerRef = useRef(onAnswer);
  useEffect(() => {
    onAnswerRef.current = onAnswer;
  });

  // Focus the heading on open; restore the previous focus on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    headingRef.current?.focus();
    return () => {
      if (previouslyFocused && previouslyFocused !== document.body && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, []);

  // Escape declines; Tab is trapped inside the dialog. Listening on the
  // document (capture phase) also catches keys pressed while focus is still
  // outside the dialog.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onAnswerRef.current("denied");
        return;
      }
      if (event.key !== "Tab") return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = active !== null && container.contains(active);
      if (event.shiftKey && (!inside || active === first || active === headingRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (!inside || active === last)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, []);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="telemetry-consent-title"
      className="fixed inset-0 bg-black/50 flex items-end z-50 p-4"
    >
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-white dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800 p-6 flex items-start justify-between">
          <div>
            <h2
              ref={headingRef}
              id="telemetry-consent-title"
              tabIndex={-1}
              className="outline-none text-2xl font-bold text-gray-900 dark:text-white mb-1"
            >
              Help us improve your experience
            </h2>
            <p className="text-sm text-gray-600 dark:text-gray-400">
              We&rsquo;d like to collect data to make the bridge better for you
            </p>
          </div>
          <button
            onClick={() => onAnswer("denied")}
            aria-label="Decline telemetry"
            className="text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* What We Collect */}
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white mb-3">What we collect</h3>
            <ul className="space-y-2">
              {TELEMETRY_INFO.events.map((event) => (
                <li key={event} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <span className="text-blue-600 dark:text-blue-400 mt-1">•</span>
                  <span>{event}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Why We Collect */}
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white mb-3">Why we collect it</h3>
            <ul className="space-y-2">
              {TELEMETRY_INFO.purposes.map((purpose) => (
                <li key={purpose} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300">
                  <span className="text-blue-600 dark:text-blue-400 mt-1">•</span>
                  <span>{purpose}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Privacy Info */}
          <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-4">
            <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
              <p>
                <span className="font-semibold">Data retention:</span> {TELEMETRY_INFO.retention}
              </p>
              <p>
                <span className="font-semibold">Your privacy:</span> No personally identifiable information (PII) is collected. You can review our privacy policy for more details.
              </p>
              <p>
                <span className="font-semibold">Control:</span> {TELEMETRY_INFO.optOut}
              </p>
            </div>
          </div>

          {/* Expandable Section */}
          <details className="group">
            <summary className="cursor-pointer font-semibold text-gray-900 dark:text-white hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Show detailed information
            </summary>
            <div className="mt-3 pt-3 border-t border-gray-200 dark:border-gray-800 space-y-3 text-sm text-gray-700 dark:text-gray-300">
              <p>
                This telemetry system helps us understand user behavior and identify issues without compromising your privacy. No financial data, wallet addresses, or transaction details are collected.
              </p>
              <p>
                All data is processed securely and only used for the stated purposes. You can opt out at any time from your profile settings, and we will immediately stop collecting new data.
              </p>
            </div>
          </details>
        </div>

        {/* Actions */}
        <div className="sticky bottom-0 bg-white dark:bg-gray-900 border-t border-gray-200 dark:border-gray-800 p-6 flex gap-3">
          <button
            onClick={() => onAnswer("denied")}
            className="flex-1 px-4 py-3 border border-gray-300 dark:border-gray-700 text-gray-900 dark:text-white hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg font-medium transition-colors"
          >
            Decline
          </button>
          <button
            onClick={() => onAnswer("granted")}
            className="flex-1 px-4 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-medium transition-colors"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
