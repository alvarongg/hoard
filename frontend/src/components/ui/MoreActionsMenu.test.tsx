import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MoreActionsMenu } from "./MoreActionsMenu";

const phone = vi.hoisted(() => ({ value: false }));
vi.mock("../../hooks/useMediaQuery", () => ({ useIsPhone: () => phone.value }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("MoreActionsMenu", () => {
  beforeEach(() => {
    phone.value = false;
  });

  it("renders the actions inline outside phones", () => {
    render(<MoreActionsMenu><button type="button">Shelf</button></MoreActionsMenu>);
    expect(screen.getByRole("button", { name: "Shelf" })).toBeVisible();
    expect(screen.queryByText("ui.moreActions")).not.toBeInTheDocument();
  });

  it("collapses the actions behind a disclosure on phones", async () => {
    phone.value = true;
    render(<MoreActionsMenu><button type="button">Shelf</button></MoreActionsMenu>);
    expect(screen.getByText("ui.moreActions")).toBeInTheDocument();
    await userEvent.click(screen.getByText("ui.moreActions"));
    expect(screen.getByRole("button", { name: "Shelf" })).toBeVisible();
  });

  it("has no accessibility violations on phones", async () => {
    phone.value = true;
    const { container } = render(<MoreActionsMenu><a href="/x">Shelf</a></MoreActionsMenu>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
