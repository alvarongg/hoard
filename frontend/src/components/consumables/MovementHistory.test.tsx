import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { Consumable, StockMovement } from "../../types/consumable";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts && "name" in opts ? `${key} ${String(opts.name)}` : key),
    i18n: { language: "en" },
  }),
}));
const useMovements = vi.fn();
vi.mock("../../hooks/useConsumables", () => ({ useConsumableMovements: () => useMovements() }));

import { MovementHistory } from "./MovementHistory";

const ITEM = { id: "c1", name: "CR2032" } as Consumable;
const MOVES: StockMovement[] = [
  { id: "1", consumableId: "c1", kind: "out", delta: -2, quantityAfter: 3, reason: "Maintenance: battery", occurredOn: "2026-12-03", maintenanceId: "m1", createdAt: "" },
  { id: "2", consumableId: "c1", kind: "in", delta: 5, quantityAfter: 5, reason: "initial stock", occurredOn: "2026-12-01", maintenanceId: null, createdAt: "" },
];

describe("MovementHistory", () => {
  it("lists movements with signed changes and the balance", () => {
    useMovements.mockReturnValue({ data: MOVES, isLoading: false, isError: false });
    render(<MovementHistory consumable={ITEM} />);
    expect(screen.getByRole("table", { name: "consumables.historyTitle CR2032" })).toBeInTheDocument();
    expect(screen.getByText("-2")).toBeInTheDocument();
    expect(screen.getByText("+5")).toBeInTheDocument();
    expect(screen.getByText("(consumables.fromMaintenance)")).toBeInTheDocument();
  });

  it("shows a message when there are no movements", () => {
    useMovements.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(<MovementHistory consumable={ITEM} />);
    expect(screen.getByText("consumables.noMovements")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    useMovements.mockReturnValue({ data: MOVES, isLoading: false, isError: false });
    const { container } = render(<MovementHistory consumable={ITEM} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
