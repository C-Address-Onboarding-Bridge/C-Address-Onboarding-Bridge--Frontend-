"use client";

import { RouteError } from "@/components/route-boundary";

export default function BridgeError({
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
      routeName="bridge"
      description="The bridge form hit an error. No transaction was submitted by this error."
      retryLabel="Reload bridge"
      alternative={{ href: "/", label: "Go home" }}
    />
  );
}
