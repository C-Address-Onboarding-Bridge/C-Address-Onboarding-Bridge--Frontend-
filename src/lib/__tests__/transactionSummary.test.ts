import { describe, it, expect } from "vitest";
import { Account, Asset, Keypair, Operation, TransactionBuilder, Memo } from "@stellar/stellar-sdk";
import { summarizeTransactionXdr, findSummaryMismatches, TransactionSummaryError } from "../transactionSummary";

const PASSPHRASE = "Test SDF Network ; September 2015";
const SOURCE = Keypair.random().publicKey();
const DEST = Keypair.random().publicKey();

function buildXdr(build: (builder: TransactionBuilder) => TransactionBuilder): string {
  const account = new Account(SOURCE, "100");
  const builder = new TransactionBuilder(account, { fee: "100", networkPassphrase: PASSPHRASE });
  return build(builder).setTimeout(30).build().toXDR();
}

describe("transactionSummary (#1171)", () => {
  it("decodes a native XLM payment", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "10.5000000" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(summary.operations).toEqual([{ type: "payment", destination: DEST, asset: "XLM", amount: "10.5000000" }]);
  });

  it("decodes a credit asset payment", () => {
    const asset = new Asset("USDC", SOURCE);
    const xdr = buildXdr((b) => b.addOperation(Operation.payment({ destination: DEST, asset, amount: "42.0000000" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(summary.operations[0]).toEqual({ type: "payment", destination: DEST, asset: "USDC", amount: "42.0000000" });
  });

  it("decodes a change_trust operation", () => {
    const asset = new Asset("USDC", SOURCE);
    const xdr = buildXdr((b) => b.addOperation(Operation.changeTrust({ asset, limit: "1000.0000000" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(summary.operations[0]).toEqual({ type: "change_trust", asset: "USDC", limit: "1000.0000000" });
  });

  it("decodes a create_account operation", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.createAccount({ destination: DEST, startingBalance: "5" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(summary.operations[0]).toEqual({ type: "create_account", destination: DEST, amount: "5.0000000" });
  });

  it("decodes a memo when present", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "1" })).addMemo(Memo.text("hello")));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(summary.memo).toBe("hello");
  });

  it("throws TransactionSummaryError for garbage XDR instead of returning a partial result", () => {
    expect(() => summarizeTransactionXdr("not-valid-xdr", PASSPHRASE)).toThrow(TransactionSummaryError);
  });

  it("flags a mismatch when the decoded operation differs from what the form intended", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "10.5000000" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    const mismatches = findSummaryMismatches(summary, { destination: SOURCE, asset: "XLM", amount: "10.5000000" });
    expect(mismatches).toEqual([{ field: "destination", expected: SOURCE, actual: DEST }]);
  });

  it("reports no mismatches when the decoded operation matches exactly", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.payment({ destination: DEST, asset: Asset.native(), amount: "10.5000000" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    expect(findSummaryMismatches(summary, { destination: DEST, asset: "XLM", amount: "10.5000000" })).toEqual([]);
  });

  it("flags operationCount mismatch when there isn't exactly one payment operation", () => {
    const xdr = buildXdr((b) => b.addOperation(Operation.createAccount({ destination: DEST, startingBalance: "5" })));
    const summary = summarizeTransactionXdr(xdr, PASSPHRASE);
    const mismatches = findSummaryMismatches(summary, { destination: DEST, asset: "XLM", amount: "5.0000000" });
    expect(mismatches).toEqual([{ field: "operationCount", expected: "1", actual: "0" }]);
  });
});
