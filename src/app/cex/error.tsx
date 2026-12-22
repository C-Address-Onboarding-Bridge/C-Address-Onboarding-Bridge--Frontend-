"use client";

import { RouteError } from "@/components/route-boundary";

export default function CexError({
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
      routeName="exchange funding"
      description="The exchange funding guide could not be displayed."
      retryLabel="Reload guide"
      alternative={{ href: "/bridge", label: "Use the bridge instead" }}
    />
  );
}
