import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { MaintenanceEntry, MaintenanceMaterial } from "../../types/maintenance";
import { CompleteMaintenanceButton } from "./CompleteMaintenanceButton";
import { MaintenanceCalendar } from "./MaintenanceCalendar";
import { MaterialsList } from "./MaterialsList";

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
    t: (key: string, opts?: Record<string, unknown>) => (opts?.name ? `${key} ${String(opts.name)}` : key),
    i18n: { language: "en" },
  }),
}));

const GLUE: MaintenanceMaterial = {
  consumableId: "g", name: "Glue", unit: "ml", quantity: 5, available: 100, shortage: false, consumableDeleted: false,
};
const PLIERS: MaintenanceMaterial = {
  consumableId: "p", name: "Pliers", unit: "u", quantity: 1, available: 1, shortage: false, consumableDeleted: false, reusable: true,
};

describe("MaterialsList badges", () => {
  it("marks tools as reusable and not deducted", () => {
    render(<MaterialsList materials={[PLIERS]} />);
    expect(screen.getByText("maintenance.materials.reusable")).toBeInTheDocument();
  });

  it("flags a tool without stock as unavailable instead of a stock shortage", () => {
    render(<MaterialsList materials={[{ ...PLIERS, available: 0, shortage: true }]} />);
    expect(screen.getByText("maintenance.materials.toolUnavailable")).toBeInTheDocument();
    expect(screen.queryByText(/maintenance\.materials\.short$/)).not.toBeInTheDocument();
  });

  it("flags an expired material", () => {
    render(<MaterialsList materials={[{ ...GLUE, expired: true, expiresOn: "2026-12-01" }]} />);
    expect(screen.getByText("maintenance.materials.expired")).toBeInTheDocument();
  });
});

describe("CompleteMaintenanceButton with tools", () => {
  it("lists what is deducted and what is not in the confirmation", async () => {
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[GLUE, PLIERS]} label="Done" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    const will = screen.getByRole("region", { name: "maintenance.materials.willDeduct" });
    const wont = screen.getByRole("region", { name: "maintenance.materials.wontDeduct" });
    expect(within(will).getByText(/Glue/)).toBeInTheDocument();
    expect(within(will).queryByText(/Pliers/)).not.toBeInTheDocument();
    expect(within(wont).getByText(/Pliers/)).toBeInTheDocument();
  });

  it("completes straight away when every material is a tool", async () => {
    const onComplete = vi.fn();
    render(<CompleteMaintenanceButton scheduleId="m1" materials={[PLIERS]} label="Done" onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onComplete).toHaveBeenCalledWith("m1");
  });
});

describe("MaintenanceCalendar expiries", () => {
  const ENTRY = {
    id: "m1", collectionItemId: "i1", maintenanceType: "clean", dueDate: "2026-12-10", isDone: false,
    materials: [], hasShortage: false, itemTitle: "Zelda", collectionId: "c1", isOverdue: false, daysUntilDue: 7,
    createdAt: "", updatedAt: "",
  } as unknown as MaintenanceEntry;

  it("draws expiry dates with an icon and text, linking to the consumable", async () => {
    const { container } = render(
      <MemoryRouter>
        <MaintenanceCalendar
          year={2026}
          month={11}
          entries={[ENTRY]}
          expiries={[
            { consumableId: "g", name: "Glue", expiresOn: "2026-12-12", status: "soon", daysToExpiry: 9 },
            { consumableId: "a", name: "Alcohol", expiresOn: "2026-12-05", status: "expired", daysToExpiry: -2 },
          ]}
        />
      </MemoryRouter>,
    );
    const soon = screen.getByRole("link", { name: /maintenance.expirySoon Glue/ });
    expect(soon).toHaveAttribute("href", "/accessories?consumable=Glue");
    expect(screen.getByRole("link", { name: /maintenance.expiryExpired Alcohol/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zelda/ })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
