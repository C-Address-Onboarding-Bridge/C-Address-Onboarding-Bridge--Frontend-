"use client";

import { useEffect, useMemo } from "react";
import { handleError } from "@/lib/errors";

/**
 * Root-layout error boundary (#1160). Replaces the root layout when it throws,
 * so it renders its own <html>/<body>, uses inline styles only and depends on
 * no app providers or global CSS.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const reference = useMemo(
    () => error.digest ?? `ge-${Date.now().toString(36)}`,
    [error.digest]
  );

  useEffect(() => {
    handleError(error, `global-error:${reference}`);
  }, [error, reference]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "system-ui, sans-serif",
          background: "#0b0b12",
          color: "#f5f5f7",
        }}
      >
        <main role="alert" style={{ maxWidth: 420, padding: 24, textAlign: "center" }}>
          <h1 style={{ fontSize: 24, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ margin: "0 0 16px", opacity: 0.8 }}>
            The app failed to load. Reloading usually fixes this.
          </p>
          <p style={{ margin: "0 0 20px", fontSize: 13, opacity: 0.7 }}>
            Reference: <code data-testid="global-error-reference">{reference}</code>
          </p>
          <button
            type="button"
            onClick={() => {
              reset();
              if (typeof window !== "undefined") window.location.reload();
            }}
            style={{
              padding: "10px 20px",
              borderRadius: 10,
              border: 0,
              background: "#6d5dfc",
              color: "#fff",
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
