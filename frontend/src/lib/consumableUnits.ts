export type UnitGroup = "count" | "mass" | "volume" | "length";

/** Common units by family, in display order. Mirrors ``backend/core/units.py``. */
export const UNIT_GROUPS: Readonly<Record<UnitGroup, readonly string[]>> = {
  count: ["u", "par", "caja", "paquete", "rollo"],
  mass: ["mg", "g", "kg"],
  volume: ["ml", "l"],
  length: ["mm", "cm", "m"],
};

export const UNIT_GROUP_ORDER: readonly UnitGroup[] = ["count", "mass", "volume", "length"];

/** Value of the "other..." option of the unit select. */
export const CUSTOM_UNIT = "__custom__";
const COUNT_STEP = "1";
const MEASURE_STEP = "0.01";
const ANY_STEP = "any";

export function unitGroup(unit: string): UnitGroup | null {
  return UNIT_GROUP_ORDER.find((group) => UNIT_GROUPS[group].includes(unit)) ?? null;
}

export function isKnownUnit(unit: string): boolean {
  return unitGroup(unit) !== null;
}

/** Whether two units are interchangeable (same measurable family, or the very same unit). */
export function canConvert(from: string, to: string): boolean {
  if (from === to) return true;
  const group = unitGroup(from);
  return group !== null && group !== "count" && group === unitGroup(to);
}

/** Units a material can be requested in, given the stock unit. */
export function compatibleUnits(stockUnit: string): string[] {
  const group = unitGroup(stockUnit);
  if (group === null || group === "count") return [stockUnit];
  return [...UNIT_GROUPS[group]];
}

/** Input ``step``: whole numbers for counted units, hundredths for measures. */
export function stepForUnit(unit: string): string {
  const group = unitGroup(unit);
  if (group === "count") return COUNT_STEP;
  return group === null ? ANY_STEP : MEASURE_STEP;
}

/** Factor to the family base unit (g, ml, mm). Count units are not convertible. */
const FACTORS: Readonly<Record<string, number>> = {
  mg: 0.001, g: 1, kg: 1000, ml: 1, l: 1000, mm: 1, cm: 10, m: 1000,
};

/** ``quantity`` of ``from`` expressed in ``to``; ``null`` when they are not interchangeable. */
export function convertQuantity(quantity: number, from: string, to: string): number | null {
  if (from === to) return quantity;
  if (!canConvert(from, to)) return null;
  const source = FACTORS[from];
  const target = FACTORS[to];
  if (source === undefined || target === undefined) return null;
  return (quantity * source) / target;
}
