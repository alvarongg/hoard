import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { DangerZone } from "./DangerZone";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe("DangerZone", () => {
  it("asks for confirmation before deleting", async () => {
    const onDelete = vi.fn();
    render(<DangerZone onDelete={onDelete} />);
    await userEvent.click(screen.getByRole("button", { name: "itemPage.deleteCopy" }));
    expect(onDelete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "itemPage.deleteYes" }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("cancels the confirmation", async () => {
    const onDelete = vi.fn();
    render(<DangerZone onDelete={onDelete} />);
    await userEvent.click(screen.getByRole("button", { name: "itemPage.deleteCopy" }));
    await userEvent.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(screen.getByRole("button", { name: "itemPage.deleteCopy" })).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<DangerZone onDelete={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
