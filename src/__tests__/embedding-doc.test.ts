import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * docs/embedding.md is the integration guide third-party dApps copy from
 * (#1062). It once told hosts to filter on a source tag the widget no longer
 * sends, so every result was silently dropped. These checks keep the guide
 * pinned to the contract in src/lib/widget.ts and public/aframp-widget.js.
 */

const repoRoot = path.resolve(__dirname, "../..");
const read = (file: string) => readFileSync(path.join(repoRoot, file), "utf8");

const doc = read("docs/embedding.md");
const widgetSource = read("src/lib/widget.ts");
const loaderSource = read("public/aframp-widget.js");

const messageSource = widgetSource.match(/export const WIDGET_MESSAGE_SOURCE = "([^"]+)"/)?.[1];
const loaderGlobal = loaderSource.match(/global\.([A-Za-z0-9_$]+) = \{/)?.[1];

describe("docs/embedding.md", () => {
  it("filters on the source tag the widget actually posts", () => {
    expect(messageSource).toBeTruthy();
    const filters = [...doc.matchAll(/msg\.source !== "([^"]+)"/g)].map((m) => m[1]);
    expect(filters.length).toBeGreaterThan(0);
    for (const tag of filters) expect(tag).toBe(messageSource);
  });

  it("uses the posted source tag in every WidgetMessage variant", () => {
    const variants = [...doc.matchAll(/\{ source: "([^"]+)"; type:/g)].map((m) => m[1]);
    expect(variants.length).toBeGreaterThan(0);
    for (const tag of variants) expect(tag).toBe(messageSource);
  });

  it("documents the loader global the script actually defines", () => {
    expect(loaderGlobal).toBeTruthy();
    const mounts = [...doc.matchAll(/([A-Za-z0-9_$]+)\.mount\(/g)].map((m) => m[1]);
    expect(mounts.length).toBeGreaterThan(0);
    for (const name of mounts) expect(name).toBe(loaderGlobal);
  });

  it("names the embedder allowlist variable the code reads", () => {
    const envVar = widgetSource.match(/process\.env\.([A-Z0-9_]*ALLOWED_ORIGINS)/)?.[1];
    expect(envVar).toBeTruthy();
    expect(doc).toContain(envVar!);
    expect(read("README.md")).toContain(envVar!);
  });

  it("does not claim the widget can be framed by any origin", () => {
    expect(doc).not.toMatch(/framed by any origin/i);
  });
});
