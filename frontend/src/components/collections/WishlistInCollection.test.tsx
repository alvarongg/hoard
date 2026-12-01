import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { WishlistInCollection } from "./WishlistInCollection";

expect.extend(toHaveNoViolations);

const entries = [
  { id: "w1", catalogTitle: "Zelda", catalogCoverImageUrl: null },
  { id: "w2", catalogTitle: "Metroid", catalogCoverImageUrl: null },
];

vi.mock("../../hooks/useWishlist", () => ({
  useWishlist: () => ({ data: entries, create: { mutate: vi.fn(), isPending: false } }),
}));
vi.mock("../../hooks/useCollectionCatalogItems", () => ({
  useCollectionCatalogItems: () => ({ items: [], isLoading: false }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      key === "collectionWishlist.show"
        ? `Show wishlist (${opts?.count})`
        : ({
            "collectionWishlist.badge": "Wishlist",
            "collectionWishlist.add": "Add to wishlist",
            "collectionWishlist.title": "Collection wishlist",
            "collectionWishlist.addTitle": "Add to this collection's wishlist",
            "collectionWishlist.search": "Search",
            "collectionWishlist.choose": "Catalog item",
            "collectionWishlist.noMatches": "No results",
            "collectionWishlist.submit": "Add",
            "common.cancel": "Cancel",
            "common.loading": "Loading",
            "ui.close": "Close",
          } as Record<string, string>)[key] ?? key,
  }),
}));

function setup(query = "") {
  return render(
    <MemoryRouter>
      <WishlistInCollection collectionId="c1" query={query} />
    </MemoryRouter>,
  );
}

describe("WishlistInCollection", () => {
  it("renders each wishlist entry as a card with a Wishlist badge linking to the entry", () => {
    setup();
    const link = screen.getByRole("link", { name: /Zelda/ });
    expect(link).toHaveAttribute("href", "/wishlist/w1");
    expect(screen.getAllByText("Wishlist")).toHaveLength(2);
  });

  it("narrows the cards by the search text", () => {
    setup("metro");
    expect(screen.queryByRole("link", { name: /Zelda/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Metroid/ })).toBeInTheDocument();
  });

  it("hides the cards when the filter checkbox is cleared", async () => {
    setup();
    await userEvent.click(screen.getByRole("checkbox", { name: "Show wishlist (2)" }));
    expect(screen.queryByRole("link", { name: /Zelda/ })).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});
