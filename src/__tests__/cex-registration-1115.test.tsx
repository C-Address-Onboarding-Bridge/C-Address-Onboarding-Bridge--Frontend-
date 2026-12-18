// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import CexPage from "@/components/routes/cex-page";
import { registerCexWithdrawal } from "@/lib/cexWithdrawal";

const C_ADDRESS = StrKey.encodeContract(Keypair.random().rawPublicKey());
const ENV_KEY = "NEXT_PUBLIC_CEX_BRIDGE_DEPOSIT_ADDRESS";

afterEach(() => {
  cleanup();
  delete process.env[ENV_KEY];
  vi.unstubAllGlobals();
});

async function enter() {
  fireEvent.change(screen.getByLabelText(/soroban c-address/i), { target: { value: C_ADDRESS } });
  await waitFor(() => expect(screen.getByText("Valid C-address")).not.toBeNull());
}

describe("CEX registration (#1115)", () => {
  it("shows no instructions when registration fails", async () => {
    process.env[ENV_KEY] = Keypair.random().publicKey();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) })));
    render(<CexPage />);
    await enter();
    await waitFor(() => expect(screen.getByText(/could not register your withdrawal/i)).not.toBeNull());
    expect(screen.queryByText("Memo (required — MEMO_TEXT)")).toBeNull();
  });

  it("shows the backend-issued memo once registered", async () => {
    process.env[ENV_KEY] = Keypair.random().publicKey();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ memo: "bridge:binance:REF123" }) })));
    render(<CexPage />);
    await enter();
    await waitFor(() => expect(screen.getByText("bridge:binance:REF123")).not.toBeNull());
  });

  it("treats an invalid deposit address as not configured", async () => {
    process.env[ENV_KEY] = "GNOTVALID";
    render(<CexPage />);
    await enter();
    expect(screen.queryByText("Memo (required — MEMO_TEXT)")).toBeNull();
  });

  it("registerCexWithdrawal sends the full C-address", async () => {
    const f = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ reference: "r1" }) }) as unknown as Response);
    await expect(registerCexWithdrawal("Binance", C_ADDRESS, f as unknown as typeof fetch)).resolves.toEqual({ memo: "r1" });
    expect(JSON.parse((f.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toEqual({ exchange: "binance", targetCAddress: C_ADDRESS });
  });
});
