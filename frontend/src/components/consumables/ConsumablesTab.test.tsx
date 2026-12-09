import { StrictMode } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
  consumesOnUse: true, expiresOn: null, expiryWarnDays: 30, expiryStatus: "none", daysToExpiry: null,
  locationId: null, locationPath: null, notes: null, hasPhoto: false, isLow: true, isOut: false,
  createdAt: "", updatedAt: "",
};
const mutation = () => ({ mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as Error | null });
const mutations = {
  create: mutation(),
  update: mutation(),
  remove: mutation(),
  addMovement: mutation(),
  setPhoto: mutation(),
};
const listState = { data: [ITEM] as Consumable[], isLoading: false, error: null as Error | null, refetch: vi.fn() };
const useConsumablesMock = vi.fn();
vi.mock("../../hooks/useConsumables", () => ({
  useConsumables: (filters: unknown) => useConsumablesMock(filters),
  useConsumableSummary: () => ({ data: { total: 1, lowCount: 1, outCount: 0, low: [ITEM] } }),
  useConsumableCategoryStats: () => ({
    data: { categories: ["batteries", "other"], counts: { batteries: 2 } },
  }),
}));

import { ConsumablesTab } from "./ConsumablesTab";

beforeEach(() => {
  vi.clearAllMocks();
  for (const m of Object.values(mutations)) m.error = null;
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
    expect(useConsumablesMock).toHaveBeenLastCalledWith({ expiry: "", sort: "name", search: "cr", category: "batteries", lowOnly: true });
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

describe("ConsumablesTab in the real browser lifecycle", () => {
  // jsdom's dialog does not queue the async `close` event a real browser fires after
  // close(). That event, combined with StrictMode's mount -> unmount -> mount of effects,
  // made the "add" dialog vanish right after opening (production dev server bug).
  const realShowModal = HTMLDialogElement.prototype.showModal;
  const realClose = HTMLDialogElement.prototype.close;
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      if (!this.hasAttribute("open")) return;
      this.removeAttribute("open");
      setTimeout(() => this.dispatchEvent(new Event("close")), 0);
    };
  });
  afterAll(() => {
    HTMLDialogElement.prototype.showModal = realShowModal;
    HTMLDialogElement.prototype.close = realClose;
  });

  const renderStrict = () =>
    render(
      <StrictMode>
        <ConsumablesTab />
      </StrictMode>,
    );

  it("keeps the add dialog open after the click and posts the new consumable", async () => {
    renderStrict();
    await userEvent.click(screen.getByRole("button", { name: "consumables.add" }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("open");
    await userEvent.type(within(dialog).getByLabelText("consumables.name"), "ZZ test");
    await userEvent.click(within(dialog).getByRole("button", { name: "common.save" }));
    expect(mutations.create.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ name: "ZZ test" }),
      expect.anything(),
    );
  });

  it("still closes the dialog on Cancel", async () => {
    renderStrict();
    await userEvent.click(screen.getByRole("button", { name: "consumables.add" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "common.cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows the server error when creating fails", async () => {
    mutations.create.error = new Error("Server said no");
    renderStrict();
    await userEvent.click(screen.getByRole("button", { name: "consumables.add" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("alert")).toHaveTextContent("errors.actionFailed");
  });

  it("shows the server error when deleting fails", async () => {
    mutations.remove.error = new Error("Cannot delete");
    renderStrict();
    await userEvent.click(screen.getByRole("button", { name: "consumables.deleteFor CR2032" }));
    expect(within(await screen.findByRole("dialog")).getByRole("alert")).toHaveTextContent("errors.actionFailed");
  });
});
