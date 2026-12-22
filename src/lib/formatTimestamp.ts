/**
 * Time-zone-aware timestamp formatting (#1200).
 *
 * Renders a timestamp in the user's local zone with a visible zone abbreviation
 * and a UTC tooltip. The UTC value is also included in CSV exports.
 *
 * Usage:
 *   formatLocalTimestamp(1700000000000)
 *   // → { local: "Nov 14, 2023, 10:13 PM EST", utc: "2023-11-14T22:13:20.000Z", zone: "EST" }
 */

export interface FormattedTimestamp {
  /** Display string in the user's local zone, e.g. "Nov 14, 2023, 10:13 PM EST". */
  local: string;
  /** ISO 8601 UTC string, suitable for exports and tooltips. */
  utc: string;
  /** Short time-zone name shown as a label, e.g. "EST". */
  zone: string;
}

/**
 * Format a Unix timestamp (ms) into local time with visible zone label.
 * Falls back gracefully if `Intl` is unavailable.
 */
export function formatLocalTimestamp(ms: number): FormattedTimestamp {
  const date = new Date(ms);
  const utc = date.toISOString();

  try {
    const dtf = new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "short",
    });
    const local = dtf.format(date);
    // Extract the time-zone part (last segment after the last comma + space in some locales,
    // or the timeZoneName part from formatToParts).
    const parts = dtf.formatToParts(date);
    const zone = parts.find((p) => p.type === "timeZoneName")?.value ?? "UTC";
    return { local, utc, zone };
  } catch {
    // Fallback: plain toLocaleString without zone customisation.
    return { local: date.toLocaleString(), utc, zone: "UTC" };
  }
}

/**
 * React component: renders a time element with local timestamp and UTC tooltip.
 *
 * <TimestampDisplay ms={tx.timestamp} />
 * → <time datetime="2023-11-14T22:13:20.000Z" title="UTC: 2023-11-14T22:13:20.000Z">
 *     Nov 14, 2023, 10:13 PM <abbr title="Eastern Standard Time">EST</abbr>
 *   </time>
 */
export function TimestampDisplay({ ms }: { ms: number }): React.JSX.Element {
  const { local, utc, zone } = formatLocalTimestamp(ms);
  // Strip the zone from the local string so we can wrap it in <abbr> ourselves.
  const withoutZone = local.replace(zone, "").trim().replace(/,\s*$/, "");

  return (
    <time dateTime={utc} title={`UTC: ${utc}`}>
      {withoutZone}{" "}
      <abbr title={zone} style={{ textDecoration: "none" }}>
        {zone}
      </abbr>
    </time>
  ) as React.JSX.Element;
}

// Need React import for JSX in .ts files — callers that use TimestampDisplay
// should import it from this module.
import React from "react";
