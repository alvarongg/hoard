import { useState } from "react";
import { useTranslation } from "react-i18next";
import { priceWatchApi } from "../../services/priceWatchApi";
import { Button } from "../ui/shadcn/button";
import { Input } from "../ui/Input";
import { formatCurrency } from "../../lib/money";
import { StockBadge } from "./StockBadge";
import { patternFromForm, type EditFormState } from "./watchEditForm";
import type { ReadingPreview } from "../../types/priceWatch";

/** Paste a price/stock text read from the shop and see how the app would read it with this setup. */
export function ReadingTester({ form, currencyHint }: { form: EditFormState; currencyHint: string | null }) {
  const { t } = useTranslation();
  const [priceText, setPriceText] = useState("");
  const [stockText, setStockText] = useState("");
  const [result, setResult] = useState<ReadingPreview | null>(null);
  const [failed, setFailed] = useState(false);

  const run = async () => {
    setFailed(false);
    try {
      setResult(
        await priceWatchApi.preview({
          priceText: priceText || undefined,
          stockText: stockText || undefined,
          currencyHint,
          currencyOverride: form.currencyOverride || undefined,
          numberFormat: form.numberFormat,
          stockPattern: patternFromForm(form),
        }),
      );
    } catch {
      setResult(null);
      setFailed(true);
    }
  };

  return (
    <fieldset className="space-y-2 rounded-md border border-border p-3">
      <legend className="px-1 text-sm font-semibold">{t("priceWatch.edit.test.title")}</legend>
      <p className="text-xs text-content-muted">{t("priceWatch.edit.test.help")}</p>
      <div className="grid gap-2 md:grid-cols-2">
        <Input label={t("priceWatch.edit.test.priceText")} value={priceText} onChange={(e) => setPriceText(e.target.value)} placeholder="US$ 1.234,56" />
        <Input label={t("priceWatch.edit.test.stockText")} value={stockText} onChange={(e) => setStockText(e.target.value)} placeholder="Only 2 left" />
      </div>
      <Button type="button" size="sm" variant="outline" onClick={() => void run()}>
        {t("priceWatch.edit.test.run")}
      </Button>
      <div role="status" aria-live="polite" className="text-sm">
        {failed && <p className="text-danger-fg">{t("priceWatch.edit.test.failed")}</p>}
        {result && (
          <ul className="space-y-1">
            <li>
              {result.price === null || !result.currency
                ? t("priceWatch.edit.test.noPrice")
                : t("priceWatch.edit.test.price", {
                    value: formatCurrency(result.price, result.currency),
                    source: result.currencySource ? t(`priceWatch.edit.currencySource.${result.currencySource}`) : "—",
                  })}
            </li>
            <li>
              {result.stock.status === "unknown" ? (
                t("priceWatch.edit.test.noStock")
              ) : (
                <StockBadge status={result.stock.status} quantity={result.stock.quantity} source={result.stock.source} reason={result.stock.reason} showReason />
              )}
            </li>
          </ul>
        )}
      </div>
    </fieldset>
  );
}
