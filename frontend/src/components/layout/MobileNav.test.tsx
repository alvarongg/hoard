import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { MobileNav } from "./MobileNav";

vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: { role: "viewer", username: "u" } }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const renderNav = () =>
  render(
    <MemoryRouter initialEntries={["/wishlist"]}>
      <MobileNav />
    </MemoryRouter>,
  );

describe("MobileNav", () => {
  it("offers the four key shortcuts and a more button", () => {
    renderNav();
    const bar = screen.getByRole("navigation", { name: "navigation.quick" });
    for (const href of ["/wishlist", "/my-items", "/collections", "/scan"]) {
      expect(bar.querySelector(`a[href="${href}"]`)).not.toBeNull();
    }
    expect(screen.getByRole("button", { name: "navigation.more" })).toHaveAttribute("aria-expanded", "false");
  });

  it("opens the full navigation sheet and closes it with Escape", async () => {
    renderNav();
    await userEvent.click(screen.getByRole("button", { name: "navigation.more" }));
    expect(screen.getByRole("dialog", { name: "navigation.more" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "navigation.groups.system" }));
    expect(screen.getByRole("link", { name: "navigation.settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "navigation.catalogManagement" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderNav();
    expect(await axe(container)).toHaveNoViolations();
  });
});
