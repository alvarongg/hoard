import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { useCollections } from "../../hooks/useCollections";
import { useInsuranceReport } from "../../hooks/useRoiReport";
import type { ReportCurrency } from "../../types/roi";

const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD" },
  { value: "ARS", label: "ARS" },
];

export function InsuranceReportPanel() {
  const { t } = useTranslation();
  const collections = useCollections();
  const report = useInsuranceReport();
  const [collectionId, setCollectionId] = useState("");
  const [currency, setCurrency] = useState<ReportCurrency>("USD");

  const options = (collections.data ?? []).map((c) => ({ value: c.id, label: c.name }));
  const generate = (format: "pdf" | "html") =>
    report.mutate({ collectionId, currency, format });

  return (
    <section aria-label={t("insurance.title")} className="mt-8">
      <h2 className="text-lg font-semibold text-gray-900 dark:text-white">
        {t("insurance.title")}
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{t("insurance.description")}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Select
          label={t("insurance.collection")}
          options={options}
          placeholder={t("insurance.selectCollection")}
          value={collectionId}
          onChange={(e) => setCollectionId(e.target.value)}
        />
        <Select
          label={t("roi.currency")}
          options={CURRENCY_OPTIONS}
          value={currency}
          onChange={(e) => setCurrency(e.target.value as ReportCurrency)}
        />
        <Button disabled={!collectionId} isLoading={report.isPending} onClick={() => generate("pdf")}>
          {t("insurance.downloadPdf")}
        </Button>
        <Button variant="secondary" disabled={!collectionId || report.isPending}
          onClick={() => generate("html")}>
          {t("insurance.printable")}
        </Button>
      </div>
      {report.isError && (
        <p role="alert" className="mt-2 text-sm text-red-600">{t("insurance.failed")}</p>
      )}
    </section>
  );
}
