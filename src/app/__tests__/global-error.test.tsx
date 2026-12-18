import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import GlobalError from "../global-error";

// Rendering <html> inside a test container warns; that is expected here.
describe("global-error (#1160)", () => {
  it("renders without providers, shows a reference, and reports the error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = Object.assign(new Error("layout exploded"), { digest: "abc123" });
    render(<GlobalError error={err} reset={() => {}} />, {
      container: document.createElement("div"),
    });
    expect(screen.getByTestId("global-error-reference").textContent).toBe("abc123");
    expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
    expect(spy.mock.calls.some((c) => String(c[0]).includes("global-error:abc123"))).toBe(true);
    spy.mockRestore();
  });
});
