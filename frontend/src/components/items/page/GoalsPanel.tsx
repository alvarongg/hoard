import { useTranslation } from "react-i18next";
import type { ItemEditForm } from "../../../hooks/useItemEditForm";
import { CONDITIONS, CONDITION_KEYS, partName } from "../../../lib/parts";
import type { ItemCondition } from "../../../types/item";
import { Button } from "../../ui/Button";
import { SelectControl } from "../../ui/Select";
import { ItemPanel } from "./ItemPanel";

export interface TemplatePart {
  key: string;
  nameEs: string;
  nameEn: string | null;
  role: string;
  retired?: boolean;
}

interface GoalsPanelProps {
  form: ItemEditForm;
  template: TemplatePart[];
  onSave: () => void;
  isSaving: boolean;
}

/** Collecting goals (complete / improve) and the button that saves the whole copy form. */
export function GoalsPanel({ form, template, onSave, isSaving }: GoalsPanelProps) {
  const { t } = useTranslation();
  const toggle = (key: string, on: boolean) =>
    form.setImprove((cur) => (on ? [...cur, { key, targetCondition: null }] : cur.filter((p) => p.key !== key)));
  const setTarget = (key: string, value: string) =>
    form.setImprove((cur) =>
      cur.map((i) =>
        i.key === key ? { ...i, targetCondition: (value || null) as ItemCondition | null } : i,
      ),
    );

  return (
    <ItemPanel id="item-goals" title={t("itemPage.goals")}>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.toComplete} onChange={(e) => form.setToComplete(e.target.checked)} />
        {t("itemPage.markIncomplete")}
      </label>
      <label className="mt-2 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.toImprove} onChange={(e) => form.setToImprove(e.target.checked)} />
        {t("itemPage.markImprove")}
      </label>
      {form.toImprove && (
        <ul className="mt-2 flex flex-col gap-2 pl-6">
          {template.map((p) => {
            const sel = form.improve.find((i) => i.key === p.key);
            const name = partName(t, p.key, p.nameEs);
            return (
              <li key={p.key} className="flex flex-wrap items-center gap-3 text-sm">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(sel)}
                    onChange={(e) => toggle(p.key, e.target.checked)}
                  />
                  {t("itemPage.improvePart", { part: name })}
                </label>
                {sel && (
                  <SelectControl
                    aria-label={t("itemPage.targetOf", { part: name })}
                    value={sel.targetCondition ?? ""}
                    onChange={(e) => setTarget(p.key, e.target.value)}
                    className="px-2 py-1"
                  >
                    <option value="">{t("itemPage.noTarget")}</option>
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {t(CONDITION_KEYS[c])}
                      </option>
                    ))}
                  </SelectControl>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-3">
        <Button requiresWrite onClick={onSave} isLoading={isSaving}>
          {t("common.save")}
        </Button>
      </div>
    </ItemPanel>
  );
}
