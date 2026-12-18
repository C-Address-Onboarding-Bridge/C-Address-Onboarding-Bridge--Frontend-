"use client";

import { RouteError } from "@/components/route-boundary";

export default function SchedulesError({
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
      routeName="schedules"
      description="Scheduled transfers could not be displayed. Existing schedules are not changed."
      retryLabel="Reload schedules"
      alternative={{ href: "/dashboard", label: "Back to dashboard" }}
    />
  );
}
