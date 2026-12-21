/**
 * Automated axe-core accessibility checks for all primary routes (#1201).
 *
 * axe-core is injected via CDN so no additional npm dependency is required.
 * We check for violations at the "critical" and "serious" impact levels only
 * to avoid failing on known cosmetic issues. The spec logs a summary of any
 * violations found and fails the test if any critical/serious ones exist.
 *
 * Run with:
 *   npx playwright test e2e/axe-checks.spec.ts
 *
 * To skip on CI until a baseline is established, add --grep-invert @axe.
 */
import { test, expect } from '@playwright/test';

const AXE_CDN =
  'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.9.1/axe.min.js';

/** Impact levels that should block the build. */
const BLOCKING_IMPACTS = new Set(['critical', 'serious']);

type AxeViolation = {
  id: string;
  impact: string;
  description: string;
  nodes: unknown[];
};

async function runAxe(page: import('@playwright/test').Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ url: AXE_CDN });
  const violations = await page.evaluate<AxeViolation[]>(() =>
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).axe.run().then((r: { violations: AxeViolation[] }) => r.violations),
  );
  return violations;
}

function assertNoBlockingViolations(violations: AxeViolation[], route: string) {
  const blocking = violations.filter((v) => BLOCKING_IMPACTS.has(v.impact));
  if (blocking.length > 0) {
    const summary = blocking
      .map((v) => `  [${v.impact}] ${v.id}: ${v.description} (${v.nodes.length} node(s))`)
      .join('\n');
    throw new Error(`axe found ${blocking.length} critical/serious violation(s) on ${route}:\n${summary}`);
  }
}

test.describe('@axe Automated accessibility checks', () => {
  for (const route of ['/', '/bridge', '/onramp', '/cex', '/address-book', '/funding-schedules']) {
    test(`@axe ${route} has no critical/serious axe violations`, async ({ page }) => {
      await page.goto(route);
      // Let the page settle
      await page.waitForLoadState('networkidle').catch(() => {});
      const violations = await runAxe(page);
      assertNoBlockingViolations(violations, route);
    });
  }
});
