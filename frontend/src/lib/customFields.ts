/** Helpers for per-category custom fields (API keys are camelCased on the way in). */
import type { FieldSchema } from "../types/fieldSchema";

export type CustomValues = Record<string, unknown>;

/** `serial_no` -> `serialNo`: the key the API client gives back. */
export function customKey(fieldName: string): string {
  return fieldName.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());
}

export function valueOf(values: CustomValues | null | undefined, field: FieldSchema): unknown {
  return values?.[customKey(field.fieldName)];
}

/** Value as text for read-only views; `null` when nothing is stored. */
export function displayValue(
  value: unknown,
  field: FieldSchema,
  labels: { yes: string; no: string },
): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (field.fieldType === "boolean") return value === true ? labels.yes : labels.no;
  return String(value);
}

/** Drop blank entries so an emptied input clears the stored value. */
export function cleanValues(values: CustomValues): CustomValues {
  return Object.fromEntries(
    Object.entries(values).filter(([, v]) => v !== "" && v !== null && v !== undefined),
  );
}
