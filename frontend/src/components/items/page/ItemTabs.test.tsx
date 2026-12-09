import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ItemTabs } from "./ItemTabs";
import { centeredScrollLeft } from "../../../lib/itemTabs";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

function Search() {
  return <p data-testid="search">{useLocation().search}</p>;
}

const PANELS = {
  general: <p>general body</p>,
  mantenimiento: <p>maintenance body</p>,
  prestamo: <p>loan body</p>,
  precios: <p>prices body</p>,
  historial: <p>history body</p>,
};

function renderTabs(url = "/x", counts = {}) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ItemTabs panels={PANELS} counts={counts} />
      <Search />
    </MemoryRouter>,
  );
}

describe("ItemTabs", () => {
  it("shows the general tab by default", () => {
    renderTabs();
    expect(screen.getByRole("tab", { name: "itemTabs.general" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("general body")).toBeInTheDocument();
  });

  it("scrolls the tab strip (not the page) so the active tab is centred on phones", () => {
    const spy = vi.fn();
    Element.prototype.scrollTo = spy as unknown as typeof Element.prototype.scrollTo;
    renderTabs("/x?tab=historial");
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ left: expect.any(Number) }));
  });

  it("keeps the tab strip on one scrollable row", () => {
    renderTabs("/x?tab=precios");
    const list = screen.getByRole("tablist");
    expect(list).toHaveClass("flex-nowrap", "overflow-x-auto");
    expect(list).not.toHaveClass("flex-wrap");
    expect(list.className).not.toContain("mask-image");
  });

  it("centres the active tab and clamps to the scrollable range", () => {
    const list = { clientWidth: 300, scrollWidth: 600 } as HTMLElement;
    const tab = (left: number) => ({ offsetLeft: left, offsetWidth: 100 }) as HTMLElement;
    expect(centeredScrollLeft(list, tab(350))).toBe(250);
    expect(centeredScrollLeft(list, tab(0))).toBe(0);
    expect(centeredScrollLeft(list, tab(550))).toBe(300);
  });

  it("opens the tab named in ?tab= and mounts only that panel", () => {
    renderTabs("/x?tab=precios");
    expect(screen.getByText("prices body")).toBeInTheDocument();
    expect(screen.queryByText("general body")).not.toBeInTheDocument();
  });

  it("ignores an unknown ?tab= value", () => {
    renderTabs("/x?tab=zzz");
    expect(screen.getByText("general body")).toBeInTheDocument();
  });

  it("writes the selected tab to the URL", async () => {
    renderTabs();
    await userEvent.click(screen.getByRole("tab", { name: "itemTabs.loan" }));
    expect(screen.getByTestId("search")).toHaveTextContent("?tab=prestamo");
    expect(screen.getByText("loan body")).toBeInTheDocument();
  });

  it("moves between tabs with the arrow keys", async () => {
    renderTabs();
    screen.getByRole("tab", { name: "itemTabs.general" }).focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "itemTabs.maintenance" })).toHaveFocus();
  });

  it("links each tab to its panel with aria-controls", () => {
    renderTabs();
    const tab = screen.getByRole("tab", { name: "itemTabs.general" });
    const panelId = tab.getAttribute("aria-controls");
    expect(panelId).toBeTruthy();
    expect(document.getElementById(panelId as string)).toHaveAttribute("role", "tabpanel");
  });

  it("shows a count badge only when the count is above zero", () => {
    renderTabs("/x", { mantenimiento: 3, prestamo: 0 });
    expect(screen.getByLabelText("itemTabs.count:3")).toHaveTextContent("3");
    expect(screen.queryByLabelText("itemTabs.count:0")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderTabs("/x", { mantenimiento: 2 });
    expect(await axe(container)).toHaveNoViolations();
  });
});
