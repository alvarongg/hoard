import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { Consumable, ConsumableSummary } from "../../types/consumable";
import { ConsumableCard } from "./ConsumableCard";
import { ConsumableForm } from "./ConsumableForm";
import { ConsumablesToolbar } from "./ConsumablesToolbar";
import { LowStockSummary } from "./LowStockSummary";
import { MovementForm } from "./MovementForm";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.defaultValue as string) ?? key,
    i18n: { language: "en" },
  }),
}));
vi.mock("./LocationSelect", () => ({ LocationSelect: () => null }));

const BASE: Consumable = {
  id: "c1", name: "Glue", category: "adhesives", unit: "ml", quantity: 100, minStock: 10,
  consumesOnUse: true, expiresOn: null, expiryWarnDays: 30, expiryStatus: "none", daysToExpiry: null,
  locationId: null, locationPath: null, notes: null, hasPhoto: false, isLow: false, isOut: false,
  createdAt: "", updatedAt: "",
};
const CATEGORIES = ["adhesives", "tools", "other"];
const ACTIONS = { onMove: vi.fn(), onHistory: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };

function renderForm(props: Partial<Parameters<typeof ConsumableForm>[0]> = {}) {
  const onSubmit = vi.fn();
  render(<ConsumableForm categories={CATEGORIES} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} {...props} />);
  return onSubmit;
}

describe("ConsumableForm v2", () => {
  it("is reusable by default only in the tools category", async () => {
    renderForm();
    const reusable = screen.getByRole("switch", { name: /consumables.reusable/ });
    expect(reusable).not.toBeChecked();
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "tools");
    expect(reusable).toBeChecked();
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "adhesives");
    expect(reusable).not.toBeChecked();
  });

  it("keeps a manual choice when the category changes afterwards", async () => {
    renderForm();
    const reusable = screen.getByRole("switch", { name: /consumables.reusable/ });
    await userEvent.click(reusable);
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "adhesives");
    expect(reusable).toBeChecked();
  });

  it("submits the flag, the expiry date, the warning days and a custom category/unit", async () => {
    const onSubmit = renderForm();
    await userEvent.type(screen.getByLabelText("consumables.name"), "Fuses");
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "__custom__");
    await userEvent.type(screen.getByLabelText("consumables.customCategoryName"), "Electrical");
    await userEvent.selectOptions(screen.getByLabelText("consumables.unit"), "g");
    await userEvent.type(screen.getByLabelText("consumables.expiresOn"), "2027-01-15");
    await userEvent.clear(screen.getByLabelText("consumables.expiryWarnDays"));
    await userEvent.type(screen.getByLabelText("consumables.expiryWarnDays"), "10");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        category: "Electrical", unit: "g", consumesOnUse: true, expiresOn: "2027-01-15", expiryWarnDays: 10,
      }),
    );
  });

  it("rejects an empty custom category", async () => {
    const onSubmit = renderForm();
    await userEvent.type(screen.getByLabelText("consumables.name"), "X");
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "__custom__");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("uses a whole-number step for counted units and decimals for measures", async () => {
    renderForm();
    expect(screen.getByLabelText("consumables.initialQuantity")).toHaveAttribute("step", "1");
    await userEvent.selectOptions(screen.getByLabelText("consumables.unit"), "l");
    expect(screen.getByLabelText("consumables.initialQuantity")).toHaveAttribute("step", "0.01");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ConsumableForm categories={CATEGORIES} isLoading={false} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MovementForm expiry", () => {
  it("sends the new expiry date when restocking", async () => {
    const onSubmit = vi.fn();
    render(<MovementForm consumable={BASE} isLoading={false} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("consumables.quantity"), "2.5");
    await userEvent.type(screen.getByLabelText("consumables.newExpiry"), "2028-02-01");
    await userEvent.click(screen.getByRole("button", { name: "consumables.register" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ kind: "in", quantity: 2.5, expiresOn: "2028-02-01" }));
  });

  it("hides the expiry field for exits", async () => {
    render(<MovementForm consumable={BASE} isLoading={false} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.kind"), "out");
    expect(screen.queryByLabelText("consumables.newExpiry")).not.toBeInTheDocument();
  });
});

describe("ConsumableCard badges", () => {
  it("shows the reusable and expiry badges", () => {
    render(
      <ConsumableCard
        consumable={{ ...BASE, consumesOnUse: false, expiresOn: "2026-12-01", expiryStatus: "expired", daysToExpiry: -2 }}
        {...ACTIONS}
      />,
    );
    expect(screen.getByText("consumables.reusableBadge")).toBeInTheDocument();
    expect(screen.getByText("consumables.expiry.expired")).toBeInTheDocument();
  });
});

describe("ConsumablesToolbar expiry controls", () => {
  const FILTERS = { search: "", category: "", lowOnly: false, expiry: "" as const, sort: "name" as const };

  it("filters by expiry and sorts by expiry", async () => {
    const onFilters = vi.fn();
    render(<ConsumablesToolbar filters={FILTERS} categories={CATEGORIES} view="cards" onFilters={onFilters} onView={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("consumables.expiryFilter"), "expired");
    expect(onFilters).toHaveBeenLastCalledWith({ ...FILTERS, expiry: "expired" });
    await userEvent.selectOptions(screen.getByLabelText("consumables.sortBy"), "expiry");
    expect(onFilters).toHaveBeenLastCalledWith({ ...FILTERS, sort: "expiry" });
  });
});

describe("LowStockSummary expiry counters", () => {
  it("shows expired and expiring counts next to the low stock ones", async () => {
    const summary: ConsumableSummary = { total: 5, lowCount: 1, outCount: 0, expiredCount: 2, expiringCount: 3, low: [] };
    const { container } = render(<LowStockSummary summary={summary} />);
    expect(screen.getByText("consumables.expiredCount").nextSibling).toHaveTextContent("2");
    expect(screen.getByText("consumables.expiringCount").nextSibling).toHaveTextContent("3");
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("LowStockSummary counter tones", () => {
  const tile = (label: string) => screen.getByText(label).parentElement as HTMLElement;

  it("keeps zero counters neutral and highlights only the ones above zero", () => {
    const summary: ConsumableSummary = { total: 4, lowCount: 0, outCount: 0, expiredCount: 0, expiringCount: 2, low: [] };
    render(<LowStockSummary summary={summary} />);
    for (const key of ["lowCount", "outCount", "expiredCount"]) {
      expect(tile(`consumables.${key}`).className).not.toMatch(/warning|danger/);
    }
    expect(tile("consumables.expiringCount").className).toMatch(/warning-soft/);
  });

  it("makes the last counter span both columns on phones so it is not orphaned", () => {
    const summary: ConsumableSummary = { total: 1, lowCount: 0, outCount: 0, expiredCount: 1, expiringCount: 0, low: [] };
    render(<LowStockSummary summary={summary} />);
    expect(tile("consumables.expiredCount").className).toContain("col-span-2");
    expect(tile("consumables.expiredCount").className).toMatch(/danger-soft/);
  });
});

describe("ConsumablesToolbar phone layout", () => {
  it("lets search and category fill the full width", () => {
    const filters = { search: "", category: "", lowOnly: false, expiry: "" as const, sort: "name" as const };
    render(<ConsumablesToolbar filters={filters} categories={CATEGORIES} view="cards" onFilters={vi.fn()} onView={vi.fn()} />);
    for (const label of ["consumables.search", "consumables.category"]) {
      expect(screen.getByLabelText(label).closest("div.col-span-2")).not.toBeNull();
    }
  });
});
