import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { Button } from "./Button";
import { Button as ShadcnButton } from "./shadcn/button";

expect.extend(toHaveNoViolations);

const canWriteMock = vi.hoisted(() => vi.fn());
vi.mock("../../hooks/useCanWrite", () => ({ useCanWrite: canWriteMock }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("Button requiresWrite", () => {
  it("is disabled with an explanatory title for read-only accounts", () => {
    canWriteMock.mockReturnValue(false);
    render(<Button requiresWrite>Delete</Button>);
    const button = screen.getByRole("button", { name: "Delete" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("title", "readOnly.actionDisabled");
  });

  it("is enabled for accounts that can write", () => {
    canWriteMock.mockReturnValue(true);
    render(<Button requiresWrite>Delete</Button>);
    expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled();
  });

  it("ignores requiresWrite when not set, even for read-only accounts", () => {
    canWriteMock.mockReturnValue(false);
    render(<Button>Cancel</Button>);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  });

  it("disables the shadcn button for read-only accounts", () => {
    canWriteMock.mockReturnValue(false);
    render(<ShadcnButton requiresWrite>Save</ShadcnButton>);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("has no accessibility violations when disabled", async () => {
    canWriteMock.mockReturnValue(false);
    const { container } = render(<Button requiresWrite>Delete</Button>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
