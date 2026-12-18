import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BridgeError from "@/app/bridge/error";
import DashboardError from "@/app/dashboard/error";
import BridgeLoading from "@/app/bridge/loading";

vi.mock("@/lib/errors", () => ({ handleError: vi.fn() }));
vi.mock("@/lib/stellar", () => ({ toSafeErrorMessage: () => "safe message" }));

describe("route-level boundaries (#1159)", () => {
  it("shows bridge-specific recovery when the bridge route throws", () => {
    const reset = vi.fn();
    render(<BridgeError error={new Error("boom")} reset={reset} />);
    expect(screen.getByTestId("route-error-bridge")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /reload bridge/i }));
    expect(reset).toHaveBeenCalled();
    expect(screen.getByRole("link", { name: /go home/i }).getAttribute("href")).toBe("/");
  });

  it("shows dashboard-specific recovery when the dashboard route throws", () => {
    render(<DashboardError error={new Error("boom")} reset={vi.fn()} />);
    expect(screen.getByTestId("route-error-dashboard")).toBeTruthy();
    expect(screen.getByRole("link", { name: /open bridge/i }).getAttribute("href")).toBe("/bridge");
  });

  it("renders a labelled skeleton", () => {
    render(<BridgeLoading />);
    expect(screen.getByRole("status", { name: /loading bridge/i })).toBeTruthy();
  });
});
