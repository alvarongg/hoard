import { useCallback, useEffect, useState } from "react";

export const SIDEBAR_COLLAPSED_KEY = "hoard.sidebar.collapsed";
export const SIDEBAR_GROUPS_KEY = "hoard.sidebar.groups";
/** Below this viewport width (px) the sidebar defaults to the icon rail. */
export const SIDEBAR_EXPANDED_MIN_WIDTH = 1280;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* storage unavailable (private mode): keep in-memory state only */
  }
}

function defaultCollapsed(): boolean {
  return typeof window !== "undefined" && window.innerWidth < SIDEBAR_EXPANDED_MIN_WIDTH;
}

function readOpenGroups(): string[] {
  const raw = readStorage(SIDEBAR_GROUPS_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** Persisted sidebar state: rail/expanded and which groups are open. */
export function useSidebarState(activeGroup: string | undefined) {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    const stored = readStorage(SIDEBAR_COLLAPSED_KEY);
    return stored === null ? defaultCollapsed() : stored === "true";
  });
  const [openGroups, setOpenGroups] = useState<string[]>(readOpenGroups);

  const persistGroups = useCallback((next: string[]) => {
    setOpenGroups(next);
    writeStorage(SIDEBAR_GROUPS_KEY, JSON.stringify(next));
  }, []);

  // The group holding the active route opens by itself.
  useEffect(() => {
    if (activeGroup && !openGroups.includes(activeGroup)) persistGroups([...openGroups, activeGroup]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeGroup]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      writeStorage(SIDEBAR_COLLAPSED_KEY, String(!prev));
      return !prev;
    });
  }, []);

  const toggleGroup = useCallback(
    (id: string) => persistGroups(openGroups.includes(id) ? openGroups.filter((g) => g !== id) : [...openGroups, id]),
    [openGroups, persistGroups],
  );

  return { collapsed, toggleCollapsed, openGroups, toggleGroup };
}
