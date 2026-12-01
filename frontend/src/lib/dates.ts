/** Local-time ISO date (YYYY-MM-DD) without timezone shifts. */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export interface CalendarCell {
  date: string;
  inMonth: boolean;
}

/** Monday-first month grid: whole weeks covering the month of `year`/`month` (0-based). */
export function monthGrid(year: number, month: number): CalendarCell[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((offset + daysInMonth) / 7) * 7;
  return Array.from({ length: total }, (_, index) => {
    const day = new Date(year, month, index - offset + 1);
    return { date: toIsoDate(day), inMonth: day.getMonth() === month };
  });
}
