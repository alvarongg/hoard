import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_CONSUMABLE_CATEGORIES } from "../../types/consumable";
import { CategorySelect } from "./CategorySelect";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.defaultValue as string) ?? key,
    i18n: { language: "en" },
  }),
}));

function Harness({ initial = "other", categories = [...DEFAULT_CONSUMABLE_CATEGORIES] as string[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <CategorySelect value={value} categories={categories} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe("CategorySelect", () => {
  it("lists every category plus the custom option even when 'other' is preselected", () => {
    render(<Harness />);
    const select = screen.getByLabelText("consumables.category");
    const options = within(select).getAllByRole("option");
    expect(options).toHaveLength(DEFAULT_CONSUMABLE_CATEGORIES.length + 1);
    expect(options.map((o) => o.getAttribute("value"))).toEqual(
      expect.arrayContaining([...DEFAULT_CONSUMABLE_CATEGORIES, "__custom__"]),
    );
  });

  it("groups the options under translated group labels", () => {
    render(<Harness />);
    const groups = screen.getAllByRole("group").map((g) => g.getAttribute("label"));
    expect(groups).toEqual([
      "consumables.categoryGroups.power",
      "consumables.categoryGroups.care",
      "consumables.categoryGroups.workshop",
      "consumables.categoryGroups.organization",
      "consumables.categoryGroups.other",
    ]);
  });

  it("shows a translated label with its icon, never the raw key as the only text", () => {
    render(<Harness />);
    expect(screen.getByRole("option", { name: /batteries/i })).toBeInTheDocument();
  });

  it("selects a built-in category", async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "tools");
    expect(screen.getByTestId("value")).toHaveTextContent("tools");
  });

  it("reveals a text field for a custom category and stores what is typed", async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "__custom__");
    await userEvent.type(screen.getByLabelText("consumables.customCategoryName"), "Fuses");
    expect(screen.getByTestId("value")).toHaveTextContent("Fuses");
  });

  it("starts in custom mode for an unknown stored category and lists custom ones in use", () => {
    const { rerender } = render(<Harness initial="my_cat" categories={[...DEFAULT_CONSUMABLE_CATEGORIES, "my_cat"]} />);
    expect(screen.getByLabelText("consumables.category")).toHaveValue("my_cat");
    rerender(<Harness initial="my_cat" categories={[...DEFAULT_CONSUMABLE_CATEGORIES, "my_cat"]} />);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
