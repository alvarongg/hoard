import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { ItemCard } from "../components/items/ItemCard";
import { CardItem } from "../components/motion";
import { CARD_ACTION } from "./layout";
import type { CollectionItem } from "../types/item";

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const item = {
  id: "i1",
  catalogItemId: "c1",
  condition: "mint",
  purchasePrice: null,
  origin: null,
} as unknown as CollectionItem;

describe("card alignment", () => {
  it("ItemCard is a full-height column with a clamped title and bottom actions", () => {
    render(
      <MemoryRouter>
        <ItemCard item={item} catalogTitle="A very long title" onEdit={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByRole("article")).toHaveClass("h-full", "flex-col");
    expect(screen.getByRole("heading")).toHaveClass("line-clamp-2");
    expect(screen.getByRole("button").parentElement).toHaveClass("mt-auto");
    expect(screen.getByRole("button")).toHaveClass(...CARD_ACTION.primary.split(" ").slice(0, 3));
  });

  it("CardItem cells fill their grid row (plain and animated)", () => {
    const { container, rerender } = render(
      <CardItem index={0} count={100}>x</CardItem>,
    );
    expect(container.firstChild).toHaveClass("h-full");
    rerender(<CardItem index={0} count={3} className="extra">x</CardItem>);
    expect(container.firstChild).toHaveClass("h-full", "extra");
  });
});
