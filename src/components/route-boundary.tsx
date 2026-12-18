"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";
import { handleError } from "@/lib/errors";
import { toSafeErrorMessage } from "@/lib/stellar";

export interface RouteErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
  /** Route name used for the heading and the error context. */
  routeName: string;
  /** Route-specific explanation shown under the heading. */
  description: string;
  /** Label for the retry button. */
  retryLabel: string;
  /** Secondary recovery link. */
  alternative: { href: string; label: string };
}

/**
 * Shared body of the per-route error.tsx files. Because it is rendered by a
 * route segment error boundary, the root layout (navbar, footer) stays mounted
 * and the user can navigate away. (#1159)
 */
export function RouteError({
  error,
  reset,
  routeName,
  description,
  retryLabel,
  alternative,
}: RouteErrorProps) {
  useEffect(() => {
    handleError(error, error.digest ? `route-error:${routeName}:${error.digest}` : `route-error:${routeName}`);
  }, [error, routeName]);

  return (
    <div role="alert" data-testid={`route-error-${routeName}`} className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-24">
      <div className="text-center">
        <div className="w-16 h-16 rounded-full bg-[var(--error)]/10 flex items-center justify-center mx-auto mb-4">
          <AlertCircle className="w-8 h-8 text-[var(--error)]" />
        </div>
        <h1 className="text-2xl font-bold mb-2">Couldn&apos;t load {routeName}</h1>
        <p className="text-[var(--text-muted)] mb-2 max-w-md mx-auto">{description}</p>
        <p className="text-sm text-[var(--text-muted)] mb-6 max-w-md mx-auto">
          {toSafeErrorMessage(error, "An unexpected error occurred.")}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--primary)] text-white font-medium hover:bg-[var(--primary)]/90 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            {retryLabel}
          </button>
          <Link
            href={alternative.href}
            className="inline-flex items-center px-6 py-3 rounded-xl border border-[var(--border)] font-medium hover:bg-[var(--surface-2)] transition-colors"
          >
            {alternative.label}
          </Link>
        </div>
      </div>
    </div>
  );
}

export interface RouteLoadingProps {
  routeName: string;
  /** Number of placeholder content blocks. */
  blocks?: number;
  /** Render a two-column (form + side panel) skeleton instead of a stack. */
  split?: boolean;
}

/** Skeleton shaped like a feature page: heading, intro line and content cards. */
export function RouteLoading({ routeName, blocks = 3, split = false }: RouteLoadingProps) {
  const card = "rounded-2xl bg-[var(--surface-2)] animate-pulse motion-reduce:animate-none";
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={`Loading ${routeName}`}
      className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12"
    >
      <div className={`${card} h-8 w-48 mb-3`} />
      <div className={`${card} h-4 w-72 max-w-full mb-8`} />
      <div className={split ? "grid gap-6 md:grid-cols-2" : "space-y-4"}>
        {Array.from({ length: blocks }, (_, i) => (
          <div key={i} className={`${card} h-32`} />
        ))}
      </div>
      <span className="sr-only">Loading {routeName}…</span>
    </div>
  );
}
