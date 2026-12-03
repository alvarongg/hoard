import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import {
  ITEM_TABS,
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

/**
 * Tabs of the owned-copy page. The active tab lives in the URL (`?tab=precios`) so links
 * and reloads keep it. Radix gives role=tablist, aria-controls and arrow-key navigation;
 * on narrow screens the list scrolls horizontally.
 */
export function ItemTabs({ counts = {}, panels }: ItemTabsProps) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const current = parseItemTab(params.get(ITEM_TAB_PARAM));

  const select = (value: string) => {
    const next = new URLSearchParams(params);
    next.set(ITEM_TAB_PARAM, parseItemTab(value));
    setParams(next, { replace: true });
  };

  return (
    <Tabs value={current} onValueChange={select} className="mt-4">
      <TabsList aria-label={t("itemTabs.label")} className="flex-nowrap overflow-x-auto">
        {ITEM_TABS.map((id) => (
          <TabsTrigger key={id} value={id} className="whitespace-nowrap">
            {t(ITEM_TAB_LABEL_KEYS[id])}
            {Boolean(counts[id]) && (
              <span
                className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-content"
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
