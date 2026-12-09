import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key}:${JSON.stringify(opts)}` : key,
    i18n: { language: "en" },
  }),
}));

const complete = { mutate: vi.fn() };
const mockPlanner = vi.fn();
vi.mock("../hooks/useMaintenancePlanner", () => ({
  useMaintenancePlanner: (range: unknown) => mockPlanner(range),
}));

const mockExpiries = vi.fn();
vi.mock("../hooks/useConsumables", () => ({
  useExpiryEvents: (start?: string, end?: string) => mockExpiries(start, end),
}));

import { MaintenancePage } from "./MaintenancePage";

const today = new Date();
const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-15`;
const ENTRY = {
  id: "m1",
  collectionItemId: "i1",
  collectionId: "c1",
  itemTitle: "Zelda",
  maintenanceType: "battery",
  dueDate: iso,
  intervalDays: 365,
  isDone: false,
  isOverdue: false,
  daysUntilDue: 4,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <MaintenancePage />
    </MemoryRouter>,
  );
}

describe("MaintenancePage", () => {
  beforeEach(() => mockExpiries.mockReturnValue({ data: [] }));

  it("lists pending maintenance and marks one done", async () => {
    mockPlanner.mockReturnValue({ data: [ENTRY], isLoading: false, isError: false, complete });
    renderPage();
    expect(mockPlanner).toHaveBeenCalledWith({ state: "pending" });
    await userEvent.click(screen.getByRole("button", { name: /maintenance\.markDoneFor/ }));
    expect(complete.mutate).toHaveBeenCalledWith("m1");
  });

  it("shows the entry on its day in the calendar view and requests the month range", async () => {
    mockPlanner.mockReturnValue({ data: [ENTRY], isLoading: false, isError: false, complete });
    renderPage();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.views.calendar" }));
    const last = mockPlanner.mock.calls[mockPlanner.mock.calls.length - 1]?.[0] as {
      state: string;
      start: string;
      end: string;
    };
    expect(last.state).toBe("all");
    expect(last.start <= iso && iso <= last.end).toBe(true);
    expect(screen.getByRole("link", { name: /Zelda · battery/ })).toHaveAttribute(
      "href",
      "/collections/c1/items/i1",
    );
  });

  it("has no accessibility violations in either view", async () => {
    mockPlanner.mockReturnValue({ data: [ENTRY], isLoading: false, isError: false, complete });
    const { container } = renderPage();
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.views.calendar" }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("lists the materials of a task and asks before deducting stock when marking it done", async () => {
    HTMLDialogElement.prototype.showModal ||= function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close ||= function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
    const withMaterials = {
      ...ENTRY,
      hasShortage: true,
      materials: [
        { consumableId: "c1", name: "CR2032", unit: "u", quantity: 2, available: 1, shortage: true, consumableDeleted: false },
      ],
    };
    complete.mutate.mockClear();
    mockPlanner.mockReturnValue({ data: [withMaterials], isLoading: false, isError: false, complete });
    renderPage();
    expect(screen.getByText(/CR2032 × 2 u/)).toBeInTheDocument();
    expect(screen.getByText(/maintenance\.materials\.short/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /maintenance\.markDoneFor/ }));
    expect(complete.mutate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "maintenance.materials.deductYes" }));
    expect(complete.mutate).toHaveBeenCalledWith({ id: "m1", deductStock: true });
  });

  it("asks for the expiry dates only in the calendar view and draws them", async () => {
    mockPlanner.mockReturnValue({ data: [ENTRY], isLoading: false, isError: false, complete });
    mockExpiries.mockImplementation((start?: string) =>
      start
        ? { data: [{ consumableId: "g", name: "Glue", expiresOn: iso, status: "soon", daysToExpiry: 3 }] }
        : { data: undefined },
    );
    renderPage();
    expect(screen.queryByText(/maintenance.expirySoon/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /maintenance.views.calendar/ }));
    expect(screen.getByRole("link", { name: /maintenance.expirySoon/ })).toHaveAttribute(
      "href",
      "/accessories?consumable=Glue",
    );
  });
});
