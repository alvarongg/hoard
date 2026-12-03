import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Consumable } from "../../types/consumable";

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
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "name" in opts ? `${key} ${String(opts.name)}` : ((opts?.defaultValue as string) ?? key),
    i18n: { language: "en" },
  }),
}));
vi.mock("./LocationSelect", () => ({ LocationSelect: () => null }));
vi.mock("./MovementHistory", () => ({ MovementHistory: () => <p>history-body</p> }));

const ITEM: Consumable = {
  id: "c1", name: "CR2032", category: "batteries", unit: "u", quantity: 1, minStock: 3,
  locationId: null, locationPath: null, notes: null, hasPhoto: false, isLow: true, isOut: false,
  createdAt: "", updatedAt: "",
};
const mutations = {
  create: { mutate: vi.fn(), isPending: false },
  update: { mutate: vi.fn(), isPending: false },
  remove: { mutate: vi.fn(), isPending: false },
  addMovement: { mutate: vi.fn(), isPending: false },
  setPhoto: { mutate: vi.fn(), isPending: false },
};
const listState = { data: [ITEM] as Consumable[], isLoading: false, error: null as Error | null, refetch: vi.fn() };
const useConsumablesMock = vi.fn();
vi.mock("../../hooks/useConsumables", () => ({
  useConsumables: (filters: unknown) => useConsumablesMock(filters),
  useConsumableSummary: () => ({ data: { total: 1, lowCount: 1, outCount: 0, low: [ITEM] } }),
  useConsumableCategories: () => ({ data: ["batteries", "other"] }),
}));

import { ConsumablesTab } from "./ConsumablesTab";

beforeEach(() => {
  vi.clearAllMocks();
  listState.data = [ITEM];
  listState.error = null;
  useConsumablesMock.mockImplementation(() => ({ ...listState, ...mutations }));
});

describe("ConsumablesTab", () => {
  it("shows the summary and the consumables", () => {
    render(<ConsumablesTab />);
    expect(screen.getByRole("region", { name: "consumables.summaryTitle" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "CR2032" })).toBeInTheDocument();
  });

  it("shows the empty state", () => {
    listState.data = [];
    render(<ConsumablesTab />);
    expect(screen.getByText("consumables.empty")).toBeInTheDocument();
  });

  it("shows an error with retry", async () => {
    listState.error = new Error("boom");
    render(<ConsumablesTab />);
    await userEvent.click(screen.getByRole("button", { name: /retry|common\./i }));
    expect(listState.refetch).toHaveBeenCalled();
  });

  it("passes search, category and low-only filters to the query", async () => {
    render(<ConsumablesTab />);
    await userEvent.type(screen.getByLabelText("consumables.search"), "cr");
    await userEvent.selectOptions(screen.getByLabelText("consumables.category"), "batteries");
    await userEvent.click(screen.getByLabelText("consumables.lowOnly"));
    expect(useConsumablesMock).toHaveBeenLastCalledWith({ search: "cr", category: "batteries", lowOnly: true });
  });

  it("switches between card and list views", async () => {
    render(<ConsumablesTab />);
    expect(screen.getByRole("article")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "consumables.views.list" }));
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "consumables.listLabel" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("registers a movement from the dialog", async () => {
    render(<ConsumablesTab />);
    await userEvent.click(screen.getByRole("button", { name: "consumables.moveFor CR2032" }));
    await userEvent.type(screen.getByLabelText("consumables.quantity"), "4");
    await userEvent.click(screen.getByRole("button", { name: "consumables.register" }));
    expect(mutations.addMovement.mutate).toHaveBeenCalledWith(
      { id: "c1", data: expect.objectContaining({ kind: "in", quantity: 4 }) },
      expect.anything(),
    );
  });

  it("creates a consumable from the form", async () => {
    render(<ConsumablesTab />);
    await userEvent.click(screen.getByRole("button", { name: "consumables.add" }));
    await userEvent.type(screen.getByLabelText("consumables.name"), "Glue");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(mutations.create.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Glue", quantity: 0 }),
      expect.anything(),
    );
  });

  it("asks for confirmation before deleting", async () => {
    render(<ConsumablesTab />);
    await userEvent.click(screen.getByRole("button", { name: "consumables.deleteFor CR2032" }));
    expect(mutations.remove.mutate).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.delete" }));
    expect(mutations.remove.mutate).toHaveBeenCalledWith("c1", expect.anything());
  });

  it("opens the history dialog", async () => {
    render(<ConsumablesTab />);
    await userEvent.click(screen.getByRole("button", { name: "consumables.historyFor CR2032" }));
    expect(screen.getByText("history-body")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ConsumablesTab />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
