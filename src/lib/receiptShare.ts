/**
 * Shareable receipt link (#1184).
 *
 * A receipt page and `@media print` stylesheet already exist; what's
 * missing is a Web Share action. The shared link must carry only the
 * transaction hash -- never amount, addresses, or any other receipt
 * field -- since a shared link can end up anywhere (a chat, a public
 * channel) outside the user's control.
 */

/** Builds the receipt page's own URL for `hash`, containing nothing beyond the path segment Next.js's `[hash]` route already requires. */
export function buildReceiptShareUrl(origin: string, hash: string): string {
  return `${origin.replace(/\/$/, "")}/receipt/${encodeURIComponent(hash)}`;
}

export interface ShareReceiptOptions {
  /** Defaults to `navigator.share`; overridable for tests. */
  shareImpl?: (data: ShareData) => Promise<void>;
  /** Defaults to `navigator.clipboard.writeText`; overridable for tests. */
  copyImpl?: (text: string) => Promise<void>;
}

export type ShareReceiptResult = { method: "share" } | { method: "copy" } | { method: "unavailable" };

/**
 * Shares the receipt link via the Web Share API when available, falling
 * back to copying it to the clipboard, per the issue's "Share falls back
 * to copy" criterion. Never includes anything beyond the URL built by
 * `buildReceiptShareUrl` in the shared payload.
 */
export async function shareReceiptLink(
  origin: string,
  hash: string,
  options: ShareReceiptOptions = {},
): Promise<ShareReceiptResult> {
  const url = buildReceiptShareUrl(origin, hash);
  const shareImpl = options.shareImpl ?? (typeof navigator !== "undefined" && navigator.share ? navigator.share.bind(navigator) : undefined);

  if (shareImpl) {
    try {
      await shareImpl({ url, title: "Transaction receipt" });
      return { method: "share" };
    } catch (err) {
      // A user-cancelled share (AbortError) is not a failure to fall back
      // from -- treat it as "nothing happened," not as "try copy instead."
      // Checked by `.name` alone (not `instanceof Error`): a DOMException
      // is not guaranteed to be an `Error` instance in every environment.
      if (typeof err === "object" && err !== null && "name" in err && err.name === "AbortError") {
        return { method: "share" };
      }
      // Any other share failure (permission denied, no handler) falls
      // through to the clipboard below.
    }
  }

  const copyImpl = options.copyImpl ?? (typeof navigator !== "undefined" && navigator.clipboard ? navigator.clipboard.writeText.bind(navigator.clipboard) : undefined);
  if (copyImpl) {
    await copyImpl(url);
    return { method: "copy" };
  }

  return { method: "unavailable" };
}
