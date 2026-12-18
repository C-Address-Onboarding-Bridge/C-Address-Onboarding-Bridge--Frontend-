"use client";

import { useReportWebVitals } from "next/web-vitals";
import { usePathname } from "next/navigation";
import { captureEvent } from "@/lib/telemetry";
import { buildVitalProperties } from "@/lib/webVitals";

/**
 * Reports Core Web Vitals through the consent-gated telemetry pipeline;
 * captureEvent is a no-op unless consent was granted. (#1157)
 */
export function WebVitalsReporter() {
  const pathname = usePathname();

  useReportWebVitals((metric) => {
    const connection = (navigator as Navigator & { connection?: { effectiveType?: string } }).connection;
    const props = buildVitalProperties(metric, pathname ?? window.location.pathname, connection?.effectiveType);
    if (props) captureEvent("web_vital", props);
  });

  return null;
}
