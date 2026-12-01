import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../../types/item";
import { ItemCopiesGroup } from "./ItemCopiesGroup";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.n !== undefined ? `Copy ${String(opts.n)}` : opts?.count !== undefined ? `${key}:${String(opts.count)}` : key,
    i18n: { language: "en" },
  }),
}));

const make = (id: string, condition: CollectionItem["condition"]) =>
  ({
    id,
    collectionId: "c1",
    catalogItemId: "cat",
    condition,
    isAuthentic: true,
    purchasePrice: null,
    catalogTitle: "Tetris",
    partsSummary: { code: "cib", held: [], missing: [] },
  }) as unknown as CollectionItem;

function setup() {
  return render(
    <MemoryRouter>
      <ItemCopiesGroup items={[make("a", "good"), make("b", "mint")]} collectionId="c1" />
    </MemoryRouter>,
  );
}

describe("ItemCopiesGroup", () => {
  it("shows the x2 badge and a collapsed copy list", () => {
    setup();
    expect(screen.getByText("×2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "copies.show:2" })).toHaveAttribute("aria-expanded", "false");
  });

  it("expands to link every copy to its own page", async () => {
    setup();
    await userEvent.click(screen.getByRole("button", { name: "copies.show:2" }));
    expect(screen.getByRole("button", { name: "copies.hide" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("link", { name: "Copy 2" })).toHaveAttribute("href", "/collections/c1/items/b");
  });

  it("has no accessibility violations", async () => {
    const { container } = setup();
    await userEvent.click(screen.getByRole("button", { name: "copies.show:2" }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
