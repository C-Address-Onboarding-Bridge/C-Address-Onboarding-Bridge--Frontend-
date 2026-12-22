"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Coins, Copy, Loader2, Share2, TrendingUp, Users } from "lucide-react";
import QRCode from "qrcode";
import { useWallet } from "@/components/wallet-provider";
import LiveRegion from "@/components/live-region";
import { BarChart } from "@/components/bar-chart";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useTranslation } from "@/lib/i18n";
import { getReferralStats } from "@/lib/api";
import {
  buildReferralLink,
  formatReferralAmount,
  formatReferralDateLabel,
  hasReferralActivity,
  type ReferralStats,
} from "@/lib/referrals";

/**
 * Referral dashboard (#469): the user's shareable referral link and QR code,
 * their referred volume/transaction count/accrued fees, and a time-series
 * chart of referred volume.
 *
 * Wallet-gated the same way as Dashboard/Profile — referral data is keyed on
 * the connected address. Unlike the dashboard's Fee Tier card, a fetch
 * failure here shows a retry rather than silently hiding: this page exists
 * entirely to show the referral link, so there's nothing meaningful to
 * render without it (see the doc comment on `getReferralStats`).
 */
export default function ReferralsPage() {
  const { isConnected, address, network, isNetworkSupported, connect, isConnecting } = useWallet();
  const { status: copyStatus, copy: copyToClipboard } = useCopyToClipboard();
  const { t } = useTranslation();
  const [shareAnnouncement, setShareAnnouncement] = useState("");

  const [statsResult, setStatsResult] = useState<{ key: string; stats: ReferralStats | null; error: boolean } | null>(null);
  const [refreshIndex, setRefreshIndex] = useState(0);

  const [qrResult, setQrResult] = useState<{ link: string; dataUrl: string | null; error: boolean } | null>(null);
  const requestKey = `${address ?? ""}:${network}:${refreshIndex}`;
  const requestEnabled = Boolean(isConnected && address && isNetworkSupported);
  const currentStats = statsResult?.key === requestKey ? statsResult : null;
  const stats = currentStats?.stats ?? null;
  const loading = requestEnabled && currentStats === null;
  const loadError = currentStats?.error ?? false;

  useEffect(() => {
    if (!isConnected || !address) return;
    // Same rule as the dashboard (#289): don't query referral stats for a
    // network the app can't confidently identify.
    if (!isNetworkSupported) return;
    let cancelled = false;

    getReferralStats(address, network).then((result) => {
      if (cancelled) return;
      setStatsResult({ key: requestKey, stats: result, error: !result });
    });

    return () => {
      cancelled = true;
    };
  }, [isConnected, address, network, isNetworkSupported, refreshIndex, requestKey]);

  const referralLink = useMemo(() => {
    if (!stats) return null;
    const origin = typeof window !== "undefined" ? window.location.origin : "";
    return buildReferralLink(stats.referralCode, origin);
  }, [stats]);

  const currentQr = qrResult?.link === referralLink ? qrResult : null;
  const qrDataUrl = currentQr?.dataUrl ?? null;
  const qrError = currentQr?.error ?? false;

  useEffect(() => {
    if (!referralLink) return;
    let cancelled = false;

    // Render the QR as a data URL and display it via <img> rather than
    // injecting raw SVG markup — avoids a dangerouslySetInnerHTML sink
    // (see security-audit.test.ts).
    QRCode.toDataURL(referralLink, { margin: 1, width: 176 })
      .then((dataUrl) => {
        if (!cancelled) setQrResult({ link: referralLink, dataUrl, error: false });
      })
      .catch(() => {
        if (!cancelled) setQrResult({ link: referralLink, dataUrl: null, error: true });
      });

    return () => {
      cancelled = true;
    };
  }, [referralLink]);

  const handleCopy = () => {
    if (!referralLink) return;
    copyToClipboard(referralLink);
  };

  // Native share (#1192): prefilled title/text with the referral link included
  // exactly once (in `text`, not duplicated into `url`). Browsers without the
  // Web Share API (or without navigator.share at all, e.g. most desktop
  // browsers) never see a share affordance beyond the existing copy button —
  // no polyfill, no custom share sheet.
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const handleShare = async () => {
    if (!referralLink) return;
    try {
      await navigator.share({
        title: t("referral.shareTitle"),
        text: t("referral.shareText", { link: referralLink }),
      });
      setShareAnnouncement(t("referral.sharedAnnouncement"));
    } catch (err) {
      // AbortError means the user dismissed the share sheet — not a failure.
      if (err instanceof Error && err.name === "AbortError") return;
      copyToClipboard(referralLink);
      setShareAnnouncement(t("referral.shareFailedAnnouncement"));
    }
  };

  const copyAnnouncement =
    copyStatus === "copied"
      ? "Referral link copied to clipboard."
      : copyStatus === "error"
        ? "Copy failed. Check clipboard permissions and try again."
        : "";

  const volumeBuckets = useMemo(
    () =>
      (stats?.volumeOverTime ?? []).map((point) => ({
        date: point.date,
        label: formatReferralDateLabel(point.date),
        volume: point.volume,
      })),
    [stats]
  );

  if (!isConnected) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
        <div className="text-center">
          <div className="w-16 h-16 rounded-full bg-[var(--primary)]/10 flex items-center justify-center mx-auto mb-4">
            <Share2 className="w-8 h-8 text-[var(--primary-light)]" />
          </div>
          <h1 className="text-2xl font-bold mb-2">Connect Your Wallet</h1>
          <p className="text-[var(--text-muted)] mb-6">
            Connect your wallet to view your referral link and stats.
          </p>
          <button
            type="button"
            onClick={connect}
            disabled={isConnecting}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isConnecting ? "Connecting..." : "Connect Wallet"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Referrals</h1>
        <p className="text-[var(--text-muted)]">
          Share your referral link — funding attributed to it earns you referral fees.
        </p>
      </div>

      {!isNetworkSupported ? (
        <div role="alert" className="card p-8 text-center text-sm text-[var(--error)]">
          Your wallet&apos;s network isn&apos;t supported here, so referral data can&apos;t be loaded. Switch to Testnet or
          Mainnet.
        </div>
      ) : loading ? (
        <div role="status" className="card p-12 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-[var(--text-muted)]" />
          <span className="sr-only">Loading your referral information…</span>
        </div>
      ) : loadError || !stats ? (
        <div role="alert" className="card p-8 text-center" data-testid="referrals-load-error">
          <p className="text-sm text-[var(--text-muted)] mb-4">
            Couldn&apos;t load your referral information. Please try again.
          </p>
          <button
            type="button"
            onClick={() => setRefreshIndex((n) => n + 1)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--primary)] text-white text-sm font-medium hover:bg-[var(--primary)]/90 transition-colors"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <section aria-labelledby="referral-link-heading" className="card p-6 mb-6">
            <h2 id="referral-link-heading" className="text-lg font-semibold mb-4 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[var(--primary-light)]" />
              Your referral link
            </h2>

            <div className="flex flex-col sm:flex-row gap-6">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <code className="flex-1 min-w-0 text-sm font-mono break-all px-3 py-2.5 rounded-lg bg-[var(--surface-2)] border border-[var(--border)]">
                    {referralLink}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopy}
                    aria-label="Copy referral link"
                    title={copyStatus === "error" ? "Copy failed — check clipboard permissions" : "Copy referral link"}
                    className="shrink-0 p-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                  >
                    {copyStatus === "copied" ? (
                      <Check className="w-4 h-4 text-[var(--success)]" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                  </button>
                  {canShare && (
                    <button
                      type="button"
                      onClick={handleShare}
                      aria-label={t("referral.shareButton")}
                      title={t("referral.shareButton")}
                      data-testid="referral-share-button"
                      className="shrink-0 p-2.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <LiveRegion message={copyAnnouncement} />
                <LiveRegion message={shareAnnouncement} />
              </div>

              <div className="shrink-0 flex items-center justify-center">
                {qrError ? (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-[var(--text-muted)] text-center px-2">
                    Couldn&apos;t generate QR code.
                  </div>
                ) : qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR code for your referral link"
                    aria-label="QR code for your referral link"
                    className="w-44 h-44"
                    data-testid="referral-qr-svg"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center">
                    <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-[var(--text-muted)]" />
                    <span className="sr-only">Generating QR code…</span>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section aria-labelledby="referral-stats-heading" className="mb-6">
            <h2 id="referral-stats-heading" className="sr-only">
              Referral stats
            </h2>
            <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="card p-5">
                <dt className="text-xs text-[var(--text-muted)] mb-1 flex items-center gap-1.5">
                  <TrendingUp aria-hidden="true" className="w-3.5 h-3.5 text-[var(--primary-light)]" />
                  Referred volume
                </dt>
                <dd className="text-2xl font-bold" data-testid="referred-volume">
                  {formatReferralAmount(stats.referredVolume)}
                </dd>
              </div>
              <div className="card p-5">
                <dt className="text-xs text-[var(--text-muted)] mb-1 flex items-center gap-1.5">
                  <Users aria-hidden="true" className="w-3.5 h-3.5 text-[var(--primary-light)]" />
                  Referred transactions
                </dt>
                <dd className="text-2xl font-bold" data-testid="referred-count">
                  {stats.referredTransactionCount.toLocaleString()}
                </dd>
              </div>
              <div className="card p-5">
                <dt className="text-xs text-[var(--text-muted)] mb-1 flex items-center gap-1.5">
                  <Coins aria-hidden="true" className="w-3.5 h-3.5 text-[var(--primary-light)]" />
                  Accrued fees
                </dt>
                <dd className="text-2xl font-bold" data-testid="accrued-fees">
                  {formatReferralAmount(stats.accruedFees)}
                </dd>
              </div>
            </dl>
          </section>

          <section aria-labelledby="referral-volume-heading" className="card p-6">
            <h2 id="referral-volume-heading" className="text-lg font-semibold mb-4 flex items-center gap-2">
              <TrendingUp aria-hidden="true" className="w-4 h-4 text-[var(--primary-light)]" />
              Referred volume over time
            </h2>

            {!hasReferralActivity(stats) || volumeBuckets.length === 0 ? (
              <div className="p-10 text-center" data-testid="referrals-empty-state">
                <p className="font-medium mb-1">No referred activity yet</p>
                <p className="text-sm text-[var(--text-muted)]">
                  Share your link above — volume funded through it will show up here.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-4">
                  <BarChart
                    buckets={volumeBuckets}
                    valueOf={(bucket) => bucket.volume}
                    formatValue={formatReferralAmount}
                    ariaLabel="Referred volume over time"
                    color="var(--primary)"
                  />
                </div>

                {/* Accessible alternative to the chart, as on the dashboard
                    analytics (#479): a table screen readers can navigate. */}
                <table className="w-full text-xs" aria-label="Referred volume by day">
                  <caption className="sr-only">Daily referred volume</caption>
                  <thead>
                    <tr className="text-left text-[var(--text-muted)] border-b border-[var(--border)]">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Date
                      </th>
                      <th scope="col" className="py-2 font-medium">
                        Referred volume
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)]">
                    {volumeBuckets.map((bucket) => (
                      <tr key={bucket.date}>
                        <td className="py-1.5 pr-3">{bucket.label}</td>
                        <td className="py-1.5">{formatReferralAmount(bucket.volume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </section>
        </>
      )}
    </div>
  );
}
