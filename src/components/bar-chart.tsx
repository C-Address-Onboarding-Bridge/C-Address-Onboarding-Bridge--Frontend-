/**
 * Minimal accessible SVG bar chart, extracted from the dashboard's Analytics
 * section (#479) so other time-series views can reuse it. The referral
 * dashboard's volume-over-time chart (#469) uses this instead of adding a
 * charting dependency — no chart library exists in package.json, and this is
 * the in-house "charting library" already used elsewhere in the app.
 *
 * Generic over the datum type so callers bring their own bucket shape (only
 * `date`/`label` are required); `formatValue` is explicit rather than
 * baked in, since different callers format volume vs. a plain count.
 *
 * #1205 — a "Show as table" toggle is provided so the same data is reachable
 * via keyboard/AT without relying on the SVG <title> elements alone.
 */
import { useState } from "react";

export interface BarChartDatum {
  /** Used as the React key. */
  date: string;
  /** Short display label shown in the per-bar tooltip, e.g. "Aug 1". */
  label: string;
}

export interface BarChartProps<T extends BarChartDatum> {
  buckets: T[];
  valueOf: (bucket: T) => number;
  /** Formats a value for the per-bar tooltip, e.g. `(v) => v.toLocaleString()`. */
  formatValue: (value: number) => string;
  ariaLabel: string;
  color: string;
}

/** Each bar carries a <title> with its value, for the accessible tooltip. */
export function BarChart<T extends BarChartDatum>({ buckets, valueOf, formatValue, ariaLabel, color }: BarChartProps<T>) {
  const max = Math.max(...buckets.map(valueOf), 1);
  const width = 600;
  const height = 140;
  const gap = 2;
  const slot = width / buckets.length;
  const barWidth = Math.max(2, slot - gap * 2);

  // #1205 — toggle between chart and table view so AT users can access values
  // without relying solely on the SVG <title> elements.
  const [showTable, setShowTable] = useState(false);

  return (
    <div>
      <button
        type="button"
        onClick={() => setShowTable((v) => !v)}
        aria-pressed={showTable}
        className="mb-2 text-xs underline text-[var(--text-muted)] hover:text-[var(--foreground)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
      >
        {showTable ? "Show as chart" : "Show as table"}
      </button>

      {showTable ? (
        <table className="w-full text-xs border-collapse" aria-label={ariaLabel}>
          <thead>
            <tr>
              <th scope="col" className="text-left py-1 pr-3 font-medium text-[var(--text-muted)]">Period</th>
              <th scope="col" className="text-right py-1 font-medium text-[var(--text-muted)]">Value</th>
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket) => (
              <tr key={bucket.date} className="border-t border-[var(--border)]">
                <td className="py-1 pr-3">{bucket.label}</td>
                <td className="py-1 text-right font-mono">{formatValue(valueOf(bucket))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className="w-full h-36"
          preserveAspectRatio="none"
        >
          {buckets.map((bucket, index) => {
            const value = valueOf(bucket);
            const barHeight = (value / max) * (height - 8);
            return (
              <rect
                key={bucket.date}
                x={index * slot + gap}
                y={height - barHeight - 4}
                width={barWidth}
                height={value > 0 ? Math.max(barHeight, 1) : 0}
                rx={1}
                fill={color}
              >
                <title>{`${bucket.label}: ${formatValue(value)}`}</title>
              </rect>
            );
          })}
        </svg>
      )}
    </div>
  );
}
