import { useCallback, useSyncExternalStore } from "react";

const GROUP_KEY = "hoard.variants.group";
const REGION_KEY = "hoard.variants.preferRegion";
const LANGUAGE_KEY = "hoard.variants.preferLanguage";
const CHANGE_EVENT = "hoard:variant-prefs";

export interface VariantPrefs {
  group: boolean;
  preferRegion: string;
  preferLanguage: string;
}

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

/** Grouping is ON unless the user turned it off. */
export function readVariantPrefs(): VariantPrefs {
  return {
    group: read(GROUP_KEY) !== "off",
    preferRegion: read(REGION_KEY),
    preferLanguage: read(LANGUAGE_KEY),
  };
}

function snapshot(): string {
  return JSON.stringify(readVariantPrefs());
}

function subscribe(listener: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

function write(key: string, value: string | null): void {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    /* storage unavailable: preference stays at its default */
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function useVariantPrefs() {
  const raw = useSyncExternalStore(subscribe, snapshot, snapshot);
  const prefs = JSON.parse(raw) as VariantPrefs;
  const setGroup = useCallback((on: boolean) => write(GROUP_KEY, on ? null : "off"), []);
  const setPreferRegion = useCallback((v: string) => write(REGION_KEY, v.trim() || null), []);
  const setPreferLanguage = useCallback((v: string) => write(LANGUAGE_KEY, v.trim() || null), []);
  return { ...prefs, setGroup, setPreferRegion, setPreferLanguage };
}
