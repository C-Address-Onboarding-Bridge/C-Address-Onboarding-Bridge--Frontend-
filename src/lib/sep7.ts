/**
 * SEP-7 `web+stellar:pay` URI generation and parsing (#1167).
 *
 * `cexDeposit.ts`'s `buildCexDepositUri` already builds a narrow SEP-7 URI
 * for the CEX-deposit flow. This module generalizes that to any payment
 * (share, QR) and adds parsing (paste, scan, deep link) -- the two halves
 * the issue asks for, round-tripping with the same URI shape Freighter and
 * other SEP-7-compliant wallets produce.
 *
 * See https://stellar.org/protocol/sep-7.
 */

/** Stellar G-address length; a destination outside this is rejected outright. */
const STRKEY_LENGTH = 56;

/** SEP-7 URIs are typically embedded in QR codes; an oversized value is rejected before parsing. */
export const SEP7_URI_MAX_LENGTH = 2048;

/** MEMO_TEXT is limited to 28 bytes by the protocol itself. */
const MEMO_TEXT_MAX_BYTES = 28;

export class Sep7Error extends Error {}

export interface Sep7PayParams {
  destination: string;
  amount?: string;
  assetCode?: string;
  assetIssuer?: string;
  memo?: string;
  memoType?: "MEMO_TEXT" | "MEMO_ID" | "MEMO_HASH" | "MEMO_RETURN";
  message?: string;
}

function isPlausibleStrkey(value: string): boolean {
  return value.length === STRKEY_LENGTH && /^[A-Z0-9]+$/.test(value);
}

/** Builds a `web+stellar:pay` URI. Throws `Sep7Error` for a destination/memo that couldn't be round-tripped back out by `parseSep7PayUri`. */
export function buildSep7PayUri(params: Sep7PayParams): string {
  if (!isPlausibleStrkey(params.destination)) {
    throw new Sep7Error("Destination must be a valid Stellar account or contract address.");
  }
  if (params.memo !== undefined) {
    const memoType = params.memoType ?? "MEMO_TEXT";
    if (memoType === "MEMO_TEXT" && new TextEncoder().encode(params.memo).length > MEMO_TEXT_MAX_BYTES) {
      throw new Sep7Error(`memo exceeds ${MEMO_TEXT_MAX_BYTES} bytes for MEMO_TEXT.`);
    }
  }
  if (params.assetIssuer && !params.assetCode) {
    throw new Sep7Error("asset_issuer requires asset_code.");
  }

  const search = new URLSearchParams();
  search.set("destination", params.destination);
  if (params.amount !== undefined) search.set("amount", params.amount);
  if (params.assetCode !== undefined) search.set("asset_code", params.assetCode);
  if (params.assetIssuer !== undefined) search.set("asset_issuer", params.assetIssuer);
  if (params.memo !== undefined) {
    search.set("memo", params.memo);
    search.set("memo_type", params.memoType ?? "MEMO_TEXT");
  }
  if (params.message !== undefined) search.set("msg", params.message);

  const uri = `web+stellar:pay?${search.toString()}`;
  if (uri.length > SEP7_URI_MAX_LENGTH) {
    throw new Sep7Error(`Generated URI exceeds ${SEP7_URI_MAX_LENGTH} characters.`);
  }
  return uri;
}

/**
 * Parses a `web+stellar:pay` URI back into its payment params. Rejects
 * malformed input (wrong scheme/operation, missing/invalid destination,
 * oversized value) rather than returning a partially-parsed result.
 */
export function parseSep7PayUri(uri: string): Sep7PayParams {
  if (uri.length > SEP7_URI_MAX_LENGTH) {
    throw new Sep7Error(`URI exceeds ${SEP7_URI_MAX_LENGTH} characters.`);
  }
  if (!uri.startsWith("web+stellar:pay?")) {
    throw new Sep7Error("Not a web+stellar:pay URI.");
  }

  let search: URLSearchParams;
  try {
    search = new URLSearchParams(uri.slice("web+stellar:pay?".length));
  } catch {
    throw new Sep7Error("Could not parse URI query parameters.");
  }

  const destination = search.get("destination");
  if (!destination || !isPlausibleStrkey(destination)) {
    throw new Sep7Error("Missing or invalid destination.");
  }

  const assetCode = search.get("asset_code") ?? undefined;
  const assetIssuer = search.get("asset_issuer") ?? undefined;
  if (assetIssuer && !assetCode) {
    throw new Sep7Error("asset_issuer present without asset_code.");
  }

  const memoTypeRaw = search.get("memo_type");
  const memoType = memoTypeRaw && ["MEMO_TEXT", "MEMO_ID", "MEMO_HASH", "MEMO_RETURN"].includes(memoTypeRaw)
    ? (memoTypeRaw as Sep7PayParams["memoType"])
    : undefined;
  const memo = search.get("memo") ?? undefined;
  if (memo !== undefined && memoType === "MEMO_TEXT" && new TextEncoder().encode(memo).length > MEMO_TEXT_MAX_BYTES) {
    throw new Sep7Error(`memo exceeds ${MEMO_TEXT_MAX_BYTES} bytes for MEMO_TEXT.`);
  }

  return {
    destination,
    amount: search.get("amount") ?? undefined,
    assetCode,
    assetIssuer,
    memo,
    memoType: memo !== undefined ? (memoType ?? "MEMO_TEXT") : undefined,
    message: search.get("msg") ?? undefined,
  };
}
