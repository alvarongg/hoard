import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { Consumable } from "../../types/consumable";
import { ConsumableCard } from "./ConsumableCard";
import { ConsumableList } from "./ConsumableList";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "name" in opts ? `${key} ${String(opts.name)}` : key,
    i18n: { language: "en" },
  }),
}));

const BASE: Consumable = {
  id: "c1", name: "CR2032", category: "batteries", unit: "u", quantity: 2, minStock: 5,
  consumesOnUse: true, expiresOn: null, expiryWarnDays: 30, expiryStatus: "none", daysToExpiry: null,
  locationId: null, locationPath: "Office > Shelf", notes: "Coin cells", hasPhoto: false,
  isLow: true, isOut: false, createdAt: "2026-12-01T00:00:00", updatedAt: "2026-12-01T00:00:00",
};
const ACTIONS = { onMove: vi.fn(), onHistory: vi.fn(), onEdit: vi.fn(), onDelete: vi.fn() };

describe("ConsumableCard", () => {
  it("renders the name as a heading with its low-stock status", () => {
    render(<ConsumableCard consumable={BASE} {...ACTIONS} />);
    expect(screen.getByRole("heading", { name: "CR2032" })).toBeInTheDocument();
    expect(screen.getByText("consumables.status.low")).toBeInTheDocument();
    expect(screen.getByText("Office > Shelf")).toBeInTheDocument();
  });

  it("shows the out-of-stock status when empty", () => {
    render(<ConsumableCard consumable={{ ...BASE, quantity: 0, isOut: true }} {...ACTIONS} />);
    expect(screen.getByText("consumables.status.out")).toBeInTheDocument();
  });

  it("calls the handlers with the consumable", async () => {
    render(<ConsumableCard consumable={BASE} {...ACTIONS} />);
    await userEvent.click(screen.getByRole("button", { name: "consumables.moveFor CR2032" }));
    await userEvent.click(screen.getByRole("button", { name: "consumables.historyFor CR2032" }));
    await userEvent.click(screen.getByRole("button", { name: "consumables.editFor CR2032" }));
    await userEvent.click(screen.getByRole("button", { name: "consumables.deleteFor CR2032" }));
    for (const handler of Object.values(ACTIONS)) expect(handler).toHaveBeenCalledWith(BASE);
  });

  it("has no accessibility violations in card and list views", async () => {
    const items = [BASE, { ...BASE, id: "c2", name: "Alcohol", isLow: false }];
    const cards = render(<ConsumableList items={items} view="cards" label="Consumables" {...ACTIONS} />);
    expect(await axe(cards.container)).toHaveNoViolations();
    cards.unmount();
    const list = render(<ConsumableList items={items} view="list" label="Consumables" {...ACTIONS} />);
    expect(await axe(list.container)).toHaveNoViolations();
  });

  it("gives every card the full height of its grid row", () => {
    render(<ConsumableList items={[BASE]} view="cards" label="Consumables" {...ACTIONS} />);
    expect(screen.getByRole("article")).toHaveClass("h-full");
    expect(screen.getByRole("list", { name: "Consumables" })).toHaveClass("auto-rows-fr");
  });
});
