import type { LocationNode } from "../types/location";
import type { MaintenanceMaterial } from "../types/maintenance";

const MAX_DECIMALS = 3;
const PATH_SEPARATOR = " > ";

/** Quantity without float noise or trailing zeros (``2.5``, ``3``). */
export function formatQuantity(value: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: MAX_DECIMALS }).format(value);
}

export interface LocationOption {
  value: string;
  label: string;
}

/** Depth-first flattening of the location tree into ``House > Room > Shelf`` options. */
export function flattenLocations(nodes: LocationNode[], prefix = ""): LocationOption[] {
  return nodes.flatMap((node) => {
    const path = prefix ? `${prefix}${PATH_SEPARATOR}${node.name}` : node.name;
    return [{ value: node.id, label: path }, ...flattenLocations(node.children, path)];
  });
}

/** True when any pending material cannot be covered by the current stock. */
export function hasMaterialShortage(materials: MaintenanceMaterial[] | undefined): boolean {
  return (materials ?? []).some((material) => material.shortage);
}
