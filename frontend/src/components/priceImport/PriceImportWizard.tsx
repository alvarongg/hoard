import { Money } from "../ui/Money";
import { useId, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/shadcn/card";
import { priceImportApi } from "../../services/priceImportApi";
import { guessMapping, isMappingComplete, readColumns } from "../../lib/priceImportColumns";
import {
  PRICE_IMPORT_FIELDS,
  type PriceImportField,
  type PriceImportMapping,
  type PriceImportOptions,
  type PriceImportReport,
} from "../../types/priceImport";
import { SelectControl } from "../ui/Select";
import { CurrencySelect } from "../ui/CurrencySelect";
import { VocabSelect } from "../ui/VocabSelect";
import { CONDITION_OPTIONS, PRICE_CONDITION_OPTIONS } from "../../lib/conditions";

function readFileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

const FIELD_CLASS =
  "w-full min-w-0 rounded-md border border-border bg-surface px-3 py-2 text-sm text-content focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent";

export function PriceImportWizard() {
  const { t } = useTranslation();
  const uid = useId();
  const [file, setFile] = useState<File | null>(null);
  const [columns, setColumns] = useState<string[]>([]);
  const [mapping, setMapping] = useState<PriceImportMapping>({});
  const [currency, setCurrency] = useState("USD");
  const [condition, setCondition] = useState("good");
  const [source, setSource] = useState("");
  const [onDuplicate, setOnDuplicate] = useState<"skip" | "update">("skip");
  const [report, setReport] = useState<PriceImportReport | null>(null);

  const options: PriceImportOptions = {
    mapping,
    currency: currency.toUpperCase(),
    condition,
    isComplete: true,
    source,
    onDuplicate,
  };
  const run = useMutation({
    mutationFn: (commit: boolean) =>
      commit && file
        ? priceImportApi.commit(file, options)
        : priceImportApi.preview(file as File, options),
    onSuccess: setReport,
  });

  async function onFile(next: File | null) {
    setFile(next);
    setReport(null);
    run.reset();
    if (!next) return setColumns([]);
    const cols = readColumns(await readFileText(next));
    setColumns(cols);
    setMapping(guessMapping(cols));
  }

  const ready = file !== null && isMappingComplete(mapping);
  const canCommit = ready && report !== null && !report.committed && report.ok + report.duplicates > 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("priceImport.fileTitle")}</CardTitle>
          <CardDescription>{t("priceImport.fileHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label htmlFor={`${uid}-file`} className="block text-sm font-medium">
            {t("priceImport.file")}
          </label>
          <input
            id={`${uid}-file`}
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
            className={FIELD_CLASS}
          />
          {columns.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">{t("priceImport.mapping")}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {PRICE_IMPORT_FIELDS.map((field: PriceImportField) => (
                  <div key={field}>
                    <label htmlFor={`${uid}-${field}`} className="block text-xs text-content-muted">
                      {t(`priceImport.fields.${field}`)}
                    </label>
                    <SelectControl
                      id={`${uid}-${field}`}
                      className={FIELD_CLASS}
                      value={mapping[field] ?? ""}
                      onChange={(e) => setMapping({ ...mapping, [field]: e.target.value || undefined })}
                    >
                      <option value="">{t("priceImport.notMapped")}</option>
                      {columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </SelectControl>
                  </div>
                ))}
              </div>
              {!isMappingComplete(mapping) && (
                <p role="status" className="text-sm text-content-muted">
                  {t("priceImport.mappingHelp")}
                </p>
              )}
            </fieldset>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("priceImport.defaultsTitle")}</CardTitle>
          <CardDescription>{t("priceImport.defaultsHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,13rem),1fr))] gap-2">
            <CurrencySelect
              id={`${uid}-cur`}
              label={t("priceImport.defaultCurrency")}
              value={currency}
              onChange={setCurrency}
            />
            <VocabSelect
              id={`${uid}-cond`}
              label={t("priceImport.defaultCondition")}
              value={condition}
              onChange={setCondition}
              options={PRICE_CONDITION_OPTIONS}
              mainGroupLabel={t("vocab.groupMarket")}
              extraOptions={CONDITION_OPTIONS}
              extraGroupLabel={t("vocab.groupCollector")}
              allowEmpty={false}
            />
            <div>
              <label htmlFor={`${uid}-src`} className="block text-xs text-content-muted">
                {t("priceImport.defaultSource")}
              </label>
              <input
                id={`${uid}-src`}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className={FIELD_CLASS}
              />
            </div>
          </div>
          <div>
            <label htmlFor={`${uid}-dup`} className="block text-xs text-content-muted">
              {t("priceImport.onDuplicate")}
            </label>
            <SelectControl
              id={`${uid}-dup`}
              className={FIELD_CLASS}
              value={onDuplicate}
              onChange={(e) => setOnDuplicate(e.target.value as "skip" | "update")}
            >
              <option value="skip">{t("priceImport.dupSkip")}</option>
              <option value="update">{t("priceImport.dupUpdate")}</option>
            </SelectControl>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button requiresWrite variant="outline" disabled={!ready || run.isPending} onClick={() => run.mutate(false)}>
              {t("priceImport.preview")}
            </Button>
            <Button requiresWrite disabled={!canCommit || run.isPending} onClick={() => run.mutate(true)}>
              {t("priceImport.commit")}
            </Button>
          </div>
          {run.isError && (
            <p role="alert" className="text-sm text-danger-fg">
              {run.error instanceof Error ? run.error.message : t("priceImport.error")}
            </p>
          )}
        </CardContent>
      </Card>

      {report && <ReportCard report={report} />}
    </div>
  );
}

function ReportCard({ report }: { report: PriceImportReport }) {
  const { t } = useTranslation();
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{t(report.committed ? "priceImport.resultTitle" : "priceImport.previewTitle")}</CardTitle>
        <CardDescription role="status">
          {report.committed
            ? t("priceImport.committed", { created: report.created, updated: report.updated })
            : t("priceImport.summary", {
                ok: report.ok,
                duplicates: report.duplicates,
                errors: report.errors,
              })}
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t("priceImport.reportCaption")}</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="py-1 pr-3">{t("priceImport.col.row")}</th>
              <th scope="col" className="py-1 pr-3">{t("priceImport.col.status")}</th>
              <th scope="col" className="py-1 pr-3">{t("priceImport.col.item")}</th>
              <th scope="col" className="py-1 pr-3">{t("priceImport.col.price")}</th>
              <th scope="col" className="py-1">{t("priceImport.col.detail")}</th>
            </tr>
          </thead>
          <tbody>
            {report.rows.map((r) => (
              <tr key={r.row} className="border-b border-border/50">
                <td className="py-1 pr-3">{r.row}</td>
                <td className="py-1 pr-3">{t(`priceImport.status.${r.status}`)}</td>
                <td className="py-1 pr-3">{r.title ?? "—"}</td>
                <td className="py-1 pr-3">{r.price ? <Money amount={r.price} currency={r.currency ?? "USD"} /> : "—"}</td>
                <td className="py-1">{r.error ?? (r.matchedBy ? t("priceImport.matchedBy", { by: r.matchedBy }) : "")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {report.truncated && (
          <p className="mt-2 text-sm text-content-muted">{t("priceImport.truncated")}</p>
        )}
      </CardContent>
    </Card>
  );
}
