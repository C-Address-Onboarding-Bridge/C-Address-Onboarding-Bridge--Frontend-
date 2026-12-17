/**
 * Tests for the signing-time security guards added in issues #241 and #242.
 *
 * #241 — A fresh network check happens immediately before signTransaction so a
 *         network switch in the wallet between page-load and the "Confirm" click
 *         aborts with a clear error rather than signing on the wrong chain.
 *
 * #242 — A runtime shape guard rejects a missing or non-string `signedTxXdr`
 *         with a clear "unexpected wallet response" error before the value
 *         reaches TransactionBuilder.fromXDR.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Keypair, Account, TransactionBuilder, Operation, Asset, Networks } from "@stellar/stellar-sdk";
import { buildAndSubmitPayment, signPreparedTransaction } from "@/lib/stellar";
import { clearAllSequenceCache } from "@/lib/sequenceManager";

// ─── Fixtures ────────────────────────────────────────────────────────────────

const G_SOURCE = Keypair.random().publicKey();
const G_DEST = Keypair.random().publicKey();

// ─── Module mocks ────────────────────────────────────────────────────────────

// Since #459 stellar.ts reaches the wallet only through the Stellar Wallets
// Kit, so the kit itself is the mock every case drives (#1070). These must be
// hoisted: vi.mock factories run before the module body.
const { kitGetAddress, kitGetNetwork, kitSignTransaction } = vi.hoisted(() => ({
  kitGetAddress: vi.fn(),
  kitGetNetwork: vi.fn(),
  kitSignTransaction: vi.fn(),
}));

vi.mock("@creit.tech/stellar-wallets-kit/sdk", () => ({
  StellarWalletsKit: {
    init: vi.fn(),
    getAddress: kitGetAddress,
    getNetwork: kitGetNetwork,
    signTransaction: kitSignTransaction,
  },
}));
vi.mock("@creit.tech/stellar-wallets-kit/modules/freighter", () => ({
  FreighterModule: class {},
}));
vi.mock("@creit.tech/stellar-wallets-kit/modules/xbull", () => ({
  xBullModule: class {},
}));
vi.mock("@creit.tech/stellar-wallets-kit/modules/lobstr", () => ({
  LobstrModule: class {},
}));
vi.mock("@creit.tech/stellar-wallets-kit/modules/albedo", () => ({
  AlbedoModule: class {},
}));
vi.mock("@creit.tech/stellar-wallets-kit/modules/rabet", () => ({
  RabetModule: class {},
}));

// Minimal Horizon.Server mock that makes the SDK happy enough to build and
// submit a real transaction.  The sequence/balances/fee values just need to be
// plausible; we are not testing the transaction building logic here.
vi.mock("@stellar/stellar-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@stellar/stellar-sdk")>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: vi.fn().mockImplementation(function MockHorizonServer(
        this: Record<string, unknown>
      ) {
        this.loadAccount = async () => ({
          sequenceNumber: () => "100",
          balances: [{ asset_type: "native", balance: "1000" }],
        });
        this.fetchBaseFee = async () => 100;
        this.submitTransaction = async () => ({
          hash: "mock-tx-hash",
          successful: true,
        });
      }),
    },
  };
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

const signTransaction = kitSignTransaction;
const getNetwork = kitGetNetwork;
const getAddress = kitGetAddress;

/** Make the wallet report a given network string. */
function mockWalletNetwork(network: string) {
  getNetwork.mockResolvedValue({ network, networkPassphrase: "" });
}

/** Valid sign result that echoes the XDR back (no actual signing needed). */
function mockValidSign() {
  signTransaction.mockImplementation(async (xdr: string) => ({
    signedTxXdr: xdr,
    signerAddress: G_SOURCE,
  }));
}

// ─── Setup / teardown ────────────────────────────────────────────────────────

beforeEach(() => {
  clearAllSequenceCache();
  // mockReset (not just clear) so no implementation leaks between tests.
  kitGetAddress.mockReset();
  kitGetNetwork.mockReset();
  kitSignTransaction.mockReset();
  // By default the active account matches the source address so
  // assertActiveAccountMatches (#287) doesn't interfere with these tests.
  getAddress.mockResolvedValue({ address: G_SOURCE });
});

afterEach(() => {
  vi.restoreAllMocks();
});

// ─── #241: fresh network check immediately before signing ────────────────────

