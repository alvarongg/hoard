import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WishlistCard } from "./WishlistCard";
import { PhotoGallery } from "../catalog/PhotoGallery";
import type { WishlistItem } from "../../types/wishlist";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.count !== undefined ? `${key}:${String(opts.count)}` : key,
  }),
}));

const item = {
  id: "w1", collectionId: "c1", catalogItemId: "ci1", catalogId: "cat1", catalogTitle: "Zelda II",
  priority: 3, urgency: "medium", isActive: true, isAcquired: false, mustBeComplete: false,
  maxPrice: null, currency: "USD", pendingImages: 2,
} as unknown as WishlistItem;

const renderCard = (over: Partial<WishlistItem> = {}) =>
  render(
    <MemoryRouter>
      <WishlistCard item={{ ...item, ...over }} onEdit={vi.fn()} onDelete={vi.fn()} onView={vi.fn()} />
    </MemoryRouter>,
  );

describe("WishlistCard pending images", () => {
  it("warns about pictures to classify and links to the catalog item", () => {
    renderCard();
    const link = screen.getByRole("link", { name: "wishlist.pendingImages:2" });
    expect(link).toHaveAttribute("href", "/catalogs/cat1/items/ci1");
  });

  it("shows no warning when nothing is pending", () => {
    renderCard({ pendingImages: 0 });
    expect(screen.queryByText(/wishlist.pendingImages/)).not.toBeInTheDocument();
  });

  it("has no accessibility violations with the warning", async () => {
    const { container } = renderCard();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PhotoGallery", () => {
  it("never shows unclassified pictures", () => {
    render(
      <PhotoGallery
        images={[
          { url: "/a.webp", type: "box_front", manual: true, localUrl: "/a.webp" },
          { url: "/u.webp", type: "unassigned", manual: true, localUrl: "/u.webp" },
        ]}
        coverUrl={null}
        coverLocalUrl={null}
        title="Zelda II"
      />,
    );
    expect(screen.queryByRole("button", { name: /unassigned/ })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("img").every((i) => i.getAttribute("src") !== "/u.webp")).toBe(true);
  });
});
