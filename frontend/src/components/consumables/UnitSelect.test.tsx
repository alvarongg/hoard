import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { UnitSelect } from "./UnitSelect";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.defaultValue as string) ?? key,
    i18n: { language: "en" },
  }),
}));

function Harness({ initial = "u" }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <UnitSelect value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe("UnitSelect", () => {
  it("offers the common units grouped by family plus 'other'", () => {
    render(<Harness />);
    const select = screen.getByLabelText("consumables.unit");
    const values = within(select).getAllByRole("option").map((o) => o.getAttribute("value"));
    expect(values).toEqual(["u", "par", "caja", "paquete", "rollo", "mg", "g", "kg", "ml", "l", "mm", "cm", "m", "__custom__"]);
    expect(screen.getAllByRole("group").map((g) => g.getAttribute("label"))).toEqual([
      "consumables.unitGroups.count",
      "consumables.unitGroups.mass",
      "consumables.unitGroups.volume",
      "consumables.unitGroups.length",
      "consumables.categoryGroups.other",
    ]);
  });

  it("picks a unit, and accepts a free one through 'other...'", async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.unit"), "ml");
    expect(screen.getByTestId("value")).toHaveTextContent("ml");
    await userEvent.selectOptions(screen.getByLabelText("consumables.unit"), "__custom__");
    await userEvent.type(screen.getByLabelText("consumables.customUnitName"), "frasco");
    expect(screen.getByTestId("value")).toHaveTextContent("frasco");
  });

  it("keeps a legacy free-text unit editable", () => {
    render(<Harness initial="botella" />);
    expect(screen.getByLabelText("consumables.customUnitName")).toHaveValue("botella");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
