export interface WebVitalMetric {
  name: string;
  value: number;
  rating?: string;
  navigationType?: string;
}

const REPORTED = new Set(["LCP", "INP", "CLS", "FCP", "TTFB"]);

/** Collapse dynamic segments (hashes, ids) so metrics bucket by route. */
export function bucketRoute(pathname: string): string {
  const clean = pathname.split(/[?#]/)[0] || "/";
  const parts = clean.split("/").map((seg) => (seg.length >= 16 || /^\d+$/.test(seg) ? ":id" : seg));
  return parts.join("/") || "/";
}

export function buildVitalProperties(
  metric: WebVitalMetric,
  pathname: string,
  connectionType?: string,
): Record<string, unknown> | null {
  if (!REPORTED.has(metric.name)) return null;
  return {
    metric: metric.name,
    // CLS is unitless; round others to whole ms.
    value: metric.name === "CLS" ? Math.round(metric.value * 1000) / 1000 : Math.round(metric.value),
    rating: metric.rating,
    route: bucketRoute(pathname),
    navigationType: metric.navigationType,
    connection: connectionType ?? "unknown",
  };
}
