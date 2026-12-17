/**
 * #1071: keep the test suite honest.
 *
 * - `.only` silently drops every other test from a run, so it must never be
 *   committed.
 * - `.skip` / `.todo` / `xit` / `xdescribe` are allowed only on a line that
 *   links the issue tracking the work (e.g. `it.skip("… (#123)", …)` or a
 *   trailing `// #123`), so a skipped test always has an owner.
 * - The stale "TODO(next-bounty)" worklist headers must not come back: they
 *   pointed contributors at files with no skipped tests in them.
 *
 * Patterns are built from string pieces so this file doesn't match itself.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "../..");

function collectFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      results.push(...collectFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry)) {
      results.push(full);
    }
  }
  return results;
}

const SELF = __filename;
const files = ["src", "e2e"]
  .flatMap((dir) => {
    try {
      return collectFiles(join(ROOT, dir));
    } catch {
      return [];
    }
  })
  .filter((file) => file !== SELF);

const TEST_FNS = "(?:it|test|describe|suite|bench)";
const FOCUSED = new RegExp(`\\b(?:${TEST_FNS}\\.only|fit|fdescribe)\\(`);
const SKIPPED = new RegExp(`\\b(?:${TEST_FNS}\\.(?:skip|todo)|xit|xtest|xdescribe)\\(`);
const ISSUE_LINK = /#\d+|github\.com\/[^\s]+\/issues\/\d+/;
const BOUNTY_TODO = ["TODO", "(next-bounty)"].join("");

function offendingLines(predicate: (line: string) => boolean): string[] {
  const hits: string[] = [];
  for (const file of files) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        if (predicate(line)) hits.push(`${relative(ROOT, file)}:${index + 1}: ${line.trim()}`);
      });
  }
  return hits;
}

describe("#1071 — test hygiene", () => {
  it("has no focused (.only) tests", () => {
    expect(offendingLines((line) => FOCUSED.test(line))).toEqual([]);
  });

  it("links an issue on every skipped/todo test", () => {
    expect(
      offendingLines((line) => SKIPPED.test(line) && !ISSUE_LINK.test(line))
    ).toEqual([]);
  });

  it("has no stale next-bounty worklist headers", () => {
    expect(offendingLines((line) => line.includes(BOUNTY_TODO))).toEqual([]);
  });
});
