import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { axe, toHaveNoViolations } from "jest-axe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MaintenanceCalendar } from "./MaintenanceCalendar";
import { entryDate, entryPrefix, groupEntriesByDate } from "./calendarEvents";
import type { MaintenanceEntry } from "../../types/maintenance";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

function mockPhone(matches: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
    addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn(),
  }));
}

const base = {
  collectionItemId: "i1", collectionId: "c1", itemTitle: "Saint Seiya", maintenanceType: "battery",
  materials: [], hasShortage: false, isOverdue: false, intervalDays: 3600,
};
/** Recurring task planned for the 10th, done early on the 3rd. */
const done = { ...base, id: "d", dueDate: "2026-12-10", isDone: true, doneDate: "2026-12-03" } as unknown as MaintenanceEntry;
/** The occurrence the backend spawns on completion. */
const next = { ...base, id: "n", dueDate: "2026-12-12", isDone: false } as unknown as MaintenanceEntry;
const oneOff = { ...base, id: "o", intervalDays: null, dueDate: "2026-12-10", isDone: true, doneDate: "2026-12-03" } as unknown as MaintenanceEntry;

describe("calendarEvents", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("draws a done task on the day it was done, not its planned date", () => {
    expect(entryDate(done)).toBe("2026-12-03");
    const map = groupEntriesByDate([done, next]);
    expect(map.get("2026-12-03")).toEqual([done]);
    expect(map.has("2026-12-10")).toBe(false);
    expect(map.get("2026-12-12")).toEqual([next]);
  });

  it("falls back to the due date when a pending task has no done date", () => {
    expect(entryDate(next)).toBe("2026-12-12");
  });

  it("labels done, next and one-off entries with icon plus text", () => {
    const t = (k: string) => k;
    expect(entryPrefix(done, t)).toBe("✓ maintenance.entryDone: ");
    expect(entryPrefix(next, t)).toBe("↻ maintenance.entryNext: ");
    expect(entryPrefix({ ...next, intervalDays: null }, t)).toBe("");
  });

  it("shows the done event on the 3rd and the next one separately in the grid", () => {
    mockPhone(false);
    render(
      <MemoryRouter>
        <MaintenanceCalendar year={2026} month={11} entries={[done, next, oneOff]} />
      </MemoryRouter>,
    );
    const cell = (day: string) => screen.getAllByText(day, { selector: "span.block" })[0]!.closest("td") as HTMLElement;
    expect(within(cell("3")).getAllByRole("link")).toHaveLength(2);
    expect(within(cell("3")).getAllByText(/entryDone/).length).toBe(2);
    expect(within(cell("10")).queryAllByRole("link")).toHaveLength(0);
    expect(within(cell("12")).getByRole("link")).toHaveTextContent(/↻ maintenance.entryNext/);
  });

  it("applies the same dates in the phone agenda and passes axe", async () => {
    mockPhone(true);
    const { container } = render(
      <MemoryRouter>
        <MaintenanceCalendar year={2026} month={11} entries={[done, next]} />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole("link");
    expect(links[0]).toHaveTextContent("✓ maintenance.entryDone");
    expect(links[1]).toHaveTextContent("↻ maintenance.entryNext");
    expect(await axe(container)).toHaveNoViolations();
  });
});
