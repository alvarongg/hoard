import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { FadeIn } from "../components/motion";
import { ProtectionTab } from "../components/accessories/ProtectionTab";
import { ConsumablesTab } from "../components/consumables/ConsumablesTab";

type TabId = "consumables" | "protection";
const TABS: TabId[] = ["consumables", "protection"];

/**
 * Stock control. The default tab is the consumables stock (batteries, cleaning liquids,
 * tools...); the earlier "accessories" (protection cases and sleeves assigned to items)
 * stay available in the second tab with all their data.
 */
export function AccessoriesPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<TabId>("consumables");
  const tabRefs = useRef<Record<TabId, HTMLButtonElement | null>>({ consumables: null, protection: null });

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = TABS[(index + step + TABS.length) % TABS.length] as TabId;
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <main className="w-full">
      <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{t("consumables.title")}</h1>
      <div role="tablist" aria-label={t("consumables.sections")} className="mt-4 flex gap-2 border-b border-gray-200">
        {TABS.map((id, index) => (
          <button
            key={id}
            ref={(el) => {
              tabRefs.current[id] = el;
            }}
            role="tab"
            id={`stock-tab-${id}`}
            type="button"
            aria-selected={tab === id}
            aria-controls={`stock-panel-${id}`}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => setTab(id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 ${
              tab === id ? "border-blue-600 text-blue-700" : "border-transparent text-gray-600 hover:text-gray-900"
            }`}
          >
            {t(`consumables.tabs.${id}`)}
          </button>
        ))}
      </div>
      <FadeIn key={tab}>
        <div role="tabpanel" id={`stock-panel-${tab}`} aria-labelledby={`stock-tab-${tab}`} className="mt-6">
          {tab === "consumables" ? <ConsumablesTab /> : <ProtectionTab />}
        </div>
      </FadeIn>
    </main>
  );
}
