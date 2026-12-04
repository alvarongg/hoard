import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";

const canWrite = vi.hoisted(() => vi.fn());
vi.mock("../../hooks/useCanWrite", () => ({ useCanWrite: canWrite }));

import { ReadOnlyBanner } from "./ReadOnlyBanner";

expect.extend(toHaveNoViolations);

describe("ReadOnlyBanner", () => {
  it("shows a status notice for read-only accounts", () => {
    canWrite.mockReturnValue(false);
    render(<ReadOnlyBanner />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
  it("renders nothing when the user can write", () => {
    canWrite.mockReturnValue(true);
    const { container } = render(<ReadOnlyBanner />);
    expect(container).toBeEmptyDOMElement();
  });
  it("has no accessibility violations", async () => {
    canWrite.mockReturnValue(false);
    const { container } = render(<ReadOnlyBanner />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
