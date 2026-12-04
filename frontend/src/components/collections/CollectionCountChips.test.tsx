import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { CollectionCountChips } from "./CollectionCountChips";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      key === "collections.counts.items"
        ? `${opts?.count} items in the collection`
        : key === "collections.counts.wishlist"
          ? `${opts?.count} wishlist entries`
          : key,
  }),
}));

function renderChips(items = 12, wishlist = 3) {
  return render(
    <MemoryRouter>
      <CollectionCountChips collectionId="c1" itemCount={items} wishlistCount={wishlist} />
    </MemoryRouter>,
  );
}

describe("CollectionCountChips", () => {
  it("exposes accessible names with the counts", () => {
    renderChips();
    expect(screen.getByRole("link", { name: "12 items in the collection" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "3 wishlist entries" })).toBeInTheDocument();
  });

  it("links items to the collection and wishlist to its section", () => {
    renderChips();
    expect(screen.getByRole("link", { name: /items in the collection/ })).toHaveAttribute(
      "href",
      "/collections/c1",
    );
    expect(screen.getByRole("link", { name: /wishlist entries/ })).toHaveAttribute(
      "href",
      "/collections/c1#collection-wishlist",
    );
  });

  it("renders zero counts", () => {
    renderChips(0, 0);
    expect(screen.getByRole("link", { name: "0 items in the collection" })).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderChips();
    expect(await axe(container)).toHaveNoViolations();
  });
});
