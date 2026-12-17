import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Keypair, StrKey, Operation } from "@stellar/stellar-sdk";
import { buildAndSubmitPayment, bridgeViaContract, CANONICAL_ISSUERS } from "@/lib/stellar";

const G_SOURCE = Keypair.random().publicKey();
const G_DEST = Keypair.random().publicKey();
const C_ADDRESS = StrKey.encodeContract(Keypair.random().rawPublicKey());
// resolveAsset only accepts the canonical (Circle) issuer for USDC (#921).
const USDC_ISSUER = CANONICAL_ISSUERS.USDC.TESTNET!;
const SPAM_USDC_ISSUER = Keypair.random().publicKey();

const loadAccountMock = vi.fn();
const submitTransactionMock = vi.fn();

// stellar.ts reaches the wallet only through the Stellar Wallets Kit (#459),
// so the kit is what these tests drive (#1070). Hoisted because vi.mock
// factories run before the module body.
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
vi.mock("@creit.tech/stellar-wallets-kit/modules/freighter", () => ({ FreighterModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/xbull", () => ({ xBullModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/lobstr", () => ({ LobstrModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/albedo", () => ({ AlbedoModule: class {} }));
vi.mock("@creit.tech/stellar-wallets-kit/modules/rabet", () => ({ RabetModule: class {} }));

/** Wallet on TESTNET, signing by echoing the XDR, with `address` active. */
function mockWallet(address: string) {
  kitGetAddress.mockResolvedValue({ address });
  kitGetNetwork.mockResolvedValue({ network: "TESTNET" });
  kitSignTransaction.mockImplementation(async (xdr: string) => ({
    signedTxXdr: xdr,
    signerAddress: address,
  }));
}

// Replace only Horizon.Server's network calls; every other export (Asset,
// Operation, TransactionBuilder, StrKey, Keypair, ...) stays the real SDK
// implementation so the assertions below exercise real operation-building
// logic, not a hand-rolled stand-in.
vi.mock("@stellar/stellar-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@stellar/stellar-sdk")>();
  return {
    ...actual,
    Horizon: {
      ...actual.Horizon,
      Server: vi.fn().mockImplementation(function MockHorizonServer(this: {
        loadAccount: typeof loadAccountMock;
        submitTransaction: typeof submitTransactionMock;
      }) {
        this.loadAccount = loadAccountMock;
        this.submitTransaction = submitTransactionMock;
      }),
    },
  };
});

// Regression coverage for #285: bridgeViaContract (and buildAndSubmitPayment,
// which it delegates to) must build a transaction whose operation asset
// matches the caller's requested assetCode instead of silently substituting
// XLM.
describe("asset resolution honors the requested assetCode (#285)", () => {
  let capturedOperation: { asset: { isNative(): boolean; code?: string; issuer?: string } } | null;

  beforeEach(() => {
    capturedOperation = null;

    // The source must be the wallet's active account or the payment is
    // refused before it is ever built. (#287)
    mockWallet(G_SOURCE);

    loadAccountMock.mockResolvedValue({
      sequenceNumber: () => "100",
      balances: [
        { asset_type: "native", balance: "1000" },
        {
          asset_type: "credit_alphanum4",
          asset_code: "USDC",
          asset_issuer: USDC_ISSUER,
          balance: "500",
        },
      ],
    });

    submitTransactionMock.mockImplementation(async (tx: { operations: unknown[] }) => {
      capturedOperation = tx.operations[0] as typeof capturedOperation extends infer T ? NonNullable<T> : never;
      return { hash: "mock-hash", successful: true };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    loadAccountMock.mockReset();
    submitTransactionMock.mockReset();
  });

  it("builds a native XLM operation when XLM is selected", async () => {
    await buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET");

    expect(capturedOperation).not.toBeNull();
    expect(capturedOperation?.asset.isNative()).toBe(true);
  });

  it("builds a USDC operation (not XLM) when USDC is selected", async () => {
    await buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "USDC", "TESTNET");

    expect(capturedOperation).not.toBeNull();
    expect(capturedOperation?.asset.isNative()).toBe(false);
    expect(capturedOperation?.asset.code).toBe("USDC");
    expect(capturedOperation?.asset.issuer).toBe(USDC_ISSUER);
  });

  it("throws instead of substituting an asset when no trustline exists", async () => {
    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "SHITCOIN", "TESTNET")
    ).rejects.toThrow(/trustline/i);
  });
});

// Regression coverage for #682: resolveAsset must select a token by
// code:issuer, not by code alone. When an account holds two assets sharing the
// code USDC (e.g. a spam token), the allowlisted issuer must win -- otherwise
// the user could send a worthless token while the UI says USDC.
describe("asset resolution honors the issuer, not just the code (#682)", () => {
  let capturedOperation: { asset: { isNative(): boolean; code?: string; issuer?: string } } | null;

  beforeEach(() => {
    capturedOperation = null;

    mockWallet(G_SOURCE);

    // The spam token is listed first so a code-only lookup would pick it.
    loadAccountMock.mockResolvedValue({
      sequenceNumber: () => "100",
      balances: [
        { asset_type: "native", balance: "1000" },
        {
          asset_type: "credit_alphanum4",
          asset_code: "USDC",
          asset_issuer: SPAM_USDC_ISSUER,
          balance: "999999",
        },
        {
          asset_type: "credit_alphanum4",
          asset_code: "USDC",
          asset_issuer: USDC_ISSUER,
          balance: "500",
        },
      ],
    });

    submitTransactionMock.mockImplementation(async (tx: { operations: unknown[] }) => {
      capturedOperation = tx.operations[0] as typeof capturedOperation extends infer T ? NonNullable<T> : never;
      return { hash: "mock-hash", successful: true };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    loadAccountMock.mockReset();
    submitTransactionMock.mockReset();
  });

  it("selects the allowlisted USDC issuer, not the first same-code balance", async () => {
    await buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "USDC", "TESTNET");

    expect(capturedOperation).not.toBeNull();
    expect(capturedOperation?.asset.isNative()).toBe(false);
    expect(capturedOperation?.asset.code).toBe("USDC");
    expect(capturedOperation?.asset.issuer).toBe(USDC_ISSUER);
    expect(capturedOperation?.asset.issuer).not.toBe(SPAM_USDC_ISSUER);
  });
});

// Regression coverage for #287: the wallet signs with its active account, so a
// transaction sourced from any other address can only fail at submission with
// tx_bad_auth. The signing prompt must be unreachable in that case.
describe("source address must be the wallet's active account (#287)", () => {
  const OTHER_ACCOUNT = Keypair.random().publicKey();

  beforeEach(() => {
    // The kit mocks are module-level, so call history survives across
    // describe blocks unless it is cleared explicitly.
    vi.clearAllMocks();
    // The wallet's active account is not the From address.
    mockWallet(OTHER_ACCOUNT);
    loadAccountMock.mockResolvedValue({
      sequenceNumber: () => "100",
      balances: [{ asset_type: "native", balance: "1000" }],
    });
    submitTransactionMock.mockResolvedValue({ hash: "mock-hash", successful: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    loadAccountMock.mockReset();
    submitTransactionMock.mockReset();
  });

  it("rejects with an actionable message naming both accounts", async () => {
    const error = await buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET").catch(
      (e: Error) => e
    );

    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toMatch(/active account .* does not match the source address/);
    expect(message).toMatch(/Switch accounts/);
    // Both addresses are named (truncated to their first characters).
    expect(message).toContain(OTHER_ACCOUNT.slice(0, 6));
    expect(message).toContain(G_SOURCE.slice(0, 6));
  });

  it("never reaches the wallet's signing prompt", async () => {
    await expect(
      buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET")
    ).rejects.toThrow();

    expect(kitSignTransaction).not.toHaveBeenCalled();
    expect(submitTransactionMock).not.toHaveBeenCalled();
  });

  it("allows the payment once the active account matches", async () => {
    kitGetAddress.mockResolvedValue({ address: G_SOURCE });

    const result = await buildAndSubmitPayment(G_SOURCE, G_DEST, "10", "XLM", "TESTNET");

    expect(result.hash).toBe("mock-hash");
    expect(kitSignTransaction).toHaveBeenCalledOnce();
  });
});

// Regression coverage for #284: classic Stellar payments cannot target a
// Soroban C-address (PaymentOp.destination has no C... encoding). bridgeViaContract
// must fail loudly and specifically instead of handing a C-address to
// Operation.payment and letting the SDK reject it with an opaque error.
describe("bridgeViaContract blocks C-address destinations honestly (#284)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("throws a descriptive error naming the actual problem", async () => {
    await expect(
      bridgeViaContract(G_SOURCE, C_ADDRESS, "10", "XLM", "TESTNET")
    ).rejects.toThrow(/contract address|Soroban/i);
  });

  it("never calls Operation.payment with the C-address destination", async () => {
    const paymentSpy = vi.spyOn(Operation, "payment");

    await expect(
      bridgeViaContract(G_SOURCE, C_ADDRESS, "10", "XLM", "TESTNET")
    ).rejects.toThrow();

    expect(paymentSpy).not.toHaveBeenCalled();
  });

  it("rejects invalid amounts before evaluating the destination", async () => {
    await expect(
      bridgeViaContract(G_SOURCE, C_ADDRESS, "0", "XLM", "TESTNET")
    ).rejects.toThrow(/Invalid amount/);
  });
});
