import { describe, it, expect, vi } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { requestTestXLM } from "@/lib/stellar";

describe("requestTestXLM already-funded account (#1117)", () => {
  it("explains op_already_exists instead of asking to retry", async () => {
    global.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 400,
        text: () => Promise.resolve('{"extras":{"result_codes":{"operations":["op_already_exists"]}}}'),
      } as Response),
    );
    const r = await requestTestXLM(Keypair.random().publicKey(), "TESTNET");
    expect(r.success).toBe(false);
    expect(r.message).toMatch(/already funded/i);
    expect(r.message).not.toMatch(/Please try again/);
  });
});
