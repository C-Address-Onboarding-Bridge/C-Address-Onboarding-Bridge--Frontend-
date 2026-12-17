/**
 * Default initial-JS budget, in KB.
 *
 * 700 KB is a **ratchet, not a target**: it sits just above the largest
 * route's first-render JavaScript (see docs/PERFORMANCE.md). Lower it as
 * routes shrink.
 */
export const DEFAULT_INITIAL_JS_BUDGET_KB = 700;

/**
 * Resolve the initial-JS size budget in bytes.
 *
 * This is the single implementation of the budget: `next.config.ts` feeds it
 * into webpack's `performance.maxEntrypointSize`/`maxAssetSize`, which CI
 * enforces with `ENFORCE_BUDGET=true`. (#1059)
 *
 * The budget defaults to {@link DEFAULT_INITIAL_JS_BUDGET_KB} and can be
 * overridden at build time with the `NEXT_PUBLIC_INITIAL_JS_BUDGET_KB`
 * environment variable. Non-numeric, zero or negative overrides are ignored in
 * favour of the default so a bad value can never disable the check — a `NaN`
 * limit would otherwise silently turn webpack's budget off. (#521)
 */
export function getInitialJSBudgetBytes(): number {
  const configuredBudgetKb = Number(
    process.env.NEXT_PUBLIC_INITIAL_JS_BUDGET_KB ?? String(DEFAULT_INITIAL_JS_BUDGET_KB)
  );
  if (!Number.isFinite(configuredBudgetKb) || configuredBudgetKb <= 0) {
    return DEFAULT_INITIAL_JS_BUDGET_KB * 1024;
  }
  return configuredBudgetKb * 1024;
}
