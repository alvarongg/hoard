import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  ITEM_TABS,
  centeredScrollLeft,
  ITEM_TAB_LABEL_KEYS,
  ITEM_TAB_PARAM,
  parseItemTab,
  type ItemTabId,
} from "../../../lib/itemTabs";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../ui/shadcn/tabs";

interface ItemTabsProps {
  /** Small count shown on a tab (pending tasks, active loan...). 0 or missing hides it. */
  counts?: Partial<Record<ItemTabId, number>>;
  /** Content of each tab; only the active one is mounted (lazy render). */
  panels: Record<ItemTabId, ReactNode>;
}

/** Height reserved for the panel so switching tabs does not make the page jump. */
const PANEL_MIN_HEIGHT = "min-h-[28rem]";
/** One row at every width; the strip scrolls sideways and the active tab is centred. */
const STRIP = "relative flex-nowrap overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Tabs of the owned-copy page. The active tab lives in the URL (`?tab=precios`) so links
 * and reloads keep it. Radix gives role=tablist, aria-controls and arrow-key navigation;
 * on narrow screens the list scrolls horizontally.
 */
export function ItemTabs({ counts = {}, panels }: ItemTabsProps) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const current = parseItemTab(params.get(ITEM_TAB_PARAM));
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[data-state="active"]');
    if (!list || !active || typeof list.scrollTo !== "function") return;
    list.scrollTo({ left: centeredScrollLeft(list, active), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [current]);

  const select = (value: string) => {
    const next = new URLSearchParams(params);
    next.set(ITEM_TAB_PARAM, parseItemTab(value));
    setParams(next, { replace: true });
  };

  return (
    <Tabs value={current} onValueChange={select} className="mt-4">
      <TabsList ref={listRef} aria-label={t("itemTabs.label")} className={STRIP}>
        {ITEM_TABS.map((id) => (
          <TabsTrigger
            key={id}
            value={id}
            className="shrink-0 whitespace-nowrap max-sm:min-h-11"
            title={id === "historial" ? t("itemTabs.history") : undefined}
            aria-label={id === "historial" ? t("itemTabs.history") : undefined}
          >
            {t(ITEM_TAB_LABEL_KEYS[id])}
            {Boolean(counts[id]) && (
              <span
                className="ml-1.5 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-content"
                aria-label={t("itemTabs.count", { count: counts[id] })}
              >
                {counts[id]}
              </span>
            )}
          </TabsTrigger>
        ))}
      </TabsList>
      {ITEM_TABS.map((id) => (
        <TabsContent key={id} value={id} className={PANEL_MIN_HEIGHT}>
          {current === id && panels[id]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
