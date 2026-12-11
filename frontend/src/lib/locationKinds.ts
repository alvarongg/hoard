import type { TFunction } from "i18next";

/** Stable keys stored in `locations.kind`. Anything else is a free-text custom kind. */
export const LOCATION_KINDS = ["house", "room", "furniture", "shelf", "cabinet", "drawer", "box"] as const;
export type LocationKind = (typeof LOCATION_KINDS)[number];

/** Legacy translated texts that were saved before keys existed (lower-case, no accents). */
const LEGACY_ALIASES: Record<LocationKind, string[]> = {
  house: ["casa", "maison", "haus"],
  room: ["habitacion", "quarto", "piece", "raum"],
  furniture: ["mueble", "movel", "meuble", "mobel"],
  shelf: ["estante", "prateleira", "etagere", "regal"],
  cabinet: ["armario", "armoire", "schrank"],
  drawer: ["cajon", "gaveta", "tiroir", "schublade"],
  box: ["caja", "caixa", "boite", "kiste"],
};

const simplify = (text: string): string =>
  text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Maps a stored value (key or legacy translated text) to its stable key; null for custom text. */
export function resolveLocationKind(value: string | null | undefined): LocationKind | null {
  if (!value) return null;
  const clean = simplify(value);
  const direct = LOCATION_KINDS.find((kind) => kind === clean);
  if (direct) return direct;
  return LOCATION_KINDS.find((kind) => LEGACY_ALIASES[kind].includes(clean)) ?? null;
}

/** Normalised value to keep in form state: the key when known, the original text otherwise. */
export function normalizeLocationKind(value: string | null | undefined): string {
  return resolveLocationKind(value) ?? (value ?? "");
}

/** Translated label of a stored kind (custom text is shown as is). */
export function locationKindLabel(t: TFunction, value: string | null | undefined): string {
  const key = resolveLocationKind(value);
  return key ? t(`locations.kinds.${key}`) : (value ?? "");
}
