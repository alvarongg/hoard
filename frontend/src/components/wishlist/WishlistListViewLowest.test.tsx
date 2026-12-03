import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { WishlistListView } from "./WishlistListView";
import { WishlistCard } from "./WishlistCard";
import type { WishlistItem } from "../../types/wishlist";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const item = {
  id: "w1",
  collectionId: "c1",
  catalogItemId: "ci",
  catalogTitle: "Zelda",
  maxPrice: null,
  currency: "USD",
  priority: 3,
  urgency: "medium",
  isActive: true,
  isAcquired: false,
  mustBeComplete: false,
  desiredCondition: null,
  lowestSighting: {
    price: 42, currency: "USD", priceUsd: 42, currencyAssumed: false, condition: "used",
    completeness: "loose", stock: "in_stock", stockQuantity: null, watchId: "wt", store: "B",
    domain: "b.example", url: null, readAt: null, comparison: null,
  },
} as unknown as WishlistItem;

describe("lowest sighting in wishlist views", () => {
  it("shows it in the list row", () => {
    render(
      <MemoryRouter>
        <WishlistListView items={[item]} sortKey="title" sortDirection="asc" onSort={vi.fn()} onEdit={vi.fn()} onDelete={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("wishlist.lowest.title")).toBeInTheDocument();
  });

  it("shows it in the card", () => {
    render(
      <MemoryRouter>
        <WishlistCard item={item} onEdit={vi.fn()} onDelete={vi.fn()} onView={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText("wishlist.lowest.title")).toBeInTheDocument();
  });
});
