import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../../../types/item";
import { ItemHeader } from "./ItemHeader";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock("../../../hooks/useLocations", () => ({
  useLocationTree: () => ({ data: [] }),
}));

const TITLE = "Saint Seiya: Ougon Densetsu Kanketsu Hen";

const ITEM = {
  id: "i1",
  catalogTitle: TITLE,
  catalogName: "Famicom",
  condition: "good",
  locationId: null,
  primaryImagePath: null,
  catalogCoverImageUrl: null,
  catalogCoverFallbackUrl: null,
  origin: null,
} as unknown as CollectionItem;

function renderHeader() {
  return render(
    <MemoryRouter>
      <ItemHeader item={ITEM} message={null} />
    </MemoryRouter>,
  );
}

describe("ItemHeader", () => {
  it("clamps a long title to two lines with a smaller size on phones", () => {
    renderHeader();
    const heading = screen.getByRole("heading", { level: 1, name: TITLE });
    expect(heading).toHaveClass("line-clamp-2", "text-xl", "sm:text-2xl");
    expect(heading).toHaveAttribute("title", TITLE);
  });

  it("has no accessibility violations", async () => {
    const { container } = renderHeader();
    expect(await axe(container)).toHaveNoViolations();
  });
});
