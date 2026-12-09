import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { CategoryBadge } from "./CategoryBadge";
import { ConsumablesToolbar } from "./ConsumablesToolbar";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "count" in opts ? `${key}:${String(opts.count)}` : key,
  }),
}));

const FILTERS = { search: "", category: "", lowOnly: false, expiry: "" as const, sort: "name" as const };
const CATEGORIES = ["batteries", "button_cell", "tools", "my_custom"];
const COUNTS = { batteries: 2, tools: 3, my_custom: 1 };

function renderToolbar(onFilters = vi.fn()) {
  return render(
    <ConsumablesToolbar
      filters={FILTERS}
      categories={CATEGORIES}
      counts={COUNTS}
      view="cards"
      onFilters={onFilters}
      onView={vi.fn()}
    />,
  );
}

describe("ConsumablesToolbar", () => {
  it("shows the count next to each category and the total in the all option", () => {
    renderToolbar();
    const select = screen.getByLabelText("consumables.category");
    expect(within(select).getByRole("option", { name: /batteries \(2\)/ })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: /button_cell \(0\)/ })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "consumables.allCategoriesCount:6" })).toBeInTheDocument();
  });

  it("groups the categories and puts custom ones in the other group", () => {
    renderToolbar();
    const groups = screen.getAllByRole("group").filter((el) => el.tagName === "OPTGROUP");
    expect(groups.map((g) => g.getAttribute("label"))).toEqual([
      "consumables.categoryGroups.power",
      "consumables.categoryGroups.workshop",
      "consumables.categoryGroups.other",
    ]);
  });

  it("filters by the selected category", async () => {
    const onFilters = vi.fn();
    renderToolbar(onFilters);
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "tools");
    expect(onFilters).toHaveBeenCalledWith({ ...FILTERS, category: "tools" });
  });

  it("has no accessibility violations", async () => {
    const { container } = renderToolbar();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("CategoryBadge", () => {
  it("shows the translated name with an icon for built-in categories", () => {
    render(<CategoryBadge category="packaging" />);
    expect(screen.getByRole("status")).toHaveTextContent("consumables.categories.packaging");
    const icon = screen.getByRole("status").querySelector("svg");
    expect(icon).toHaveAttribute("aria-hidden", "true");
  });

  it("falls back to the raw text for custom categories", () => {
    render(<CategoryBadge category="my_custom" />);
    expect(screen.getByRole("status")).toHaveTextContent("consumables.categories.my_custom");
  });
});
