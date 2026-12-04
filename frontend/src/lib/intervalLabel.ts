import type { TFunction } from "i18next";
import { intervalParts } from "./interval";

/** "every 10 years" / "every 3 months" / "every 14 days" from a number of days. */
export function formatInterval(t: TFunction, days: number): string {
  const { unit, count } = intervalParts(days);
  return t(`r24b.interval.${unit}`, { count });
}
