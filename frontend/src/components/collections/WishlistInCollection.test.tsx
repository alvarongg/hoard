import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { WishlistInCollection } from "./WishlistInCollection";

expect.extend(toHaveNoViolations);

const entries: Array<Record<string, unknown>> = [
  {
    id: "w1",
    catalogTitle: "Zelda",
    catalogCoverImageUrl: "/uploads/catalog/93/93.webp",
    catalogCoverFallbackUrl: "https://raw.example/Zelda%20%28USA%29.png",
    origin: {
      category: "Videojuegos", subCategory: "NES", catalogId: "c", catalogName: "NES",
      platform: "NES", region: "NA", language: null, year: 1986,
    },
  },
  {
    id: "w2", catalogTitle: "Metroid", catalogCoverImageUrl: null,
    pricechartingReference: { price: 30, currency: "USD", condition: "loose", readAt: "2026-12-01", url: null },
  },
];
entries[0] = {
  ...entries[0],
  lowestSighting: {
    price: 42, currency: "USD", priceUsd: 42, currencyAssumed: false, condition: "used",
    completeness: "loose", stock: "in_stock", stockQuantity: null, watchId: "wt1",
    store: "Tienda B", domain: "tienda-b.example", url: "https://tienda-b.example/x",
    readAt: "2026-12-03T10:00:00", comparison: { pct: -12, verdict: "below" },
  },
};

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
            "itemOrigin.label": "Item origin",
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

  it("shows the category path and region of each wishlist card", () => {
    setup();
    const link = screen.getByRole("link", { name: /Zelda/ });
    expect(link).toHaveTextContent("Videojuegos › NES");
    expect(link).toHaveTextContent("NA");
  });

  it("shows the offline cover of the wishlist entry", () => {
    setup();
    expect(screen.getByRole("img", { name: "Zelda" })).toHaveAttribute(
      "src", "/uploads/catalog/93/93.webp",
    );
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

  it("shows the lowest sighting on a card and links its price to the wishlist entry", () => {
    setup();
    expect(screen.getByText("wishlist.lowest.title")).toBeInTheDocument();
    expect(screen.getByText(/Tienda B/)).toBeInTheDocument();
    const price = screen.getByRole("link", { name: /wishlist.lowest.viewWatch/ });
    expect(price).toHaveAttribute("href", "/wishlist/w1");
  });

  it("shows the PriceCharting reference when there are no sightings", () => {
    setup();
    expect(screen.getByAltText("wishlist.lowest.pcIconAlt")).toHaveAttribute(
      "src", "/pricecharting-favicon.svg",
    );
  });

  it("does not nest links inside the card", () => {
    const { container } = setup();
    expect(container.querySelectorAll("a a")).toHaveLength(0);
  });

  it("has no accessibility violations", async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});
