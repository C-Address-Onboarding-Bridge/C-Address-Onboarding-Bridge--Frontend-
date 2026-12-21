/**
 * Decoded, human-readable transaction summary before the wallet signs
 * (#1171).
 *
 * The user otherwise only sees the wallet's own raw prompt. This decodes
 * the exact XDR that is about to be signed (never form state, which could
 * have drifted from what was actually built) into a plain-language summary,
 * and can compare it against what the form intended so a drift between the
 * two is surfaced as a warning rather than signed silently.
 */
import { TransactionBuilder, Operation } from "@stellar/stellar-sdk";

export class TransactionSummaryError extends Error {}

export interface OperationSummary {
  type: string;
  destination?: string;
  asset?: string;
  amount?: string;
  trustor?: string;
  limit?: string;
}

export interface TransactionSummary {
  operations: OperationSummary[];
  fee: string;
  memo?: string;
}

/**
 * Decodes `xdr` (the exact transaction XDR being signed) into a plain
 * summary. Only recognizes the operation types this app actually builds
 * (payment, change_trust, create_account); any other operation type is
 * still summarized (by its `type` field) rather than silently dropped, so
 * an unexpected operation is never hidden from the user.
 */
export function summarizeTransactionXdr(xdr: string, networkPassphrase: string): TransactionSummary {
  let tx;
  try {
    tx = TransactionBuilder.fromXDR(xdr, networkPassphrase);
  } catch (err) {
    throw new TransactionSummaryError(`Could not decode transaction: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!("operations" in tx)) {
    throw new TransactionSummaryError("Fee-bump transactions are not supported by this summary.");
  }

  const operations: OperationSummary[] = tx.operations.map((op) => {
    switch (op.type) {
      case "payment":
        return {
          type: "payment",
          destination: op.destination,
          asset: op.asset.isNative() ? "XLM" : op.asset.getCode(),
          amount: op.amount,
        };
      case "changeTrust":
        return {
          type: "change_trust",
          asset: op.line.getAssetType() === "native" ? "XLM" : (op.line as { getCode(): string }).getCode(),
          limit: op.limit,
        };
      case "createAccount":
        return {
          type: "create_account",
          destination: op.destination,
          amount: op.startingBalance,
        };
      default:
        return { type: op.type };
    }
  });

  let memo: string | undefined;
  if (tx.memo && tx.memo.type !== "none" && tx.memo.value !== null) {
    const value = tx.memo.value;
    if (typeof value === "string") {
      memo = value;
    } else if (tx.memo.type === "text") {
      // MEMO_TEXT round-trips as a Buffer of its UTF-8 bytes after
      // toXDR()/fromXDR(); decode it back to the original text rather than
      // showing the user a base64 blob for what is plain text.
      memo = Buffer.from(value).toString("utf8");
    } else {
      memo = Buffer.from(value).toString("base64");
    }
  }

  return { operations, fee: tx.fee, memo };
}

export interface ExpectedPayment {
  destination: string;
  asset: string;
  amount: string;
}

export interface SummaryMismatch {
  field: "destination" | "asset" | "amount" | "operationCount";
  expected: string;
  actual: string;
}

/**
 * Compares a decoded summary's single expected payment operation against
 * what the form intended to build, so any drift between "what the user
 * configured" and "what was actually signed" is caught instead of trusted
 * blindly.
 */
export function findSummaryMismatches(summary: TransactionSummary, expected: ExpectedPayment): SummaryMismatch[] {
  const mismatches: SummaryMismatch[] = [];
  const paymentOps = summary.operations.filter((op) => op.type === "payment");

  if (paymentOps.length !== 1) {
    mismatches.push({ field: "operationCount", expected: "1", actual: String(paymentOps.length) });
    return mismatches;
  }

  const [op] = paymentOps;
  if (op.destination !== expected.destination) {
    mismatches.push({ field: "destination", expected: expected.destination, actual: op.destination ?? "" });
  }
  if (op.asset !== expected.asset) {
    mismatches.push({ field: "asset", expected: expected.asset, actual: op.asset ?? "" });
  }
  if (op.amount !== expected.amount) {
    mismatches.push({ field: "amount", expected: expected.amount, actual: op.amount ?? "" });
  }
  return mismatches;
}
