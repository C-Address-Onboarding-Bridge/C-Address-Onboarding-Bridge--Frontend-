"use client";

import { RouteError } from "@/components/route-boundary";

export default function TransactionsError({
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
      routeName="transactions"
      description="Transaction history could not be displayed. Confirmed transactions remain on-chain."
      retryLabel="Reload transactions"
      alternative={{ href: "/dashboard", label: "Back to dashboard" }}
    />
  );
}
