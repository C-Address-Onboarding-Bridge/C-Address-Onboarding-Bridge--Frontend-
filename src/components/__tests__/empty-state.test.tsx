import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmptyState } from "../empty-state";

afterEach(cleanup);

describe("EmptyState (#1188)", () => {
  it("renders an accessible status region with the title", () => {
    render(<EmptyState title="Nothing here yet" />);
    expect(screen.getByRole("status")).toHaveTextContent("Nothing here yet");
  });

  it("renders a description when provided", () => {
    render(<EmptyState title="Nothing here yet" description="Add one to get started." />);
    expect(screen.getByText("Add one to get started.")).toBeInTheDocument();
  });

  it("renders and fires the primary action only when both actionLabel and onAction are given", async () => {
    const onAction = vi.fn();
    const user = userEvent.setup();
    render(<EmptyState title="Nothing here yet" actionLabel="Add one" onAction={onAction} />);
    await user.click(screen.getByRole("button", { name: "Add one" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it("renders no action button when actionLabel is given without onAction", () => {
    render(<EmptyState title="Nothing here yet" actionLabel="Add one" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
