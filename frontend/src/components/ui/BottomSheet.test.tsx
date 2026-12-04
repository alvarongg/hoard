import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { BottomSheet } from "./BottomSheet";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

describe("BottomSheet", () => {
  it("renders nothing when closed", () => {
    render(<BottomSheet isOpen={false} onClose={vi.fn()} title="Filters">x</BottomSheet>);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("moves focus to the close button and closes on Escape and on the close button", async () => {
    const onClose = vi.fn();
    render(<BottomSheet isOpen onClose={onClose} title="Filters"><p>body</p></BottomSheet>);
    expect(screen.getByRole("button", { name: "ui.close" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "ui.close" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<BottomSheet isOpen onClose={vi.fn()} title="Filters"><p>body</p></BottomSheet>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
