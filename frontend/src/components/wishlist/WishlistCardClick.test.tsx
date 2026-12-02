import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { WishlistCard } from "./WishlistCard";
import type { WishlistItem } from "../../types/wishlist";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const item: WishlistItem = {
  id: "item-1",
  collectionId: "c",
  catalogItemId: "ci",
  catalogTitle: "Zelda",
  priority: 3,
  urgency: "medium",
  maxPrice: null,
  currency: "USD",
  desiredCondition: null,
  desiredConditionMin: null,
  mustBeComplete: false,
  desiredCompletenessDescription: null,
  specificVariantRequired: false,
  variantDescription: null,
  notes: "Looking for a boxed copy",
  searchNotes: null,
  tags: null,
  isActive: true,
  isAcquired: false,
  acquiredDate: null,
  acquiredCollectionItemId: null,
  createdAt: "2026-12-01T00:00:00",
  updatedAt: "2026-12-01T00:00:00",
};

function setup() {
  const handlers = { onEdit: vi.fn(), onDelete: vi.fn(), onView: vi.fn() };
  render(<WishlistCard item={item} {...handlers} />, { wrapper: MemoryRouter });
  return handlers;
}

describe("WishlistCard whole-card click", () => {
  it("opens the item when clicking an empty part of the card", async () => {
    const { onView } = setup();
    await userEvent.click(screen.getByText("Looking for a boxed copy"));
    expect(onView).toHaveBeenCalledWith("item-1");
  });

  it("does not open the item when using edit or delete", async () => {
    const { onView, onEdit, onDelete } = setup();
    await userEvent.click(screen.getByRole("button", { name: "wishlist.edit" }));
    await userEvent.click(screen.getByRole("button", { name: "wishlist.delete" }));
    expect(onEdit).toHaveBeenCalledWith("item-1");
    expect(onDelete).toHaveBeenCalledWith("item-1");
    expect(onView).not.toHaveBeenCalled();
  });

  it("has the title as a real link to the detail page", () => {
    setup();
    expect(screen.getByRole("link", { name: "Zelda" })).toHaveAttribute("href", "/wishlist/item-1");
  });
});
