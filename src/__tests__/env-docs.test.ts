/**
 * #1068: the README environment table is the canonical setup reference
 * (CONTRIBUTING links to it instead of keeping a divergent copy). This test
 * collects every environment variable name the application code reads and
 * fails if one is missing from the README, so the table can't drift from the
 * code again.
 *
 * Covered read styles:
 *   - process.env.NAME
 *   - env.NAME (the injectable `env = process.env` parameter in src/proxy.ts)
 *   - process.env[someVar] where someVar is a string literal like
 *     "MOONPAY_SECRET_KEY" (src/app/api/onramp/redirect-url/route.ts)
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "../..");

/** Set by Node/Next or used only as internal build flags; not operator config. */
const EXCLUDED = new Set(["NODE_ENV", "ANALYZE", "ENFORCE_BUDGET", "BUILD_STATS"]);

function isTestPath(path: string): boolean {
  return /(^|[\\/])__tests__([\\/]|$)/.test(path) || /\.(test|spec)\.tsx?$/.test(path);
}

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.tsx?$/.test(entry) && !isTestPath(full)) {
      results.push(full);
    }
  }
  return results;
}

function collectEnvNames(): Set<string> {
  const files = [...collectSourceFiles(join(ROOT, "src")), join(ROOT, "next.config.ts")];
  const patterns = [
    /process\.env\.([A-Z][A-Z0-9_]*)/g,
    /\benv\.([A-Z][A-Z0-9_]*)/g,
    /process\.env\[\s*["'`]([A-Z][A-Z0-9_]*)["'`]\s*\]/g,
    // Names held in a variable and read via process.env[name].
    /["'`]([A-Z][A-Z0-9_]*_(?:SECRET|API)_KEY)["'`]/g,
  ];
  const names = new Set<string>();
  for (const file of files) {
    const content = readFileSync(file, "utf8");
    for (const pattern of patterns) {
      for (const match of content.matchAll(pattern)) {
        if (!EXCLUDED.has(match[1])) names.add(match[1]);
      }
    }
  }
  return names;
}

describe("#1068 — README documents every environment variable the code reads", () => {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");

  it("finds the variables it is meant to police", () => {
    const names = collectEnvNames();
    for (const known of [
      "NEXT_PUBLIC_API_URL",
      "NEXT_PUBLIC_HORIZON_URL_PUBLIC",
      "MOONPAY_SECRET_KEY",
      "TRANSAK_SECRET_KEY",
      "WIDGET_ALLOWED_ORIGINS",
    ]) {
      expect(names).toContain(known);
    }
  });

  it("lists each one in the README environment table", () => {
    const missing = [...collectEnvNames()].filter(
      (name) => !readme.includes(`\`${name}\``)
    );
    expect(missing).toEqual([]);
  });

  it("documents the onramp signing secrets as server-only", () => {
    for (const name of ["MOONPAY_SECRET_KEY", "TRANSAK_SECRET_KEY"]) {
      const row = readme.split("\n").find((line) => line.includes(`| \`${name}\``));
      expect(row, `${name} row`).toBeDefined();
      expect(row).toMatch(/Server-only/);
      expect(row).toMatch(/NEXT_PUBLIC_/);
    }
    expect(readme).not.toMatch(/`NEXT_PUBLIC_(MOONPAY|TRANSAK)_SECRET_KEY`/);
  });

  it("no longer claims Horizon URLs are hardcoded or cannot be overridden", () => {
    expect(readme).not.toMatch(/Horizon[^\n]*(hardcoded|cannot be overridden)/i);
  });
});
