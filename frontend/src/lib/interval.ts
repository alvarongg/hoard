const DAYS_PER_MONTH = 30;
const DAYS_PER_YEAR = 365;
const MONTHS_PER_YEAR = 12;
/** Tolerance (days) when a day count is "about" a whole number of years. */
const YEAR_TOLERANCE_DAYS = 15;

export interface IntervalParts {
  unit: "days" | "months" | "years";
  count: number;
}

/** Day counts are shown in the largest unit that reads naturally: 3600 days -> 10 years. */
export function intervalParts(days: number): IntervalParts {
  if (days >= DAYS_PER_YEAR - YEAR_TOLERANCE_DAYS) {
    const years = Math.round(days / DAYS_PER_YEAR);
    const months = Math.round(days / DAYS_PER_MONTH);
    if (months % MONTHS_PER_YEAR === 0 || Math.abs(days - years * DAYS_PER_YEAR) <= YEAR_TOLERANCE_DAYS * years) {
      return { unit: "years", count: years };
    }
    return { unit: "months", count: months };
  }
  if (days >= DAYS_PER_MONTH * 2) return { unit: "months", count: Math.round(days / DAYS_PER_MONTH) };
  return { unit: "days", count: days };
}
