// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import ReferralsPage from "@/components/routes/referrals-page";
import type { ReferralStats } from "@/lib/referrals";

/**
 * Tests for the native-share flow on the referral dashboard (#1192):
 * `navigator.share` with a prefilled message including the link once, a
 * fallback to copy when sharing fails, and no share affordance at all on
 * browsers without the Web Share API.
 */

const ADDRESS = "G" + "A".repeat(55);

vi.mock("@/components/wallet-provider", () => ({
  useWallet: () => ({
    isConnected: true,
    address: ADDRESS,
    network: "TESTNET",
    networkStatus: "TESTNET",
    walletNetworkName: "Testnet",
    isNetworkSupported: true,
    connect: vi.fn(),
    isConnecting: false,
  }),
}));

const copyMock = vi.fn();
vi.mock("@/hooks/useCopyToClipboard", () => ({
  useCopyToClipboard: () => ({ status: "idle", copy: copyMock, reset: vi.fn() }),
}));

const getReferralStatsMock = vi.fn();
vi.mock("@/lib/api", () => ({
  getReferralStats: (...args: unknown[]) => getReferralStatsMock(...args),
}));

vi.mock("qrcode", () => ({
  default: { toDataURL: vi.fn().mockResolvedValue("data:image/png;base64,mock") },
}));

const STATS: ReferralStats = {
  referralCode: "REF-ACTIVE",
  referredVolume: 100,
  referredTransactionCount: 1,
  accruedFees: 1,
  volumeOverTime: [],
};

afterEach(() => {
  getReferralStatsMock.mockReset();
  copyMock.mockReset();
  // @ts-expect-error - test-only cleanup of a property we define per test
  delete navigator.share;
});

describe("ReferralsPage share flow (#1192)", () => {
  it("shares the referral link via the Web Share API, with the link included once", async () => {
    getReferralStatsMock.mockResolvedValue(STATS);
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: shareMock, configurable: true });

    render(<ReferralsPage />);
    await waitFor(() => expect(getReferralStatsMock).toHaveBeenCalled());

    const shareButton = await screen.findByTestId("referral-share-button");
    fireEvent.click(shareButton);

    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
    const callArg = shareMock.mock.calls[0][0];
    expect(callArg.title).toBeTruthy();
    const occurrences = callArg.text.split("REF-ACTIVE").length - 1;
    expect(occurrences).toBe(1);
    expect(copyMock).not.toHaveBeenCalled();
  });

  it("falls back to copying the link when navigator.share rejects", async () => {
    getReferralStatsMock.mockResolvedValue(STATS);
    const shareMock = vi.fn().mockRejectedValue(new Error("share failed"));
    Object.defineProperty(navigator, "share", { value: shareMock, configurable: true });

    render(<ReferralsPage />);
    await waitFor(() => expect(getReferralStatsMock).toHaveBeenCalled());

    const shareButton = await screen.findByTestId("referral-share-button");
    fireEvent.click(shareButton);

    await waitFor(() => expect(copyMock).toHaveBeenCalledTimes(1));
  });

  it("shows no share button when the Web Share API is unsupported", async () => {
    getReferralStatsMock.mockResolvedValue(STATS);

    render(<ReferralsPage />);
    await waitFor(() => expect(getReferralStatsMock).toHaveBeenCalled());

    // Copy button (existing #469 behaviour) is still there either way.
    await screen.findByLabelText("Copy referral link");
    expect(screen.queryByTestId("referral-share-button")).not.toBeInTheDocument();
  });
});
