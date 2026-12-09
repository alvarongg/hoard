import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it } from "vitest";
import { PercentValue } from "./PercentValue";

expect.extend(toHaveNoViolations);

describe("PercentValue", () => {
  it("shows a signed percentage with an arrow and colour", () => {
    render(<PercentValue value="12.5" />);
    const el = screen.getByText(/12[.,]5/);
    expect(el.textContent).toMatch(/\+12[.,]5/);
    expect(el.className).toContain("text-success-fg");
  });

  it("marks losses with the down style", () => {
    render(<PercentValue value="-4" />);
    expect(screen.getByText(/4[.,]0/).className).toContain("text-danger-fg");
  });

  it("shows the placeholder instead of a fake -100% when unknown", () => {
    render(<PercentValue value={null} unavailable="--" />);
    expect(screen.getByText("--")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<PercentValue value="3" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
