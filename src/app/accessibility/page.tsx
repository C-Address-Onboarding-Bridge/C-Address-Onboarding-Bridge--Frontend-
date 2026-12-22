import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Accessibility Statement — C-Address Bridge",
  description: "Our commitment to web accessibility and how to report barriers.",
};

/**
 * Accessibility Statement page (#1208).
 *
 * Linked from the site footer. Describes conformance status, supported
 * assistive technology, and a contact method for reporting barriers.
 */
export default function AccessibilityPage() {
  return (
    <main className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <h1 className="text-3xl font-bold mb-8">Accessibility Statement</h1>

      <section className="space-y-4 mb-10">
        <h2 className="text-xl font-semibold">Our commitment</h2>
        <p className="text-[var(--text-muted)]">
          C-Address Bridge is committed to ensuring this application is accessible to people
          with disabilities. We aim to meet the{" "}
          <a
            href="https://www.w3.org/TR/WCAG21/"
            className="underline text-[var(--primary-light)]"
            target="_blank"
            rel="noopener noreferrer"
          >
            Web Content Accessibility Guidelines (WCAG) 2.1
          </a>{" "}
          at Level AA.
        </p>
      </section>

      <section className="space-y-4 mb-10">
        <h2 className="text-xl font-semibold">Conformance status</h2>
        <p className="text-[var(--text-muted)]">
          This application is <strong>partially conformant</strong> with WCAG 2.1 Level AA.
          Partial conformance means that some parts of the content do not fully conform to the
          standard. Known issues are tracked in our public issue tracker.
        </p>
      </section>

      <section className="space-y-4 mb-10">
        <h2 className="text-xl font-semibold">Supported assistive technology</h2>
        <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
          <li>NVDA 2024+ with Firefox on Windows</li>
          <li>VoiceOver with Safari on macOS and iOS</li>
          <li>TalkBack with Chrome on Android</li>
          <li>Keyboard-only navigation in all major browsers</li>
          <li>Windows high-contrast and forced-colors modes</li>
        </ul>
      </section>

      <section className="space-y-4 mb-10">
        <h2 className="text-xl font-semibold">Known limitations</h2>
        <p className="text-[var(--text-muted)]">
          We are actively working to resolve the following known issues:
        </p>
        <ul className="list-disc list-inside text-[var(--text-muted)] space-y-1">
          <li>Some chart data may not be fully announced by screen readers — a table alternative is provided via the "Show as table" toggle.</li>
          <li>Third-party embedded content may not meet our accessibility standards.</li>
        </ul>
      </section>

      <section className="space-y-4 mb-10">
        <h2 className="text-xl font-semibold">Report a barrier</h2>
        <p className="text-[var(--text-muted)]">
          If you experience an accessibility barrier, please open an issue on our{" "}
          <a
            href="https://github.com/C-Address-Onboarding-Bridge/C-Address-Onboarding-Bridge--Frontend-/issues"
            className="underline text-[var(--primary-light)]"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub issue tracker
          </a>
          {" "}with the label <code>a11y</code>. We aim to respond within five business days.
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Date</h2>
        <p className="text-[var(--text-muted)]">
          This statement was last reviewed on <time dateTime="2026-12-21">21 December 2026</time>.
        </p>
      </section>
    </main>
  );
}
