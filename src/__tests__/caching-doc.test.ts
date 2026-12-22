import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * docs/caching.md is meant to be the map of every piece of persisted browser
 * state (#1064). It drifted once already — ~15 storage keys went unlisted —
 * so this guard fails as soon as a new key constant is added to a module that
 * touches localStorage/sessionStorage without a matching row in the doc.
 */

const repoRoot = path.resolve(__dirname, "../..");
const srcDir = path.join(repoRoot, "src");
const doc = readFileSync(path.join(repoRoot, "docs/caching.md"), "utf8");

// `const FOO_STORAGE_KEY = "a:b"`, `const STORAGE_PREFIX = 'avatar:'`, …
const KEY_CONSTANT = /const\s+([A-Z0-9_]*(?:KEY|PREFIX)[A-Z0-9_]*)\s*=\s*["'`]([^"'`$]+)["'`]/g;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === "__tests__" ? [] : sourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) ? [full] : [];
  });
}

function storageKeyConstants(): { file: string; name: string; value: string }[] {
  return sourceFiles(srcDir).flatMap((file) => {
    const source = readFileSync(file, "utf8");
    if (!/\b(localStorage|sessionStorage)\b/.test(source)) return [];
    return [...source.matchAll(KEY_CONSTANT)].map(([, name, value]) => ({
      file: path.relative(repoRoot, file),
      name,
      value,
    }));
  });
}

describe("docs/caching.md", () => {
  const constants = storageKeyConstants();

  it("finds the storage key constants it is meant to guard", () => {
    // Sanity check so a regex/path mistake can't make the test vacuous.
    expect(constants.map((c) => c.value)).toEqual(
      expect.arrayContaining(["wallet:session", "wallet:notifications", "bridge:in-flight"]),
    );
  });

  it.each(constants.map((c) => [c.value, c.name, c.file] as const))(
    "lists storage key %s (%s in %s)",
    (value) => {
      expect(doc).toContain(value);
    },
  );
});
