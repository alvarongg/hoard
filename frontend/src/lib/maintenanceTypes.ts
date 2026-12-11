import type { TFunction } from "i18next";

/** Fixed suggestions: the stable key is stored; anything else is saved as the typed text. */
export const MAINTENANCE_TYPE_KEYS = ["battery_change", "cleaning", "lubrication", "calibration"] as const;
export type MaintenanceTypeKey = (typeof MAINTENANCE_TYPE_KEYS)[number];

/** Legacy texts already stored in production (lower-case, no accents) per key. */
const LEGACY_ALIASES: Record<MaintenanceTypeKey, string[]> = {
  battery_change: ["cambio de pila", "battery change", "troca de pilha", "changement de pile", "batteriewechsel"],
  cleaning: ["limpieza", "cleaning", "limpeza", "nettoyage", "reinigung"],
  lubrication: ["lubricacion", "lubrication", "lubrificacao", "schmierung"],
  calibration: ["calibracion", "calibration", "calibracao", "kalibrierung"],
};

const simplify = (text: string): string =>
  text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Stable key for a stored value (key or known legacy text); null for custom text. */
export function resolveMaintenanceType(value: string | null | undefined): MaintenanceTypeKey | null {
  if (!value) return null;
  const clean = simplify(value);
  const direct = MAINTENANCE_TYPE_KEYS.find((key) => key === clean);
  if (direct) return direct;
  return MAINTENANCE_TYPE_KEYS.find((key) => LEGACY_ALIASES[key].includes(clean)) ?? null;
}

/** Translated label for display; custom text is returned unchanged. */
export function maintenanceTypeLabel(t: TFunction, value: string | null | undefined): string {
  const key = resolveMaintenanceType(value);
  return key ? t(`maintenance.types.${key}`) : (value ?? "");
}

/** Existing values minus those already covered by a fixed suggestion (no duplicates). */
export function customMaintenanceTypes(existing: string[]): string[] {
  return existing.filter((value) => resolveMaintenanceType(value) === null);
}
