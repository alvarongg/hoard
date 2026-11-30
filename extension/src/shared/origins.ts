// Orígenes de la app HOARD, inyectados en build (`define`) desde APP_ORIGIN / BACKEND_URL.
declare const __APP_ORIGIN__: string | undefined;
declare const __BACKEND_URL__: string | undefined;

export const DEFAULT_APP_ORIGIN = "http://192.168.0.9:8085";
export const DEFAULT_BACKEND = "http://192.168.0.9:8085";
const DEV_APP_ORIGIN = "http://localhost:5173";

function readDefine(v: string | undefined, fallback: string): string {
  return (v && v.trim() ? v : fallback).replace(/\/+$/, "");
}

export const APP_ORIGIN: string = readDefine(
  typeof __APP_ORIGIN__ !== "undefined" ? __APP_ORIGIN__ : undefined,
  DEFAULT_APP_ORIGIN,
);
export const BACKEND_URL: string = readDefine(
  typeof __BACKEND_URL__ !== "undefined" ? __BACKEND_URL__ : undefined,
  DEFAULT_BACKEND,
);

/** Mismos orígenes que `externally_connectable`. */
export const ALLOWED_APP_ORIGINS: string[] = Array.from(new Set([APP_ORIGIN, DEV_APP_ORIGIN]));

/** ¿`origin` es un origen de la app permitido? */
export function isAllowedOrigin(origin: string | undefined | null): boolean {
  if (!origin) return false;
  return ALLOWED_APP_ORIGINS.includes(origin.replace(/\/+$/, ""));
}
