"use client";

import { RouteError } from "@/components/route-boundary";

export default function OnrampError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      routeName="on-ramp"
      description="The on-ramp could not be displayed. No payment was started by this error."
      retryLabel="Reload on-ramp"
      alternative={{ href: "/cex", label: "Fund from an exchange" }}
    />
  );
}
