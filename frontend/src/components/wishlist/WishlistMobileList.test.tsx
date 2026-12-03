import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { MOBILE_PAGE_SIZE, WishlistMobileList } from "./WishlistMobileList";
import type { WishlistItem } from "../../types/wishlist";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => (o?.count !== undefined ? `${key}:${o.count}` : key),
  }),
}));

function item(n: number, extra: Partial<WishlistItem> = {}): WishlistItem {
  return { id: `id-${n}`, catalogTitle: `Game ${n}`, origin: { platform: "N64", region: "NTSC" }, ...extra } as WishlistItem;
}

const renderList = (items: WishlistItem[]) =>
  render(
    <MemoryRouter>
      <WishlistMobileList items={items} />
    </MemoryRouter>,
  );

describe("WishlistMobileList", () => {
  it("renders each entry as a link to its detail with platform and region", () => {
    renderList([item(1)]);
    const link = screen.getByRole("link", { name: /Game 1/ });
    expect(link).toHaveAttribute("href", "/wishlist/id-1");
    expect(link).toHaveTextContent("N64 · NTSC");
  });

  it("shows the lowest sighted price and the seeking state", () => {
    renderList([item(1, { lowestSighting: { price: 12.5, currency: "USD" } as WishlistItem["lowestSighting"] })]);
    expect(screen.getByText(/12/)).toBeInTheDocument();
    expect(screen.getByText("wishlist.mobile.seeking")).toBeInTheDocument();
  });

  it("marks an acquired entry as owned", () => {
    renderList([item(1, { isAcquired: true })]);
    expect(screen.getByText("wishlist.mobile.owned")).toBeInTheDocument();
  });

  it("paginates long lists with a show more button", async () => {
    const many = Array.from({ length: MOBILE_PAGE_SIZE + 5 }, (_, i) => item(i));
    renderList(many);
    expect(screen.getAllByRole("listitem")).toHaveLength(MOBILE_PAGE_SIZE);
    await userEvent.click(screen.getByRole("button", { name: "wishlist.mobile.showMore:5" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(MOBILE_PAGE_SIZE + 5);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderList([item(1), item(2)]);
    expect(await axe(container)).toHaveNoViolations();
  });
});
