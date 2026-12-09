import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { useState } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Consumable } from "../../types/consumable";
import type { MaintenanceMaterial, MaterialInput } from "../../types/maintenance";

expect.extend(toHaveNoViolations);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ||= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ||= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts ? `${key} ${JSON.stringify(opts)}` : key),
    i18n: { language: "en" },
  }),
}));

const CONSUMABLES: Consumable[] = ["a", "b"].map((id, i) => ({
  id, name: id === "a" ? "CR2032" : "Alcohol", category: "other", unit: "u", quantity: i === 0 ? 3 : 10,
  minStock: 0, consumesOnUse: true, expiresOn: null, expiryWarnDays: 30, expiryStatus: "none", daysToExpiry: null,
  locationId: null, locationPath: null, notes: null, hasPhoto: false,
  isLow: false, isOut: false, createdAt: "", updatedAt: "",
}));
vi.mock("../../hooks/useConsumables", () => ({ useConsumables: () => ({ data: CONSUMABLES }) }));

import { CompleteMaintenanceButton } from "./CompleteMaintenanceButton";
import { MaterialsList } from "./MaterialsList";
import { MaterialsPicker } from "./MaterialsPicker";

const MATERIAL: MaintenanceMaterial = {
  consumableId: "a", name: "CR2032", unit: "u", quantity: 2, available: 1, shortage: true, consumableDeleted: false,
};

function Harness({ initial = [] as MaterialInput[] }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <MaterialsPicker value={value} onChange={setValue} />
      <output data-testid="value">{JSON.stringify(value)}</output>
    </>
  );
}

describe("MaterialsPicker", () => {
  it("adds a material with quantity 1 and removes it again", async () => {
    render(<Harness />);
    expect(screen.getByText("maintenance.materials.none")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.materials.add" }));
    expect(screen.getByTestId("value")).toHaveTextContent('[{"consumableId":"a","quantity":1,"unit":"u"}]');
    await userEvent.click(screen.getByRole("button", { name: /maintenance\.materials\.remove/ }));
    expect(screen.getByTestId("value")).toHaveTextContent("[]");
  });

  it("warns when the quantity exceeds the current stock", async () => {
    render(<Harness initial={[{ consumableId: "a", quantity: 1 }]} />);
    const quantity = screen.getByLabelText("maintenance.materials.quantity");
    await userEvent.clear(quantity);
    await userEvent.type(quantity, "5");
    expect(screen.getByRole("alert")).toHaveTextContent("maintenance.materials.shortage");
  });

  it("does not offer a consumable that is already used", async () => {
    render(<Harness initial={[{ consumableId: "a", quantity: 1 }]} />);
    await userEvent.click(screen.getByRole("button", { name: "maintenance.materials.add" }));
    expect(screen.getByTestId("value")).toHaveTextContent('"consumableId":"b"');
    expect(screen.getByRole("button", { name: "maintenance.materials.add" })).toBeDisabled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness initial={[{ consumableId: "a", quantity: 1 }]} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MaterialsList", () => {
  it("shows quantities, a shortage badge and deleted consumables", () => {
    render(
      <MaterialsList
        materials={[MATERIAL, { ...MATERIAL, consumableId: null, name: "Old", shortage: false, consumableDeleted: true, available: null }]}
      />,
    );
    expect(screen.getByText(/CR2032 × 2 u/)).toBeInTheDocument();
    expect(screen.getByText(/maintenance\.materials\.short/)).toBeInTheDocument();
    expect(screen.getByText("maintenance.materials.deleted")).toBeInTheDocument();
  });

  it("renders nothing without materials", () => {
    const { container } = render(<MaterialsList materials={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("CompleteMaintenanceButton", () => {
  const onComplete = vi.fn();
  beforeEach(() => onComplete.mockClear());

  it("completes straight away when the task has no materials", async () => {
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[]} label="Done" onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).toHaveBeenCalledWith("m1");
  });

  it("asks before deducting and sends deductStock true on confirm", async () => {
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[MATERIAL]} label="Done" onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.materials.deductYes" }));
    expect(onComplete).toHaveBeenCalledWith({ id: "m1", deductStock: true });
  });

  it("can complete without deducting", async () => {
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[MATERIAL]} label="Done" onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await userEvent.click(screen.getByRole("button", { name: "maintenance.materials.deductNo" }));
    expect(onComplete).toHaveBeenCalledWith({ id: "m1", deductStock: false });
  });

  it("does not ask again when the stock was already deducted", async () => {
    render(
      <CompleteMaintenanceButton scheduleId="m1" materials={[MATERIAL]} stockDeductedAt="2026-12-03T10:00:00" label="Done" onComplete={onComplete} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).toHaveBeenCalledWith("m1");
  });

  it("cancelling the question completes nothing", async () => {
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[MATERIAL]} label="Done" onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    await userEvent.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(onComplete).not.toHaveBeenCalled();
  });
});
