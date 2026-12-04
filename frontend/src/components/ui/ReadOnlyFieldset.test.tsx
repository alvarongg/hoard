import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { ReadOnlyFieldset } from "./ReadOnlyFieldset";

expect.extend(toHaveNoViolations);

const useAuthMock = vi.hoisted(() => vi.fn());
vi.mock("../../hooks/useAuth", () => ({ useAuth: useAuthMock }));

describe("ReadOnlyFieldset", () => {
  it("disables nested controls for viewers", () => {
    useAuthMock.mockReturnValue({ user: { role: "viewer" } });
    render(<ReadOnlyFieldset><button type="button">Delete</button></ReadOnlyFieldset>);
    expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  });

  it("leaves controls enabled for users and has no a11y violations", async () => {
    useAuthMock.mockReturnValue({ user: { role: "user" } });
    const { container } = render(<ReadOnlyFieldset><button type="button">Delete</button></ReadOnlyFieldset>);
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
  });
});