describe("#241 — fresh network check before signing", () => {
  it("proceeds normally when the wallet network matches the transaction network", async () => {
    mockWalletNetwork("TESTNET");
    mockValidSign();

    const result = await buildAndSubmitPayment(
      G_SOURCE,
      G_DEST,
      "10",
      "XLM",
      "TESTNET"
    );

    expect(result.successful).toBe(true);
    // signTransaction must have been called (we got past the guard).
    expect(signTransaction).toHaveBeenCalledOnce();
  });

  it("aborts with a clear error when the wallet has switched to a different supported network", async () => {
    // Transaction is built for TESTNET, but the wallet is now on PUBLIC.
    mockWalletNetwork("PUBLIC");
    mockValidSign();

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/Network changed in your wallet/);

    // signTransaction must NOT have been called — we aborted before signing.
    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("aborts when the wallet reports an unsupported network (e.g. FUTURENET)", async () => {
    mockWalletNetwork("FUTURENET");
    mockValidSign();

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/Network changed in your wallet/);

    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("aborts when the network cannot be read from the wallet (UNKNOWN)", async () => {
    getNetwork.mockRejectedValue(new Error("Wallet is locked"));
    mockValidSign();

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/Network changed in your wallet/);

    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("aborts when the wallet resolves with no network data (#650: fail closed)", async () => {
    getNetwork.mockResolvedValue(undefined);
    mockValidSign();

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/Network changed in your wallet/);

    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("aborts when the wallet reports an empty network name (#650: fail closed)", async () => {
    mockWalletNetwork("");
    mockValidSign();

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/Network changed in your wallet/);

    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("error message names both the expected and actual networks", async () => {
    // Built for TESTNET; the wallet now says PUBLIC.
    mockWalletNetwork("PUBLIC");

    const error = await buildAndSubmitPayment(
      G_SOURCE,
      G_DEST,
      "10",
      "XLM",
      "TESTNET"
    ).catch((e: Error) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(/TESTNET/);
    expect((error as Error).message).toMatch(/PUBLIC/);
  });

  it("error message tells the user to retry", async () => {
    mockWalletNetwork("PUBLIC");

    const error = await buildAndSubmitPayment(
      G_SOURCE,
      G_DEST,
      "10",
      "XLM",
      "TESTNET"
    ).catch((e: Error) => e);

    expect((error as Error).message).toMatch(/retry/i);
  });
});

// ─── #242: runtime shape guard on signedTxXdr ────────────────────────────────

describe("#242 — runtime shape guard on signedTxXdr", () => {
  beforeEach(() => {
    // Make the network check pass so we reach the signing step.
    mockWalletNetwork("TESTNET");
  });

  it("proceeds normally when signedTxXdr is a non-empty string", async () => {
    mockValidSign();

    const result = await buildAndSubmitPayment(
      G_SOURCE,
      G_DEST,
      "10",
      "XLM",
      "TESTNET"
    );

    expect(result.successful).toBe(true);
  });

  it("throws a clear error when signedTxXdr is undefined (missing field)", async () => {
    // Simulate a wallet extension that omits the field entirely.
    signTransaction.mockResolvedValue({} as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });

  it("throws a clear error when signedTxXdr is an empty string", async () => {
    signTransaction.mockResolvedValue({ signedTxXdr: "" } as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });

  it("throws a clear error when signedTxXdr is a number", async () => {
    signTransaction.mockResolvedValue({ signedTxXdr: 12345 } as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });

  it("throws a clear error when signedTxXdr is null", async () => {
    signTransaction.mockResolvedValue({ signedTxXdr: null } as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });

  it("throws a clear error when the response is an array", async () => {
    signTransaction.mockResolvedValue([] as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow();
  });

  it("does not reach TransactionBuilder.fromXDR when signedTxXdr is missing", async () => {
    // If the guard is absent, fromXDR would throw a low-level parse error.
    // With the guard in place the error message must be our own, not the SDK's.
    signTransaction.mockResolvedValue({ signedTxXdr: undefined } as never);

    const error = await buildAndSubmitPayment(
      G_SOURCE,
      G_DEST,
      "10",
      "XLM",
      "TESTNET"
    ).catch((e: Error) => e);

    expect(error).toBeInstanceOf(Error);
    // Our message, not the SDK's decode error.
    expect((error as Error).message).toMatch(/unexpected response/i);
    expect((error as Error).message).not.toMatch(/decode/i);
    expect((error as Error).message).not.toMatch(/XDR/i);
  });

  // #652 — the response object itself is untrusted too.
  it.each([
    ["undefined", undefined],
    ["null", null],
  ])("throws a clear error when the whole response is %s (#652)", async (_label, response) => {
    signTransaction.mockResolvedValue(response as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });

  it("does not submit when the wallet reports an error alongside a signed transaction (#652)", async () => {
    signTransaction.mockImplementation(async (xdr: string) => ({
      signedTxXdr: xdr,
      signerAddress: G_SOURCE,
      error: { code: -4, message: "User declined access" },
    }) as never);

    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/unexpected response/i);
  });
});

// ─── #929: signPreparedTransaction inspects the XDR before signing ──────────

describe("#929 — signPreparedTransaction rejects an unsafe prepared transaction", () => {
  beforeEach(() => {
    mockWalletNetwork("TESTNET");
    mockValidSign();
  });

  function buildXdr(source: string, operation: ReturnType<typeof Operation.payment>): string {
    const account = new Account(source, "100");
    return new TransactionBuilder(account, { fee: "100", networkPassphrase: Networks.TESTNET })
      .addOperation(operation)
      .setTimeout(30)
      .build()
      .toXDR();
  }

  it("rejects a plain payment operation disguised as a prepared batch-funding transaction", async () => {
    const xdr = buildXdr(
      G_SOURCE,
      Operation.payment({ destination: G_DEST, asset: Asset.native(), amount: "10" })
    );

    await expect(signPreparedTransaction(xdr, "TESTNET", G_SOURCE)).rejects.toThrow(/refusing to sign/i);
    expect(signTransaction).not.toHaveBeenCalled();
  });

  it("rejects a prepared transaction whose source account does not match the connected wallet", async () => {
    const otherSource = Keypair.random().publicKey();
    const xdr = buildXdr(
      otherSource,
      Operation.payment({ destination: G_DEST, asset: Asset.native(), amount: "10" })
    );

    await expect(signPreparedTransaction(xdr, "TESTNET", G_SOURCE)).rejects.toThrow(
      /source account.*does not match/i
    );
    expect(signTransaction).not.toHaveBeenCalled();
  });
});
