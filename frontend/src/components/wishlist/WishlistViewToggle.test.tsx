import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WishlistViewToggle } from "./WishlistViewToggle";
import { useWishlistViewMode, WISHLIST_VIEW_STORAGE_KEY } from "../../hooks/useWishlistViewMode";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function Harness() {
  const [mode, setMode] = useWishlistViewMode();
  return <WishlistViewToggle mode={mode} onChange={setMode} />;
}

describe("WishlistViewToggle", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to cards and remembers the list choice", async () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByRole("button", { name: "wishlist.view.cards" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "wishlist.view.list" }));
    expect(localStorage.getItem(WISHLIST_VIEW_STORAGE_KEY)).toBe("list");
    unmount();
    render(<Harness />);
    expect(screen.getByRole("button", { name: "wishlist.view.list" })).toHaveAttribute("aria-pressed", "true");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
