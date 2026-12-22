"use client";

import { RouteError } from "@/components/route-boundary";

export default function DashboardError({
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
      routeName="dashboard"
      description="Your dashboard could not be displayed. Your accounts and funds are unaffected."
      retryLabel="Reload dashboard"
      alternative={{ href: "/bridge", label: "Open bridge" }}
    />
  );
}
