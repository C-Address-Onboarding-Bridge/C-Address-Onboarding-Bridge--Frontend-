import { describe, it, expect, vi } from "vitest";
import { looksLikeFederationAddress, parseFederationAddress, resolveFederationAddress, FederationError } from "../federation";

const TOML = 'FEDERATION_SERVER="https://example.com/federation"';

function fakeFetch(responses: Record<string, { ok: boolean; status?: number; body: string | object }>) {
  return vi.fn(async (url: string) => {
    const entry = Object.entries(responses).find(([key]) => url.startsWith(key));
    if (!entry) throw new Error(`Unexpected URL: ${url}`);
    const [, res] = entry;
    return {
      ok: res.ok,
      status: res.status ?? (res.ok ? 200 : 500),
      text: async () => (typeof res.body === "string" ? res.body : JSON.stringify(res.body)),
      json: async () => (typeof res.body === "string" ? JSON.parse(res.body) : res.body),
    } as Response;
  });
}

describe("federation (#1168)", () => {
  it("recognizes a name*domain shape", () => {
    expect(looksLikeFederationAddress("alice*example.com")).toBe(true);
    expect(looksLikeFederationAddress("GABCDEFG1234567890")).toBe(false);
    expect(looksLikeFederationAddress("a*b*c")).toBe(false);
  });

  it("parses name and domain", () => {
    expect(parseFederationAddress("alice*example.com")).toEqual({ name: "alice", domain: "example.com" });
  });

  it("rejects a non-federation-shaped input", () => {
    expect(() => parseFederationAddress("not-federation")).toThrow(FederationError);
  });

  it("resolves an address end-to-end via stellar.toml then the federation server", async () => {
    const fetchImpl = fakeFetch({
      "https://example.com/.well-known/stellar.toml": { ok: true, body: TOML },
      "https://example.com/federation": { ok: true, body: { account_id: "GRESOLVED1234567890" } },
    });
    const result = await resolveFederationAddress("alice*example.com", { fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(result.accountId).toBe("GRESOLVED1234567890");
  });

  it("fails clearly when stellar.toml can't be loaded", async () => {
    const fetchImpl = fakeFetch({
      "https://example.com/.well-known/stellar.toml": { ok: false, status: 404, body: "" },
    });
    await expect(resolveFederationAddress("alice*example.com", { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow(FederationError);
  });

  it("fails clearly when the domain has no FEDERATION_SERVER", async () => {
    const fetchImpl = fakeFetch({
      "https://example.com/.well-known/stellar.toml": { ok: true, body: "SOME_OTHER_FIELD=\"x\"" },
    });
    await expect(resolveFederationAddress("alice*example.com", { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow(/FEDERATION_SERVER/);
  });

  it("fails clearly when the federation server response has no account_id", async () => {
    const fetchImpl = fakeFetch({
      "https://example.com/.well-known/stellar.toml": { ok: true, body: TOML },
      "https://example.com/federation": { ok: true, body: { error: "not found" } },
    });
    await expect(resolveFederationAddress("alice*example.com", { fetchImpl: fetchImpl as unknown as typeof fetch })).rejects.toThrow(FederationError);
  });

  it("times out instead of hanging when a fetch never settles", async () => {
    const fetchImpl = vi.fn(() => new Promise<Response>(() => {}));
    await expect(
      resolveFederationAddress("alice*example.com", { fetchImpl: fetchImpl as unknown as typeof fetch, timeoutMs: 10 }),
    ).rejects.toThrow(/Timed out/);
  }, 1000);
});
