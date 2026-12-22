/**
 * Ledger blind-signing awareness for Soroban calls (#1178).
 *
 * See `docs/LEDGER.md` for the full guide and known limitations. This
 * module adds no new signing path of its own -- transactions still go
 * through `signPreparedTransaction`/`buildAndSubmitPayment` in
 * `src/lib/stellar.ts` unchanged -- it only assesses, from the decoded
 * transaction, whether the operations being signed would be blind-signed
 * on current Ledger Stellar app firmware (anything beyond a plain
 * payment/path-payment, i.e. any `invokeHostFunction` Soroban call), so a
 * caller can show a warning before the signing prompt.
 */
import { TransactionBuilder } from "@stellar/stellar-sdk";

export interface LedgerSigningRisk {
  /** True when the transaction contains at least one operation a Ledger device cannot meaningfully display. */
  blindSigned: boolean;
  /** Operation types present that are not plain payments, in appearance order. */
  opaqueOperationTypes: string[];
}

const TRANSPARENT_OP_TYPES = new Set(["payment", "pathPaymentStrictSend", "pathPaymentStrictReceive", "createAccount", "changeTrust"]);

/**
 * Decodes `unsignedXdr` and reports whether any operation in it would be
 * blind-signed on a Ledger device -- i.e. shown only as an opaque
 * type/hash rather than a reviewable payment. Soroban's `invokeHostFunction`
 * is the primary case this app needs to flag (see docs/LEDGER.md); any
 * other operation type the device also can't render fully is reported too,
 * rather than assuming only Soroban calls are opaque.
 */
export function assessLedgerSigningRisk(unsignedXdr: string, networkPassphrase: string): LedgerSigningRisk {
  const tx = TransactionBuilder.fromXDR(unsignedXdr, networkPassphrase);
  const operations = "operations" in tx ? tx.operations : [];

  const opaqueOperationTypes: string[] = [];
  for (const op of operations) {
    if (!TRANSPARENT_OP_TYPES.has(op.type)) {
      opaqueOperationTypes.push(op.type);
    }
  }

  return { blindSigned: opaqueOperationTypes.length > 0, opaqueOperationTypes };
}
