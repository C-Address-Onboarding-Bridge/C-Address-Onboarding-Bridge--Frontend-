/**
 * Client side of the optional sponsored fee-bump flow (#1165).
 *
 * The user signs ONLY the inner transaction. The backend (which holds the
 * sponsor key and enforces sponsorship limits server-side) wraps it in a
 * fee-bump envelope and signs that. The client verifies the returned
 * envelope really wraps the exact inner transaction it sent before
 * submitting it. See docs/fee-bump-design.md.
 */
import { FeeBumpTransaction, TransactionBuilder } from "@stellar/stellar-sdk";

export interface FeeBumpResponse {
  /** Base64 XDR of the fee-bump transaction envelope, signed by the sponsor. */
  xdr: string;
}

/** Returns the error message to show when the sponsor refuses or is unavailable. */
export class FeeBumpError extends Error {}

/**
 * Throws unless `feeBumpXdr` is a fee-bump envelope whose inner transaction
 * hash equals that of `innerXdr`, i.e. the sponsor changed nothing the user signed.
 */
export function assertFeeBumpWrapsInner(feeBumpXdr: string, innerXdr: string, networkPassphrase: string): void {
  const inner = TransactionBuilder.fromXDR(innerXdr, networkPassphrase);
  const bumped = TransactionBuilder.fromXDR(feeBumpXdr, networkPassphrase);
  if (!(bumped instanceof FeeBumpTransaction)) {
    throw new FeeBumpError("Sponsor response is not a fee-bump transaction.");
  }
  if (bumped.innerTransaction.hash().toString("hex") !== inner.hash().toString("hex")) {
    throw new FeeBumpError("Sponsor altered the transaction; refusing to submit.");
  }
}

/**
 * Asks the backend sponsor to fee-bump a user-signed inner transaction.
 * Returns the verified fee-bump XDR; throws {@link FeeBumpError} otherwise
 * (callers should fall back to the user paying their own fee).
 */
export async function requestFeeBump(
  signedInnerXdr: string,
  networkPassphrase: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  let response: Response;
  try {
    response = await fetchImpl("/api/backend/fee-bump", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ xdr: signedInnerXdr, networkPassphrase }),
    });
  } catch {
    throw new FeeBumpError("Fee sponsorship is unavailable right now.");
  }
  if (!response.ok) {
    throw new FeeBumpError(
      response.status === 429 ? "Sponsorship limit reached." : `Fee sponsorship was declined (${response.status}).`,
    );
  }
  const body = (await response.json().catch(() => null)) as FeeBumpResponse | null;
  if (!body || typeof body.xdr !== "string") throw new FeeBumpError("Invalid sponsor response.");
  assertFeeBumpWrapsInner(body.xdr, signedInnerXdr, networkPassphrase);
  return body.xdr;
}
