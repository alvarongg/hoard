import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MaintenanceCalendar } from "./MaintenanceCalendar";
import type { MaintenanceEntry } from "../../types/maintenance";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

function mockPhone(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  }));
}

const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const todayIso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
const entry = {
  id: "m1",
  collectionItemId: "i1",
  collectionId: "c1",
  itemTitle: "Zelda",
  maintenanceType: "battery",
  dueDate: todayIso,
  isDone: false,
  isOverdue: false,
  materials: [],
  hasShortage: false,
} as unknown as MaintenanceEntry;

const renderCal = () =>
  render(
    <MemoryRouter>
      <MaintenanceCalendar year={now.getFullYear()} month={now.getMonth()} entries={[entry]} />
    </MemoryRouter>,
  );

describe("MaintenanceCalendar today and agenda", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("marks today with aria-current in the desktop grid", () => {
    mockPhone(false);
    const { container } = renderCal();
    expect(container.querySelectorAll('td[aria-current="date"]')).toHaveLength(1);
  });

  it("shows a readable agenda on phones with today highlighted", async () => {
    mockPhone(true);
    const { container } = renderCal();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Zelda · battery/ })).toBeInTheDocument();
    expect(container.querySelector('li[aria-current="date"]')).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
