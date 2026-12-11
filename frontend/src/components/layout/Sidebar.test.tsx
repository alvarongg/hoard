import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { SIDEBAR_COLLAPSED_KEY } from "./useSidebarState";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const auth = vi.hoisted(() => ({ role: "viewer" as string }));
vi.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: { role: auth.role, username: "u" } }) }));

const renderSidebar = (path = "/stats") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar />
    </MemoryRouter>,
  );

describe("Sidebar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    auth.role = "viewer";
    window.innerWidth = 1920;
  });

  it("opens only the group with the active route", () => {
    renderSidebar("/stats");
    expect(screen.getByRole("button", { name: "navigation.groups.overview" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "navigation.groups.care" })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("link", { name: "navigation.stats" })).toHaveAttribute("aria-current", "page");
  });

  it("toggles a group and persists the open state", async () => {
    renderSidebar("/stats");
    await userEvent.click(screen.getByRole("button", { name: "navigation.groups.care" }));
    expect(screen.getByRole("button", { name: "navigation.groups.care" })).toHaveAttribute("aria-expanded", "true");
    expect(window.localStorage.getItem("hoard.sidebar.groups")).toContain("care");
  });

  it("hides Users for non-admins and shows it for admins", () => {
    const { unmount } = renderSidebar("/settings");
    expect(screen.queryByRole("link", { name: "navigation.users" })).not.toBeInTheDocument();
    unmount();
    auth.role = "admin";
    renderSidebar("/settings");
    expect(screen.getByRole("link", { name: "navigation.users" })).toBeInTheDocument();
  });

  it("collapses to a rail, persists the choice and opens a flyout", async () => {
    renderSidebar("/stats");
    await userEvent.click(screen.getByRole("button", { name: "navigation.collapse" }));
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "navigation.groups.collection" }));
    expect(screen.getByRole("link", { name: "navigation.audits" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("link", { name: "navigation.audits" })).not.toBeInTheDocument();
  });

  it("defaults to the rail below 1280px unless the user chose otherwise", () => {
    window.innerWidth = 1100;
    const { container, unmount } = renderSidebar();
    expect(container.querySelector("aside")).toHaveAttribute("data-collapsed", "true");
    unmount();
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "false");
    const second = renderSidebar();
    expect(second.container.querySelector("aside")).toHaveAttribute("data-collapsed", "false");
  });

  it("has no accessibility violations expanded or as a rail", async () => {
    const { container, unmount } = renderSidebar();
    expect(await axe(container)).toHaveNoViolations();
    unmount();
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "true");
    const rail = renderSidebar();
    expect(await axe(rail.container)).toHaveNoViolations();
  });
});
