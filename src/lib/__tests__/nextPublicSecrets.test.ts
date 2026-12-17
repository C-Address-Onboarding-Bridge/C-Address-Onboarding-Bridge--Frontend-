import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

/**
 * Documented allowlist of `NEXT_PUBLIC_*` variables whose names match a
 * secret-like keyword (`SECRET`, `TOKEN`, `PASSWORD`) but are intentionally
 * safe to expose in the client bundle.
 */
const PUBLIC_VAR_ALLOWLIST: Record<string, string> = {};

const SENSITIVE_NAME_PATTERN = /(SECRET|TOKEN|PASSWORD)/i;

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      results.push(...collectTsFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

export function findDisallowedNextPublicVars(
  varNames: Iterable<string>
): string[] {
  const violations: string[] = [];
  for (const name of varNames) {
    if (!name.startsWith("NEXT_PUBLIC_")) continue;
    if (Object.hasOwn(PUBLIC_VAR_ALLOWLIST, name)) continue;
    if (SENSITIVE_NAME_PATTERN.test(name)) {
      violations.push(name);
    }
  }
  return Array.from(new Set(violations)).sort();
}

describe("NEXT_PUBLIC_ secret exposure guard (#1276)", () => {
  const repoRoot = path.resolve(__dirname, "../../..");

  it("finds no secret-like NEXT_PUBLIC_ variables in .env.example", () => {
    const envExample = fs.readFileSync(
      path.join(repoRoot, ".env.example"),
      "utf8"
    );
    const envVars = envExample
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => line.split("=")[0]?.trim() ?? "")
      .filter(Boolean);

    expect(findDisallowedNextPublicVars(envVars)).toEqual([]);
  });

  it("finds no secret-like process.env.NEXT_PUBLIC_* usages in src/", () => {
    const srcFiles = collectTsFiles(path.join(repoRoot, "src"));
    const referencedVars = new Set<string>();
    const envPattern = /\bprocess\.env\.(NEXT_PUBLIC_[A-Z0-9_]+)/g;

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      for (const match of content.matchAll(envPattern)) {
        if (match[1]) referencedVars.add(match[1]);
      }
    }

    expect(findDisallowedNextPublicVars(referencedVars)).toEqual([]);
  });

  it("flags planted secret-like NEXT_PUBLIC_ variables", () => {
    expect(
      findDisallowedNextPublicVars([
        "NEXT_PUBLIC_API_URL",
        "NEXT_PUBLIC_ADMIN_TOKEN",
        "NEXT_PUBLIC_WEBHOOK_SECRET",
        "NEXT_PUBLIC_DB_PASSWORD",
      ])
    ).toEqual([
      "NEXT_PUBLIC_ADMIN_TOKEN",
      "NEXT_PUBLIC_DB_PASSWORD",
      "NEXT_PUBLIC_WEBHOOK_SECRET",
    ]);
  });
});
