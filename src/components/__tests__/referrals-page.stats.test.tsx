// @vitest-environment jsdom
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import ReferralsPage from "@/components/routes/referrals-page";
import { formatReferralAmount, type ReferralStats } from "@/lib/referrals";

/**
 * The referrals page shows what the user's link has earned — referred
 * volume, referred transaction count, accrued fees and a volume chart —
 * not just the link and QR code. Those sections had been lost in a
 * truncated merge while the stats were still fetched on every visit.
 */

vi.mock("@/components/wallet-provider", () => ({
  useWallet: () => ({
    isConnected: true,
    address: "G" + "A".repeat(55),
    network: "TESTNET",
    isNetworkSupported: true,
    connect: vi.fn(),
    isConnecting: false,
  }),
}));

const getReferralStatsMock = vi.fn();
vi.mock("@/lib/api", () => ({
  getReferralStats: (...args: unknown[]) => getReferralStatsMock(...args),
}));

vi.mock("qrcode", () => ({
  default: { toDataURL: () => Promise.resolve("data:image/png;base64,cXI=") },
}));

afterEach(() => {
  cleanup();
  getReferralStatsMock.mockReset();
});

const STATS: ReferralStats = {
  referralCode: "REF-ACTIVE",
  referredVolume: 98765.432,
  referredTransactionCount: 1234,
  accruedFees: 321.5,
  volumeOverTime: [
    { date: "2026-08-01", volume: 50000 },
    { date: "2026-08-02", volume: 48765.432 },
  ],
};

describe("ReferralsPage stats (non-zero activity)", () => {
  it("renders referred volume, transaction count and accrued fees", async () => {
    getReferralStatsMock.mockResolvedValue(STATS);
    render(<ReferralsPage />);

    expect(await screen.findByTestId("referred-volume")).toHaveTextContent(
      formatReferralAmount(STATS.referredVolume)
    );
    expect(screen.getByTestId("referred-count")).toHaveTextContent(
      STATS.referredTransactionCount.toLocaleString()
    );
    expect(screen.getByTestId("accrued-fees")).toHaveTextContent(
      formatReferralAmount(STATS.accruedFees)
    );
  });

  it("renders the volume chart and its data-table alternative, not the empty state", async () => {
    getReferralStatsMock.mockResolvedValue(STATS);
    render(<ReferralsPage />);

    const chart = await screen.findByRole("img", { name: "Referred volume over time" });
    expect(chart.querySelectorAll("rect")).toHaveLength(STATS.volumeOverTime.length);

    const table = screen.getByRole("table", { name: "Referred volume by day" });
    // Header row + one row per day.
    expect(within(table).getAllByRole("row")).toHaveLength(STATS.volumeOverTime.length + 1);
    expect(within(table).getByText(formatReferralAmount(48765.432))).toBeInTheDocument();

    expect(screen.queryByTestId("referrals-empty-state")).not.toBeInTheDocument();
  });

  it("shows an explicit empty state instead of a chart when there is no referred activity", async () => {
    getReferralStatsMock.mockResolvedValue({
      ...STATS,
      referredVolume: 0,
      referredTransactionCount: 0,
      accruedFees: 0,
      volumeOverTime: [{ date: "2026-08-01", volume: 0 }],
    });
    render(<ReferralsPage />);

    expect(await screen.findByTestId("referrals-empty-state")).toHaveTextContent(
      "No referred activity yet"
    );
    expect(screen.queryByRole("img", { name: "Referred volume over time" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
