import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { ItemOriginChips } from "./ItemOriginChips";
import type { ItemOrigin } from "../../types/itemOrigin";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        "itemOrigin.label": "Item origin",
        "itemOrigin.category": "Category",
        "itemOrigin.platform": "Platform",
        "itemOrigin.catalog": "Catalog",
        "itemOrigin.region": "Region",
        "itemOrigin.language": "Language",
        "itemOrigin.year": "Year",
      })[key] ?? key,
  }),
}));

const OOT: ItemOrigin = {
  category: "Videojuegos",
  subCategory: "Nintendo 64",
  catalogId: "c1",
  catalogName: "Nintendo 64",
  platform: "Nintendo 64",
  region: "NA",
  language: "English",
  year: 1998,
};

describe("ItemOriginChips", () => {
  it("renders the category path, region, language and year as list items", () => {
    render(<ItemOriginChips origin={OOT} />);
    const items = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      "Category: Videojuegos › Nintendo 64",
      "Region: NA",
      "Language: English",
      "Year: 1998",
    ]);
  });

  it("does not repeat platform or catalog equal to the sub-category", () => {
    render(<ItemOriginChips origin={OOT} />);
    expect(screen.queryByText(/Platform:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Catalog:/)).not.toBeInTheDocument();
  });

  it("shows platform and catalog when they add information", () => {
    render(
      <ItemOriginChips
        origin={{ ...OOT, subCategory: "Juegos", platform: "Nintendo 64", catalogName: "No-Intro N64" }}
      />,
    );
    const group = screen.getByRole("group", { name: "Item origin" });
    expect(group).toHaveTextContent("Videojuegos › Juegos");
    expect(group).toHaveTextContent("Nintendo 64");
    expect(group).toHaveTextContent("No-Intro N64");
  });

  it("renders nothing without origin or with empty origin", () => {
    const { container, rerender } = render(<ItemOriginChips origin={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <ItemOriginChips
        origin={{ category: null, subCategory: null, catalogId: null, catalogName: null,
          platform: null, region: null, language: null, year: null }}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ItemOriginChips origin={OOT} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
