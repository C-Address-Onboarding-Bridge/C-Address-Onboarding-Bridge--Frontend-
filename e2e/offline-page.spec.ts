import { test, expect } from "@playwright/test";

test.describe("Offline page (#1156)", () => {
  test("serves the branded offline page for an uncached navigation", async ({ page, context }) => {
    await page.goto("/offline.html");
    await expect(page.getByRole("heading", { name: /you.re offline/i })).toBeVisible();

    // Offline fallback is only active with the service worker enabled
    // (NEXT_PUBLIC_ENABLE_SW=true); skip the network-disabled check otherwise.
    const hasSw = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) return false;
      const reg = await navigator.serviceWorker.getRegistration("/");
      return Boolean(reg);
    });
    test.skip(!hasSw, "service worker not registered in this environment");

    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await context.setOffline(true);
    await page.goto("/never-visited-route").catch(() => undefined);
    await expect(page.getByRole("heading", { name: /you.re offline/i })).toBeVisible();
  });
});
