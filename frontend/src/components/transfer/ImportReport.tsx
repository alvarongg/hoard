import { useTranslation } from "react-i18next";
import type { BatchImportResult } from "../../types/transfer";

interface ImportReportProps {
  report: BatchImportResult;
}

export function ImportReport({ report }: ImportReportProps) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="import-report-heading">
      <h3
        id="import-report-heading"
        className="mb-2 text-sm font-semibold text-content"
      >
        {t("import.report")}
      </h3>
      <ul className="text-sm text-content">
        <li>
          {t("import.toCreate")}: {report.createdCount}
        </li>
        <li>
          {t("import.toUpdate")}: {report.updatedCount}
        </li>
        <li>
          {t("import.toSkip")}: {report.skippedCount}
        </li>
      </ul>
      {report.errors.length > 0 && (
        <div className="mt-2">
          <p className="text-sm font-medium text-danger-fg">
            {t("import.partialErrors")}
          </p>
          <ul className="text-sm text-danger-fg" role="list">
            {report.errors.map((e, i) => (
              <li key={i}>
                {t("import.errorRow", { row: e.row })}: {e.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
