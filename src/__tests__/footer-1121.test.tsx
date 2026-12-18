// @vitest-environment jsdom
import React, { act } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { createRoot, Root } from "react-dom/client";
import Footer from "@/components/footer";
import { setLocale } from "@/lib/i18n";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

describe("Footer resources and i18n (#1121)", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    setLocale("en");
  });

  const render = async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root?.render(<Footer />);
    });
  };

  it("links to the project repo and the current Stellar docs", async () => {
    await render();
    const hrefs = Array.from(container!.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain("https://github.com");
    expect(hrefs).not.toContain("https://soroban.stellar.org");
    expect(hrefs).toContain("https://developers.stellar.org/docs/build/smart-contracts");
    expect(hrefs.some((h) => h?.startsWith("https://github.com/") && h.length > 20)).toBe(true);
  });

  it("renders headings in Spanish after setLocale('es')", async () => {
    setLocale("es");
    await render();
    const headings = Array.from(container!.querySelectorAll("h3")).map((h) => h.textContent);
    expect(headings).toEqual(["Protocolo", "Recursos"]);
  });
});
