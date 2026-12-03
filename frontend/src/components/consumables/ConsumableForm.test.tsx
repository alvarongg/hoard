import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { ConsumableForm } from "./ConsumableForm";
import { MovementForm } from "./MovementForm";
import type { Consumable } from "../../types/consumable";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.defaultValue as string) ?? key,
    i18n: { language: "en" },
  }),
}));
vi.mock("./LocationSelect", () => ({
  LocationSelect: ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
    <label>
      location
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">none</option>
        <option value="loc1">Shelf</option>
      </select>
    </label>
  ),
}));

const EXISTING: Consumable = {
  id: "c1", name: "AA", category: "batteries", unit: "u", quantity: 4, minStock: 2,
  consumesOnUse: true, expiresOn: null, expiryWarnDays: 30, expiryStatus: "none", daysToExpiry: null,
  locationId: null, locationPath: null, notes: null, hasPhoto: true, isLow: false, isOut: false,
  createdAt: "", updatedAt: "",
};

describe("ConsumableForm", () => {
  it("requires a name", async () => {
    const onSubmit = vi.fn();
    render(<ConsumableForm categories={["batteries"]} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the new consumable with its initial quantity and a free category", async () => {
    const onSubmit = vi.fn();
    render(<ConsumableForm categories={["batteries", "adhesives"]} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("consumables.name"), "Glue");
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "adhesives");
    await userEvent.clear(screen.getByLabelText("consumables.initialQuantity"));
    await userEvent.type(screen.getByLabelText("consumables.initialQuantity"), "3");
    await userEvent.type(screen.getByLabelText("consumables.minStock"), "1");
    await userEvent.selectOptions(screen.getByLabelText("location"), "loc1");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Glue", category: "adhesives", quantity: 3, minStock: 1, locationId: "loc1" }),
    );
  });

  it("hides the quantity when editing and can remove the photo", async () => {
    const onSubmit = vi.fn();
    render(<ConsumableForm initialData={EXISTING} categories={[]} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(screen.queryByLabelText("consumables.initialQuantity")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "consumables.removePhoto" }));
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ photo: null }));
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ConsumableForm categories={["batteries"]} isLoading={false} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MovementForm", () => {
  it("submits an exit with quantity, reason and date", async () => {
    const onSubmit = vi.fn();
    render(<MovementForm consumable={{ ...EXISTING, unit: "kg" }} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.kind"), "out");
    await userEvent.type(screen.getByLabelText("consumables.quantity"), "1.5");
    await userEvent.type(screen.getByLabelText("consumables.reason"), "used");
    await userEvent.click(screen.getByRole("button", { name: "consumables.register" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ kind: "out", quantity: 1.5, reason: "used" }));
  });

  it("uses the new-level label for adjustments and accepts zero", async () => {
    const onSubmit = vi.fn();
    render(<MovementForm consumable={EXISTING} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.kind"), "adjust");
    await userEvent.type(screen.getByLabelText("consumables.newLevel"), "0");
    await userEvent.click(screen.getByRole("button", { name: "consumables.register" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ kind: "adjust", quantity: 0 }));
  });

  it("blocks a zero entry and shows the server error", async () => {
    const onSubmit = vi.fn();
    render(<MovementForm consumable={EXISTING} isLoading={false} serverError="Only 4 in stock" onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("consumables.quantity"), "0");
    expect(screen.getByRole("button", { name: "consumables.register" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Only 4 in stock");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<MovementForm consumable={EXISTING} isLoading={false} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
