import { describe, it, expect, vi } from "vitest";
import { Keypair, TransactionBuilder, Account, Operation, Asset, Networks, StrKey } from "@stellar/stellar-sdk";
import { randomBytes } from "node:crypto";
import { assessLedgerSigningRisk } from "../ledgerSigning";

const PASSPHRASE = Networks.TESTNET;

function buildPaymentXdr(): string {
  const source = Keypair.random();
  const dest = Keypair.random();
  const account = new Account(source.publicKey(), "0");
  const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(Operation.payment({ destination: dest.publicKey(), asset: Asset.native(), amount: "5" }))
    .setTimeout(30)
    .build();
  return tx.toXDR();
}

function buildInvokeHostFunctionXdr(): string {
  const source = Keypair.random();
  const account = new Account(source.publicKey(), "0");
  const tx = new TransactionBuilder(account, { fee: "100", networkPassphrase: PASSPHRASE })
    .addOperation(
      Operation.invokeContractFunction({
        contract: StrKey.encodeContract(randomBytes(32)),
        function: "transfer",
        args: [],
      }),
    )
    .setTimeout(30)
    .build();
  return tx.toXDR();
}

describe("assessLedgerSigningRisk (#1178)", () => {
  it("reports no blind-signing risk for a plain payment", () => {
    const risk = assessLedgerSigningRisk(buildPaymentXdr(), PASSPHRASE);
    expect(risk).toEqual({ blindSigned: false, opaqueOperationTypes: [] });
  });

  it("flags an invokeHostFunction (Soroban) call as blind-signed on Ledger", () => {
    const risk = assessLedgerSigningRisk(buildInvokeHostFunctionXdr(), PASSPHRASE);
    expect(risk.blindSigned).toBe(true);
    expect(risk.opaqueOperationTypes).toContain("invokeHostFunction");
  });
});

describe("mock-based Ledger signing flow", () => {
  it("a signing wrapper checks risk before delegating to the existing signPreparedTransaction path", async () => {
    // Mirrors how a UI would use this: assess risk, warn if needed, then
    // sign through the app's one existing signing path (src/lib/stellar.ts) --
    // no Ledger-specific signing code is introduced.
    const signPreparedTransaction = vi.fn(async (xdr: string) => `signed:${xdr}`);
    const onBlindSignWarning = vi.fn();

    async function signWithLedgerAwareness(xdr: string, passphrase: string, network: "testnet" | "mainnet", expectedSource: string) {
      const risk = assessLedgerSigningRisk(xdr, passphrase);
      if (risk.blindSigned) onBlindSignWarning(risk.opaqueOperationTypes);
      return signPreparedTransaction(xdr, network, expectedSource);
    }

    const invokeXdr = buildInvokeHostFunctionXdr();
    await signWithLedgerAwareness(invokeXdr, PASSPHRASE, "testnet", "GSOURCE");

    expect(onBlindSignWarning).toHaveBeenCalledWith(["invokeHostFunction"]);
    expect(signPreparedTransaction).toHaveBeenCalledWith(invokeXdr, "testnet", "GSOURCE");
  });

  it("does not warn for a plain payment signing flow", async () => {
    const signPreparedTransaction = vi.fn(async (xdr: string) => `signed:${xdr}`);
    const onBlindSignWarning = vi.fn();

    async function signWithLedgerAwareness(xdr: string, passphrase: string, network: "testnet" | "mainnet", expectedSource: string) {
      const risk = assessLedgerSigningRisk(xdr, passphrase);
      if (risk.blindSigned) onBlindSignWarning(risk.opaqueOperationTypes);
      return signPreparedTransaction(xdr, network, expectedSource);
    }

    await signWithLedgerAwareness(buildPaymentXdr(), PASSPHRASE, "testnet", "GSOURCE");
    expect(onBlindSignWarning).not.toHaveBeenCalled();
    expect(signPreparedTransaction).toHaveBeenCalledTimes(1);
  });
});
