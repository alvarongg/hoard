import { useTranslation } from "react-i18next";
import { Select } from "../ui/Select";
import { Button } from "../ui/shadcn/button";
import { ITEM_COMPLETENESS, ITEM_CONDITIONS } from "../../types/priceWatch";
import type { ConditionSuggestion, ItemCompleteness, ItemCondition } from "../../types/priceWatch";

interface WatchConditionFieldsProps {
  condition: ItemCondition | "";
  completeness: ItemCompleteness | "";
  suggestion?: ConditionSuggestion | null;
  onChange: (condition: ItemCondition | "", completeness: ItemCompleteness | "") => void;
}

/** Item state as offered in this shop (compared with the PriceCharting price of that state). */
export function WatchConditionFields({ condition, completeness, suggestion, onChange }: WatchConditionFieldsProps) {
  const { t } = useTranslation();
  const needsCompleteness = condition === "used";
  const matchesSuggestion =
    !!suggestion && suggestion.condition === condition && suggestion.completeness === completeness;
  return (
    <fieldset className="grid gap-2 md:grid-cols-2">
      <legend className="text-sm font-semibold">{t("priceWatch.condition.title")}</legend>
      <Select
        label={t("priceWatch.condition.condition")}
        value={condition}
        onChange={(e) => onChange(e.target.value as ItemCondition | "", completeness)}
        options={[
          { value: "", label: t("priceWatch.condition.unset") },
          ...ITEM_CONDITIONS.map((c) => ({ value: c, label: t(`priceWatch.condition.conditions.${c}`) })),
        ]}
      />
      <Select
        label={t("priceWatch.condition.completeness")}
        value={needsCompleteness ? completeness : ""}
        disabled={!needsCompleteness}
        onChange={(e) => onChange(condition, e.target.value as ItemCompleteness | "")}
        options={[
          { value: "", label: t("priceWatch.condition.unset") },
          ...ITEM_COMPLETENESS.map((c) => ({ value: c, label: t(`priceWatch.condition.completenessOptions.${c}`) })),
        ]}
      />
      <p className="text-xs text-content-muted md:col-span-2">{t("priceWatch.condition.help")}</p>
      {suggestion && !matchesSuggestion && (
        <div className="flex flex-wrap items-center gap-2 md:col-span-2" role="note">
          <span className="text-xs">
            {t("priceWatch.condition.suggestion", {
              condition: t(`priceWatch.condition.conditions.${suggestion.condition}`),
              completeness:
                suggestion.condition === "used"
                  ? t(`priceWatch.condition.completenessOptions.${suggestion.completeness}`)
                  : "",
            })}
          </span>
          <Button requiresWrite
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onChange(
                suggestion.condition,
                suggestion.condition === "used" ? suggestion.completeness : "",
              )
            }
          >
            {t("priceWatch.condition.apply")}
          </Button>
        </div>
      )}
    </fieldset>
  );
}
