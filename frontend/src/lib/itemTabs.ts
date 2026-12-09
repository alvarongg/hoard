/** Tabs of the owned-copy page. The ids are the values of the `?tab=` query parameter. */
export const ITEM_TABS = ["general", "mantenimiento", "prestamo", "precios", "historial"] as const;

export type ItemTabId = (typeof ITEM_TABS)[number];

export const DEFAULT_ITEM_TAB: ItemTabId = "general";

export const ITEM_TAB_PARAM = "tab";

/** i18n key of the label of each tab. */
export const ITEM_TAB_LABEL_KEYS: Record<ItemTabId, string> = {
  general: "itemTabs.general",
  mantenimiento: "itemTabs.maintenance",
  prestamo: "itemTabs.loan",
  precios: "itemTabs.prices",
  historial: "itemTabs.historyShort",
};

/** Falls back to the default tab for a missing or unknown `?tab=` value. */
export function parseItemTab(value: string | null | undefined): ItemTabId {
  return (ITEM_TABS as readonly string[]).includes(value ?? "")
    ? (value as ItemTabId)
    : DEFAULT_ITEM_TAB;
}

/** scrollLeft that centres ``active`` inside ``list`` (clamped to the scrollable range). */
export function centeredScrollLeft(list: HTMLElement, active: HTMLElement): number {
  const target = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
  const max = Math.max(0, list.scrollWidth - list.clientWidth);
  return Math.min(max, Math.max(0, target));
}
