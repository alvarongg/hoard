import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { MaintenanceTypeCombo } from "./MaintenanceTypeCombo";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../../services/lookupApi", () => ({
  lookupApi: {
    values: vi.fn().mockResolvedValue([
      { value: "Cambio de pila", count: 2 },
      { value: "Cambiar correa", count: 1 },
    ]),
  },
}));

function Harness({ onValue }: { onValue: (v: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <MaintenanceTypeCombo value={value} onChange={(v) => { setValue(v); onValue(v); }} />
  );
}

describe("MaintenanceTypeCombo", () => {
  it("offers fixed suggestions and existing custom types without duplicating the legacy one", async () => {
    render(<Harness onValue={vi.fn()} />);
    await screen.findByRole("option", { name: "Cambiar correa" });
    expect(screen.getByRole("option", { name: "maintenance.types.battery_change" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Cambio de pila" })).not.toBeInTheDocument();
  });

  it("stores the stable key for a suggestion and typed text for Other", async () => {
    const onValue = vi.fn();
    render(<Harness onValue={onValue} />);
    await userEvent.selectOptions(screen.getByLabelText("maintenance.type"), "cleaning");
    expect(onValue).toHaveBeenLastCalledWith("cleaning");
    await userEvent.selectOptions(screen.getByLabelText("maintenance.type"), "__custom__");
    await userEvent.type(screen.getByLabelText("ui.comboBox.customName"), "Pulir");
    expect(onValue).toHaveBeenLastCalledWith("Pulir");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness onValue={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
