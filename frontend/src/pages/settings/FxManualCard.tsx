import { useId, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { formatDate } from "../../lib/format";
import { Button } from "../../components/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/shadcn/card";
import { fxApi } from "../../services/fxApi";
import type { FxProvider } from "../../types/fx";
import { SelectControl } from "../../components/ui/Select";

const DOLLAR_CURRENCIES = ["ARS", "USD", "MXN", "CLP", "COP", "UYU", "CAD", "AUD"] as const;
const FIELD_CLASS =
  "w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";
const CURRENCY_RE = /^[A-Za-z]{3}$/;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

interface Props {
  isAdmin: boolean;
}

/** Manual exchange rates for any currency pair, base currency and online-provider switch. */
export function FxManualCard({ isAdmin }: Props) {
  const { t, i18n } = useTranslation();
  const uid = useId();
  const qc = useQueryClient();
  const latest = useQuery({ queryKey: ["fx", "latest"], queryFn: fxApi.latest });
  const manual = useQuery({ queryKey: ["fx", "manual"], queryFn: fxApi.listManual });
  const [form, setForm] = useState({ rateDate: today(), base: "EUR", quote: "USD", rate: "", source: "" });
  const [error, setError] = useState<string | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["fx"] });
  const add = useMutation({
    mutationFn: fxApi.addManual,
    onSuccess: () => {
      setForm((f) => ({ ...f, rate: "", source: "" }));
      setError(null);
      return refresh();
    },
    onError: (e: unknown) => setError(e instanceof Error ? e.message : t("fxManual.error")),
  });
  const remove = useMutation({ mutationFn: fxApi.deleteManual, onSuccess: refresh });
  const settings = useMutation({ mutationFn: fxApi.updateSettings, onSuccess: refresh });

  const cfg = latest.data?.settings;
  const offline = latest.data?.offline ?? false;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!CURRENCY_RE.test(form.base) || !CURRENCY_RE.test(form.quote) || Number(form.rate) <= 0) {
      setError(t("fxManual.invalid"));
      return;
    }
    add.mutate({ ...form, base: form.base.toUpperCase(), quote: form.quote.toUpperCase() });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("fxManual.title")}</CardTitle>
        <CardDescription>{t("fxManual.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isAdmin && (
          <form onSubmit={submit} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6" aria-label={t("fxManual.title")}>
            {(
              [
                ["rateDate", "date", "fxManual.date"],
                ["base", "text", "fxManual.base"],
                ["quote", "text", "fxManual.quote"],
                ["rate", "number", "fxManual.rate"],
                ["source", "text", "fxManual.source"],
              ] as const
            ).map(([key, type, label]) => (
              <div key={key}>
                <label htmlFor={`${uid}-${key}`} className="block text-xs text-content-muted">
                  {t(label)}
                </label>
                <input
                  id={`${uid}-${key}`}
                  type={type}
                  step={type === "number" ? "any" : undefined}
                  maxLength={key === "base" || key === "quote" ? 3 : undefined}
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className={FIELD_CLASS}
                />
              </div>
            ))}
            <div className="flex items-end">
              <Button requiresWrite type="submit" disabled={add.isPending}>
                {t("fxManual.add")}
              </Button>
            </div>
          </form>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger-fg">
            {error}
          </p>
        )}
        {manual.data && manual.data.length === 0 && (
          <p className="text-sm text-content-muted">{t("fxManual.empty")}</p>
        )}
        {manual.data && manual.data.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{t("fxManual.title")}</caption>
              <thead>
                <tr className="border-b border-border">
                  <th scope="col" className="py-1 pr-3">{t("fxManual.date")}</th>
                  <th scope="col" className="py-1 pr-3">{t("fxManual.pair")}</th>
                  <th scope="col" className="py-1 pr-3">{t("fxManual.rate")}</th>
                  <th scope="col" className="py-1 pr-3">{t("fxManual.source")}</th>
                  <th scope="col" className="py-1"><span className="sr-only">{t("common.delete")}</span></th>
                </tr>
              </thead>
              <tbody>
                {manual.data.map((r) => (
                  <tr key={r.id} className="border-b border-border/50">
                    <td className="py-1 pr-3">{formatDate(r.rateDate, i18n.language)}</td>
                    <td className="py-1 pr-3">{`1 ${r.base} = ${Number(r.rate)} ${r.quote}`}</td>
                    <td className="py-1 pr-3">{Number(r.rate)}</td>
                    <td className="py-1 pr-3">{r.source ?? "—"}</td>
                    <td className="py-1">
                      {isAdmin && (
                        <Button requiresWrite
                          variant="ghost"
                          size="sm"
                          onClick={() => remove.mutate(r.id)}
                          aria-label={t("fxManual.deleteLabel", { pair: `${r.base}/${r.quote} ${r.rateDate}` })}
                        >
                          {t("common.delete")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {cfg && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor={`${uid}-base`} className="block text-xs text-content-muted">
                {t("fxManual.baseCurrency")}
              </label>
              <SelectControl
                id={`${uid}-base`}
                className={FIELD_CLASS}
                disabled={!isAdmin}
                value={cfg.baseCurrency}
                onChange={(e) => settings.mutate({ baseCurrency: e.target.value })}
              >
                {[...new Set(["USD", ...(latest.data?.currencies ?? []), cfg.baseCurrency])].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectControl>
            </div>
            <div>
              <label htmlFor={`${uid}-dollar`} className="block text-xs text-content-muted">
                {t("fxManual.dollarCurrency")}
              </label>
              <SelectControl
                id={`${uid}-dollar`}
                className={FIELD_CLASS}
                disabled={!isAdmin}
                value={cfg.dollarSignCurrency ?? ""}
                onChange={(e) => settings.mutate({ dollarSignCurrency: e.target.value })}
              >
                <option value="">{t("fxManual.dollarAuto")}</option>
                {DOLLAR_CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectControl>
              <p className="mt-1 text-xs text-content-muted">{t("fxManual.dollarHint")}</p>
            </div>
            <div>
              <label htmlFor={`${uid}-prov`} className="block text-xs text-content-muted">
                {t("fxManual.provider")}
              </label>
              <SelectControl
                id={`${uid}-prov`}
                className={FIELD_CLASS}
                disabled={!isAdmin || offline}
                value={cfg.onlineProvider}
                onChange={(e) => settings.mutate({ onlineProvider: e.target.value as FxProvider })}
              >
                <option value="off">{t("fxManual.providerOff")}</option>
                <option value="dolarapi">{t("fxManual.providerDolarapi")}</option>
              </SelectControl>
              <p className="mt-1 text-xs text-content-muted" role={offline ? "status" : undefined}>
                {offline ? t("fxManual.offlineMode") : t("fxManual.providerHint")}
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
