import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { CatalogResultGrid } from "./CatalogResultGrid";
import type { CatalogSearchCard } from "../../types/catalogSearch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

const card = (over: Partial<CatalogSearchCard>): CatalogSearchCard => ({
  id: "1", title: "Tetris", subtitle: null, catalogId: "c", catalogName: "Game Boy",
  kind: "videogame", brand: null, platform: "Game Boy", region: "NA", country: null,
  language: null, variation: null, releaseYear: null, coverUrl: null, coverLocalUrl: null,
  imageCount: 0, relatedItemsGroup: null, ...over,
});

function renderGrid(items: CatalogSearchCard[]) {
  return render(
    <MemoryRouter>
      <CatalogResultGrid items={items} />
    </MemoryRouter>,
  );
}

describe("CatalogResultGrid", () => {
  it("shows one chip per region of a grouped card", () => {
    renderGrid([
      card({
        variantCount: 3,
        variants: [
          { id: "1", region: "NA", country: null, language: null },
          { id: "2", region: "PAL", country: null, language: null },
          { id: "3", region: "JP", country: null, language: null },
        ],
      }),
    ]);
    for (const r of ["NA", "PAL", "JP"]) expect(screen.getByText(r)).toBeInTheDocument();
  });

  it("shows the plain region of an ungrouped card and has no a11y violations", async () => {
    const { container } = renderGrid([card({})]);
    expect(screen.getByText("NA")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
