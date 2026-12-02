import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WishlistListView } from "./WishlistListView";
import { matchesSearch, sortWishlist } from "../../lib/wishlistList";
import type { WishlistItem } from "../../types/wishlist";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function item(over: Partial<WishlistItem> & { id: string }): WishlistItem {
  return {
    collectionId: "c1",
    catalogItemId: "ci",
    catalogTitle: "Zelda",
    desiredCondition: null,
    desiredConditionMin: null,
    mustBeComplete: false,
    desiredCompletenessDescription: null,
    maxPrice: 50,
    currency: "USD",
    specificVariantRequired: false,
    variantDescription: null,
    priority: 3,
    urgency: "medium",
    notes: null,
    searchNotes: null,
    tags: null,
    isActive: true,
    isAcquired: false,
    acquiredDate: null,
    acquiredCollectionItemId: null,
    createdAt: "2026-12-01T00:00:00",
    updatedAt: "2026-12-01T00:00:00",
    ...over,
  };
}

const ITEMS = [
  item({ id: "a", catalogTitle: "Zelda II", priority: 2, tags: ["nes"], collections: [{ id: "c1", name: "NES" }] }),
  item({
    id: "b",
    catalogTitle: "Mario",
    priority: 1,
    urgency: "critical",
    lastReadAt: "2026-12-02T12:00:00",
    bestOffer: {
      watchId: "w", price: "95000", currency: "ARS", stockStatus: "last_one", stockQuantity: 1,
      domain: "x.com", lastReadAt: "2026-12-02T12:00:00",
    },
  }),
];

function renderList(onSort = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={["/wishlist"]}>
      <Routes>
        <Route
          path="/wishlist"
          element={
            <WishlistListView
              items={ITEMS}
              sortKey="priority"
              sortDirection="asc"
              onSort={onSort}
              onEdit={vi.fn()}
              onDelete={vi.fn()}
            />
          }
        />
        <Route path="/wishlist/:id" element={<p>detail page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("WishlistListView", () => {
  it("shows the best price with stock and an em dash when there is no offer", () => {
    renderList();
    const rows = screen.getAllByRole("row") as HTMLElement[];
    expect(within(rows[2] as HTMLElement).getByText(/95[.,]000/)).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText("priceWatch.stock.withQuantity")).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getAllByText("—").length).toBeGreaterThan(0);
  });

  it("opens the item when clicking anywhere on the row", async () => {
    renderList();
    await userEvent.click(screen.getAllByRole("row")[1] as HTMLElement);
    expect(await screen.findByText("detail page")).toBeInTheDocument();
  });

  it("does not navigate when using the row buttons", async () => {
    const onEdit = vi.fn();
    render(
      <MemoryRouter>
        <WishlistListView items={ITEMS} sortKey="title" sortDirection="asc" onSort={vi.fn()} onEdit={onEdit} onDelete={vi.fn()} />
      </MemoryRouter>,
    );
    await userEvent.click(screen.getAllByRole("button", { name: /wishlist.edit/ })[0] as HTMLElement);
    expect(onEdit).toHaveBeenCalledWith("a");
  });

  it("title is a real link and headers sort", async () => {
    const onSort = vi.fn();
    renderList(onSort);
    expect(screen.getByRole("link", { name: "Zelda II" })).toHaveAttribute("href", "/wishlist/a");
    await userEvent.click(screen.getByRole("button", { name: /wishlist.list.maxPrice/ }));
    expect(onSort).toHaveBeenCalledWith("maxPrice");
    expect(screen.getByRole("columnheader", { name: /wishlist.list.priority/ })).toHaveAttribute("aria-sort", "ascending");
  });

  it("has no accessibility violations", async () => {
    const { container } = renderList();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("wishlist list helpers", () => {
  it("searches title, tags and notes with every word", () => {
    expect(matchesSearch(ITEMS[0] as WishlistItem, "zelda nes")).toBe(true);
    expect(matchesSearch(ITEMS[0] as WishlistItem, "mario")).toBe(false);
    expect(matchesSearch(ITEMS[0] as WishlistItem, "")).toBe(true);
  });

  it("sorts with empty values last in both directions", () => {
    expect(sortWishlist(ITEMS, "bestPrice", "asc").map((i) => i.id)).toEqual(["b", "a"]);
    expect(sortWishlist(ITEMS, "bestPrice", "desc").map((i) => i.id)).toEqual(["b", "a"]);
    expect(sortWishlist(ITEMS, "priority", "asc").map((i) => i.id)).toEqual(["b", "a"]);
    expect(sortWishlist(ITEMS, "urgency", "asc").map((i) => i.id)).toEqual(["b", "a"]);
    expect(sortWishlist(ITEMS, "title", "asc").map((i) => i.id)).toEqual(["b", "a"]);
  });
});
