// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * First visit to `/` (empty storage): the telemetry consent prompt and the
 * guided onboarding flow both want to open. They are sequenced so there is
 * never more than one `aria-modal` dialog at a time — consent first, then the
 * guided flow once consent is answered.
 *
 * The real TelemetryProvider, consent prompt, OnboardingFlow/OnboardingModal
 * and landing page are rendered inside the real AppChrome; only unrelated
 * chrome (wallet, navbar, banners…) is stubbed.
 */

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

function passthrough({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

vi.mock("@/components/wallet-provider", () => ({
  WalletProvider: passthrough,
  useWallet: () => ({ isConnected: false, address: null, connect: vi.fn() }),
}));
vi.mock("@/contexts/HelpContext", () => ({ HelpProvider: passthrough }));
vi.mock("@/contexts/FeatureFlagContext", () => ({ FeatureFlagProvider: passthrough }));
vi.mock("@/components/FeatureFlagPanel", () => ({ FeatureFlagPanel: () => null }));
vi.mock("@/components/status-banner", () => ({ StatusBanner: () => null }));
vi.mock("@/components/navbar", () => ({
  default: () => (
    <nav>
      <button type="button">Navbar button</button>
    </nav>
  ),
}));
vi.mock("@/components/footer", () => ({ default: () => null }));
vi.mock("@/components/service-worker-registrar", () => ({ ServiceWorkerRegistrar: () => null }));
vi.mock("@/components/offline-banner", () => ({ OfflineBanner: () => null }));
vi.mock("@/components/reauth-gate", () => ({ ReauthGate: () => null }));
vi.mock("@/components/referral-capture", () => ({ ReferralCapture: () => null }));
vi.mock("@/components/RecentActivityFeed", () => ({ RecentActivityFeed: () => null }));
vi.mock("@/components/prefetch-link", () => ({
  PrefetchLink: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { AppChrome } from "@/components/app-chrome";
import LandingPage from "@/app/page";
import { TELEMETRY_CONSENT_KEY, setConsentStatus } from "@/lib/telemetry";

const modals = () => Array.from(document.querySelectorAll('[aria-modal="true"]'));
const consentDialog = () => screen.queryByRole("dialog", { name: "Help us improve your experience" });
const onboardingDialog = () => screen.queryByRole("dialog", { name: "What is a C-address?" });

function renderLanding() {
  return render(
    <AppChrome>
      <LandingPage />
    </AppChrome>
  );
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("first visit to / (empty storage)", () => {
  it("shows only the consent prompt, never two aria-modal dialogs at once", () => {
    renderLanding();
    expect(modals()).toHaveLength(1);
    expect(consentDialog()).not.toBeNull();
    expect(onboardingDialog()).toBeNull();
  });

  it("moves focus into the consent prompt on open", () => {
    renderLanding();
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Help us improve your experience" })
    );
  });

  it("traps Tab inside the consent prompt", () => {
    renderLanding();
    const dialog = consentDialog()!;
    const accept = screen.getByRole("button", { name: "Accept" });
    const decline = screen.getByRole("button", { name: "Decline telemetry" });

    accept.focus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(document.activeElement).toBe(decline);

    fireEvent.keyDown(document.activeElement!, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(accept);

    // Focus that somehow escaped (e.g. onto the navbar) is pulled back in.
    screen.getByRole("button", { name: "Navbar button" }).focus();
    fireEvent.keyDown(document.activeElement!, { key: "Tab" });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
  });

  it("maps Escape to Decline, then opens the guided onboarding as the only modal", async () => {
    renderLanding();

    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    });

    expect(localStorage.getItem(TELEMETRY_CONSENT_KEY)).toContain("denied");
    expect(consentDialog()).toBeNull();
    await waitFor(() => expect(onboardingDialog()).not.toBeNull());
    expect(modals()).toHaveLength(1);
  });

  it("opens the guided onboarding once consent is accepted, still one modal at a time", async () => {
    renderLanding();

    fireEvent.click(screen.getByRole("button", { name: "Accept" }));

    expect(consentDialog()).toBeNull();
    await waitFor(() => expect(onboardingDialog()).not.toBeNull());
    expect(modals()).toHaveLength(1);
  });

  it("opens the guided onboarding straight away when consent was answered on an earlier visit", () => {
    setConsentStatus("granted");

    renderLanding();

    expect(consentDialog()).toBeNull();
    expect(onboardingDialog()).not.toBeNull();
    expect(modals()).toHaveLength(1);
  });
});
