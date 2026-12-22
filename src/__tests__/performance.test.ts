import { describe, expect, it } from "vitest";
import type { NextConfig } from "next";
import { DEFAULT_INITIAL_JS_BUDGET_KB, getInitialJSBudgetBytes } from "@/lib/performance";
import nextConfig from "../../next.config";

/**
 * Temporarily override process.env values, execute fn, then restore.
 */
function withEnv(overrides: Record<string, string | undefined>, fn: () => void) {
  const originals: Record<string, string | undefined> = {};
  for (const key of Object.keys(overrides)) {
    originals[key] = process.env[key];
    if (overrides[key] === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = overrides[key]!;
    }
  }
  try {
    fn();
  } finally {
    for (const key of Object.keys(overrides)) {
      if (originals[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originals[key]!;
      }
    }
  }
}

describe("getInitialJSBudgetBytes", () => {
  it("uses the default 700KB budget when no override is provided", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: undefined }, () => {
      expect(getInitialJSBudgetBytes()).toBe(700 * 1024);
    });
  });

  it("uses the configured KB override when present", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "64" }, () => {
      expect(getInitialJSBudgetBytes()).toBe(64 * 1024);
    });
  });

  it("falls back to 700KB for non-numeric values", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "not-a-number" }, () => {
      expect(getInitialJSBudgetBytes()).toBe(700 * 1024);
    });
  });

  it("falls back to 700KB for zero", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "0" }, () => {
      expect(getInitialJSBudgetBytes()).toBe(700 * 1024);
    });
  });

  it("falls back to 700KB for negative values", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "-50" }, () => {
      expect(getInitialJSBudgetBytes()).toBe(700 * 1024);
    });
  });

  it("is not affected by ENFORCE_BUDGET env var", () => {
    withEnv(
      { NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "80", ENFORCE_BUDGET: "true" },
      () => {
        expect(getInitialJSBudgetBytes()).toBe(80 * 1024);
      }
    );
  });
});

describe("the budget the build enforces (next.config.ts, #1059)", () => {
  type WebpackHook = NonNullable<NextConfig["webpack"]>;
  type WebpackConfig = { resolve: Record<string, unknown>; plugins: unknown[]; performance?: Record<string, unknown> };

  /** Run the exported Next config's webpack hook for the client build. */
  function clientPerformance() {
    const webpack = nextConfig.webpack as WebpackHook;
    const config: WebpackConfig = { resolve: {}, plugins: [] };
    const result = webpack(config, { isServer: false } as Parameters<WebpackHook>[1]) as WebpackConfig;
    return result.performance as { maxEntrypointSize: number; maxAssetSize: number };
  }

  it("shares the helper's 700KB default", () => {
    expect(DEFAULT_INITIAL_JS_BUDGET_KB).toBe(700);
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: undefined }, () => {
      expect(clientPerformance().maxEntrypointSize).toBe(getInitialJSBudgetBytes());
      expect(clientPerformance().maxEntrypointSize).toBe(700 * 1024);
    });
  });

  it("honours a valid override", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "512" }, () => {
      expect(clientPerformance().maxEntrypointSize).toBe(512 * 1024);
    });
  });

  it("keeps a finite budget when the override is non-numeric", () => {
    withEnv({ NEXT_PUBLIC_INITIAL_JS_BUDGET_KB: "abc" }, () => {
      const performance = clientPerformance();
      expect(Number.isFinite(performance.maxEntrypointSize)).toBe(true);
      expect(Number.isFinite(performance.maxAssetSize)).toBe(true);
      expect(performance.maxEntrypointSize).toBe(700 * 1024);
    });
  });
});
