import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * #848: next 16.0.0–16.3.7 is affected by GHSA-cjq9-62q9-8jv4,
 * GHSA-4jqv-mc3x-m676, GHSA-mcj8-r9mp-w47p and GHSA-f87g-xv8r-7p7x, and the
 * blocking `npm audit --audit-level=high` CI step fails on it. Guard both the
 * declared and the locked versions, and keep the Next tooling on the same minor.
 *
 * The guard is a *floor*, not an exact pin: Dependabot's weekly grouped PR
 * (.github/dependabot.yml) bumps next to newer patch/minor releases — often
 * security releases — and this test must let those through rather than block
 * the very patch it exists to keep.
 */

const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf8"));
const pkg = read("package.json");
const lock = read("package-lock.json");

type Version = [number, number, number];

/** Lowest next release this repo accepts: the first one outside #848's range we vetted. */
const PATCHED_FLOOR: Version = [16, 4, 1];

/** Oldest major this repo supports; anything older is treated as affected. */
const SUPPORTED_MAJOR = 16;

/** [major, minor, patch] of a plain version, ignoring a leading ^ or ~. */
function parse(version: string): Version {
  const match = /^[\^~]?(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) throw new Error(`unparseable version ${version}`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compare(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * Affected by #848's advisories, or on an unsupported major (several 15.x
 * releases carry their own advisories, so a downgrade must not pass).
 */
function isAffected(version: string): boolean {
  const [major, minor, patch] = parse(version);
  if (major < SUPPORTED_MAJOR) return true;
  return major === 16 && (minor < 3 || (minor === 3 && patch <= 7));
}

/** At or above the vetted floor, and not in an advisory range. */
function isPatched(version: string): boolean {
  return compare(parse(version), PATCHED_FLOOR) >= 0 && !isAffected(version);
}

const majorMinor = (version: string) => parse(version).slice(0, 2);

describe("next is outside the advisory range (#848)", () => {
  it("declares a patched next", () => {
    expect(isPatched(pkg.dependencies.next)).toBe(true);
  });

  it("locks a patched next", () => {
    const locked = lock.packages["node_modules/next"].version as string;
    expect(isPatched(locked)).toBe(true);
  });

  it("keeps eslint-config-next and @next/bundle-analyzer on the same minor as next", () => {
    const nextMinor = majorMinor(pkg.dependencies.next);
    expect(majorMinor(pkg.devDependencies["eslint-config-next"])).toEqual(nextMinor);
    expect(majorMinor(pkg.devDependencies["@next/bundle-analyzer"])).toEqual(nextMinor);
    expect(isAffected(lock.packages["node_modules/eslint-config-next"].version)).toBe(false);
  });

  it("recognises the affected range", () => {
    expect(isAffected("16.3.6")).toBe(true);
    expect(isAffected("16.3.7")).toBe(true);
    expect(isAffected("16.0.0")).toBe(true);
    expect(isAffected("16.4.1")).toBe(false);
  });

  it("treats majors below 16 as affected", () => {
    expect(isAffected("15.5.0")).toBe(true);
    expect(isAffected("14.2.30")).toBe(true);
  });

  it("accepts newer patch and minor releases, so Dependabot bumps pass", () => {
    expect(isPatched("16.4.1")).toBe(true);
    expect(isPatched("16.4.2")).toBe(true);
    expect(isPatched("^16.4.2")).toBe(true);
    expect(isPatched("16.5.0")).toBe(true);
  });

  it("rejects versions below the floor, including a downgrade to 15.x", () => {
    expect(isPatched("15.5.0")).toBe(false);
    expect(isPatched("16.4.0")).toBe(false);
    expect(isPatched("16.3.7")).toBe(false);
  });
});
