import { describe, it, expect } from "vitest";
import { Account, Asset, FeeBumpTransaction, Keypair, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { requestFeeBump, FeeBumpError } from "../feeBump";

const user = Keypair.random();
const sponsor = Keypair.random();

function makeInner(amount = "1") {
  const tx = new TransactionBuilder(new Account(user.publicKey(), "1"), { fee: "100", networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: sponsor.publicKey(), asset: Asset.native(), amount }))
    .setTimeout(60)
    .build();
  tx.sign(user);
  return tx;
}

function bump(inner: ReturnType<typeof makeInner>) {
  const fb = TransactionBuilder.buildFeeBumpTransaction(sponsor, "200", inner, Networks.TESTNET);
  fb.sign(sponsor);
  return fb;
}

const respond = (xdr: string, ok = true, status = 200) =>
  (async () => ({ ok, status, json: async () => ({ xdr }) }) as unknown as Response) as typeof fetch;

describe("requestFeeBump (#1165)", () => {
  it("returns a verified fee-bump that wraps the user-signed inner tx", async () => {
    const inner = makeInner();
    const fb = bump(inner);
    const out = await requestFeeBump(inner.toXDR(), Networks.TESTNET, respond(fb.toXDR()));
    expect(TransactionBuilder.fromXDR(out, Networks.TESTNET)).toBeInstanceOf(FeeBumpTransaction);
  });

  it("rejects a fee-bump wrapping a different inner transaction", async () => {
    const inner = makeInner("1");
    const other = bump(makeInner("999"));
    await expect(requestFeeBump(inner.toXDR(), Networks.TESTNET, respond(other.toXDR()))).rejects.toThrow(FeeBumpError);
  });

  it("rejects a non fee-bump response and declined sponsorship", async () => {
    const inner = makeInner();
    await expect(requestFeeBump(inner.toXDR(), Networks.TESTNET, respond(inner.toXDR()))).rejects.toThrow(FeeBumpError);
    await expect(requestFeeBump(inner.toXDR(), Networks.TESTNET, respond("", false, 429))).rejects.toThrow(/limit/i);
  });
});
