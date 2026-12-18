"use client";

import { RouteError } from "@/components/route-boundary";

export default function ReferralsError({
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
      routeName="referrals"
      description="Referral details could not be displayed."
      retryLabel="Reload referrals"
      alternative={{ href: "/dashboard", label: "Back to dashboard" }}
    />
  );
}
