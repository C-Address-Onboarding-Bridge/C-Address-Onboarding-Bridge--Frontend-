// @vitest-environment jsdom
import React, { act } from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { ThemeProvider, useTheme, THEME_STORAGE_KEY } from "@/contexts/ThemeContext";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let osLight = false;
let listener: ((e: { matches: boolean }) => void) | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
  osLight = false;
  listener = null;
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn(() => ({
      get matches() {
        return osLight;
      },
      addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
        listener = cb;
      },
      removeEventListener: () => {},
    })),
  });
});

let api: ReturnType<typeof useTheme>;
function Probe() {
  api = useTheme();
  return <span data-testid="t">{api.theme}</span>;
}

describe("theme follows system again and syncs across tabs (#1119)", () => {
  it("useSystemTheme clears the key and follows later OS changes", () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    render(<ThemeProvider><Probe /></ThemeProvider>);
    osLight = true;
    act(() => api.useSystemTheme());
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    expect(api.theme).toBe("light");
    act(() => {
      osLight = false;
      listener?.({ matches: false });
    });
    expect(api.theme).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("a storage event from another tab switches the theme", () => {
    render(<ThemeProvider><Probe /></ThemeProvider>);
    act(() => {
      window.localStorage.setItem(THEME_STORAGE_KEY, "light");
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY, newValue: "light" }));
    });
    expect(api.theme).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
