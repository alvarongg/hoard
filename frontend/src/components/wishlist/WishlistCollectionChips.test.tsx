import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { WishlistCollectionChips } from "./WishlistCollectionChips";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => (key === "wishlist.collections.label" ? "Target collections" : key) }),
}));

const collections = [
  { id: "a", name: "N64" },
  { id: "b", name: "Zelda" },
];

describe("WishlistCollectionChips", () => {
  it("renders one link chip per target collection", () => {
    render(<MemoryRouter><WishlistCollectionChips collections={collections} /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "N64" })).toHaveAttribute("href", "/collections/a");
    expect(screen.getByRole("link", { name: "Zelda" })).toHaveAttribute("href", "/collections/b");
  });

  it("renders nothing without collections", () => {
    const { container } = render(<MemoryRouter><WishlistCollectionChips collections={[]} /></MemoryRouter>);
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<MemoryRouter><WishlistCollectionChips collections={collections} /></MemoryRouter>);
    expect(await axe(container)).toHaveNoViolations();
  });
});
