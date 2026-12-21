/**
 * Stellar federation address (`name*domain`) resolution (#1168).
 *
 * The destination field only accepts strkeys today. This resolves a
 * federation address via its domain's `stellar.toml`, with strict timeouts
 * so a slow/unresponsive domain never hangs the funding form -- the
 * resolved key must always be shown back to the user for confirmation
 * before sending (handled by the caller; this module only resolves).
 */

export class FederationError extends Error {}

const FEDERATION_ADDRESS_RE = /^[^*\s]{1,64}\*[^*\s]{1,255}$/;

export interface ParsedFederationAddress {
  name: string;
  domain: string;
}

/** True only for a plausible `name*domain` shape; a bare strkey or garbage input is not a federation address at all (not an error -- the caller should fall back to normal address handling). */
export function looksLikeFederationAddress(input: string): boolean {
  return FEDERATION_ADDRESS_RE.test(input.trim());
}

export function parseFederationAddress(input: string): ParsedFederationAddress {
  const trimmed = input.trim();
  if (!looksLikeFederationAddress(trimmed)) {
    throw new FederationError(`"${input}" is not a valid name*domain federation address.`);
  }
  const starIndex = trimmed.indexOf("*");
  return { name: trimmed.slice(0, starIndex), domain: trimmed.slice(starIndex + 1) };
}

export interface ResolveFederationOptions {
  /** Defaults to `fetch`; overridable for tests. */
  fetchImpl?: typeof fetch;
  /** Hard timeout for each of the two network round-trips (stellar.toml, then the federation server). */
  timeoutMs?: number;
}

export interface ResolvedFederationAddress {
  address: string;
  accountId: string;
  memoType?: string;
  memo?: string;
}

const DEFAULT_TIMEOUT_MS = 5_000;

function extractTomlField(toml: string, key: string): string | null {
  const match = toml.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, "m"));
  return match ? match[1] : null;
}

async function fetchWithTimeout(fetchImpl: typeof fetch, url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new FederationError(`Timed out after ${timeoutMs}ms.`));
    }, timeoutMs);
  });
  try {
    return await Promise.race([fetchImpl(url, { signal: controller.signal }), timeoutPromise]);
  } catch (err) {
    if (err instanceof FederationError) throw err;
    if (err instanceof Error && err.name === "AbortError") {
      throw new FederationError(`Timed out after ${timeoutMs}ms.`);
    }
    throw new FederationError(`Network request failed: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    clearTimeout(timer!);
  }
}

/**
 * Resolves a `name*domain` federation address to a Stellar account id, per
 * SEP-2: fetch `https://{domain}/.well-known/stellar.toml`, read its
 * `FEDERATION_SERVER`, then query `{server}?q={address}&type=name`. Each
 * step has its own timeout; any failure (missing toml, missing
 * FEDERATION_SERVER, non-200, malformed JSON, timeout) throws a
 * `FederationError` with a message fit to show directly to the user.
 */
export async function resolveFederationAddress(
  address: string,
  options: ResolveFederationOptions = {},
): Promise<ResolvedFederationAddress> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const { domain } = parseFederationAddress(address);

  const tomlResponse = await fetchWithTimeout(fetchImpl, `https://${domain}/.well-known/stellar.toml`, timeoutMs);
  if (!tomlResponse.ok) {
    throw new FederationError(`Could not load stellar.toml for ${domain} (HTTP ${tomlResponse.status}).`);
  }
  const toml = await tomlResponse.text();
  const federationServer = extractTomlField(toml, "FEDERATION_SERVER");
  if (!federationServer) {
    throw new FederationError(`${domain} does not advertise a FEDERATION_SERVER.`);
  }

  const queryUrl = `${federationServer}?q=${encodeURIComponent(address)}&type=name`;
  const federationResponse = await fetchWithTimeout(fetchImpl, queryUrl, timeoutMs);
  if (!federationResponse.ok) {
    throw new FederationError(`Federation server for ${domain} returned HTTP ${federationResponse.status}.`);
  }

  let body: unknown;
  try {
    body = await federationResponse.json();
  } catch {
    throw new FederationError(`Federation server for ${domain} returned invalid JSON.`);
  }
  if (typeof body !== "object" || body === null || typeof (body as { account_id?: unknown }).account_id !== "string") {
    throw new FederationError(`Federation server for ${domain} did not return an account_id.`);
  }

  const record = body as { account_id: string; memo_type?: string; memo?: string };
  return {
    address,
    accountId: record.account_id,
    memoType: record.memo_type,
    memo: record.memo,
  };
}
