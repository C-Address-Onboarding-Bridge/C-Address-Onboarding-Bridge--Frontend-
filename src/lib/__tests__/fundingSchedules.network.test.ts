import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import { APP_NETWORK, parseAppNetwork } from "../types";
import { getNetwork } from "../network";
import {
  checkAndNotifyDueSchedules,
  createFundingSchedule,
  fundingSchedulesStorageKey,
  loadFundingSchedules,
  updateFundingSchedule,
  type FundingSchedule,
} from "../fundingSchedules";

/**
 * NEXT_PUBLIC_STELLAR_NETWORK used to be parsed twice with opposite defaults:
 * `APP_NETWORK` fell back to TESTNET, while `getNetwork()` (the storage
 * bucket) fell back to mainnet. With the variable unset, every new schedule
 * was a TESTNET schedule filed in the mainnet bucket, and a PUBLIC schedule
 * was listed next to testnet ones. These tests pin the single parser and
 * the "one bucket per schedule network" rule. (#693)
 */

const C_ADDRESS = StrKey.encodeContract(Keypair.random().rawPublicKey());
const ENV_KEY = "NEXT_PUBLIC_STELLAR_NETWORK";

function readBucket(network: "mainnet" | "testnet"): FundingSchedule[] {
  const raw = window.localStorage.getItem(fundingSchedulesStorageKey(network));
  return raw ? (JSON.parse(raw) as FundingSchedule[]) : [];
}

describe("configured network parsing (#693)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [undefined, "TESTNET"],
    ["", "TESTNET"],
    ["TESTNET", "TESTNET"],
    ["testnet", "TESTNET"],
    ["garbage", "TESTNET"],
    ["PUBLIC", "PUBLIC"],
    ["public", "PUBLIC"],
    [" Public ", "PUBLIC"],
    ["MAINNET", "PUBLIC"],
    ["mainnet", "PUBLIC"],
  ] as const)("parseAppNetwork(%j) is %s", (raw, expected) => {
    expect(parseAppNetwork(raw)).toBe(expected);
  });

  it.each([
    [undefined, "testnet"],
    ["TESTNET", "testnet"],
    ["garbage", "testnet"],
    ["PUBLIC", "mainnet"],
    ["public", "mainnet"],
  ] as const)("getNetwork() agrees with parseAppNetwork for %j", (raw, expected) => {
    vi.stubEnv(ENV_KEY, raw);
    expect(getNetwork()).toBe(expected);
  });

  it("defaults to testnet when the variable is unset, the same as APP_NETWORK", () => {
    vi.stubEnv(ENV_KEY, undefined);
    expect(APP_NETWORK).toBe("TESTNET");
    expect(getNetwork()).toBe("testnet");
  });
});

describe("funding schedules are stored and listed per network (#693)", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.unstubAllEnvs();
  });

  it("with the variable unset, a schedule on the page's default network is listed from the bucket it is stored in", () => {
    vi.stubEnv(ENV_KEY, undefined);

    // The page defaults a new schedule to APP_NETWORK.
    const created = createFundingSchedule("Rent", C_ADDRESS, "100", "USDC", "monthly", Date.now(), APP_NETWORK);
    expect(created).not.toBeNull();
    expect(created!.network).toBe("TESTNET");

    expect(readBucket("testnet").map((s) => s.id)).toEqual([created!.id]);
    expect(readBucket("mainnet")).toEqual([]);
    expect(loadFundingSchedules().map((s) => s.id)).toEqual([created!.id]);
  });

  it("files a PUBLIC schedule under mainnet and doesn't list it while the active network is testnet", () => {
    vi.stubEnv(ENV_KEY, "TESTNET");

    const testnet = createFundingSchedule("Test", C_ADDRESS, "5", "XLM", "weekly", Date.now(), "TESTNET");
    const mainnet = createFundingSchedule("Real", C_ADDRESS, "100", "USDC", "weekly", Date.now(), "PUBLIC");
    expect(testnet).not.toBeNull();
    expect(mainnet).not.toBeNull();

    expect(loadFundingSchedules().map((s) => s.id)).toEqual([testnet!.id]);
    expect(readBucket("mainnet").map((s) => s.id)).toEqual([mainnet!.id]);

    vi.stubEnv(ENV_KEY, "PUBLIC");
    expect(loadFundingSchedules().map((s) => s.id)).toEqual([mainnet!.id]);
  });

  it("doesn't notify for a schedule on the other network", () => {
    vi.stubEnv(ENV_KEY, "TESTNET");
    const startAt = Date.now() - 30 * 24 * 60 * 60 * 1000; // first run already due
    const mainnet = createFundingSchedule("Real", C_ADDRESS, "100", "USDC", "weekly", startAt, "PUBLIC");
    expect(mainnet).not.toBeNull();

    expect(checkAndNotifyDueSchedules()).toEqual([]);
  });

  it("moves a schedule to the other bucket when its network is edited", () => {
    vi.stubEnv(ENV_KEY, "TESTNET");
    const created = createFundingSchedule("Rent", C_ADDRESS, "100", "USDC", "monthly", Date.now(), "TESTNET");
    expect(created).not.toBeNull();

    expect(updateFundingSchedule(created!.id, "Rent", C_ADDRESS, "100", "USDC", "monthly", "PUBLIC")).toBe(true);

    expect(loadFundingSchedules()).toEqual([]);
    const moved = readBucket("mainnet");
    expect(moved.map((s) => s.id)).toEqual([created!.id]);
    expect(moved[0].network).toBe("PUBLIC");
  });

  it("moves a schedule misfiled by an older build into its own bucket instead of listing or dropping it", () => {
    vi.stubEnv(ENV_KEY, "TESTNET");
    const misfiled = createFundingSchedule("Old", C_ADDRESS, "5", "XLM", "weekly", Date.now(), "TESTNET");
    expect(misfiled).not.toBeNull();
    // Simulate the old behaviour: a TESTNET schedule stored in the mainnet bucket.
    window.localStorage.setItem(fundingSchedulesStorageKey("mainnet"), JSON.stringify([misfiled]));
    window.localStorage.removeItem(fundingSchedulesStorageKey("testnet"));

    vi.stubEnv(ENV_KEY, "PUBLIC");
    expect(loadFundingSchedules()).toEqual([]);
    expect(readBucket("mainnet")).toEqual([]);
    expect(readBucket("testnet").map((s) => s.id)).toEqual([misfiled!.id]);

    vi.stubEnv(ENV_KEY, "TESTNET");
    expect(loadFundingSchedules().map((s) => s.id)).toEqual([misfiled!.id]);
  });
});
