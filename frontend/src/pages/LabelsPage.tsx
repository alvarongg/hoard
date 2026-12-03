import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { LabelSheet } from "../components/locations/LabelSheet";
import { locationsApi } from "../services/locationsApi";
import { isLabelSize, LABEL_SIZE_ORDER, type LabelSize } from "../lib/labelSizes";
import { parseIdList } from "../lib/locationTree";
import type { Label, LabelRef } from "../types/location";
import { SelectControl } from "../components/ui/Select";

export function LabelsPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const refs: LabelRef[] = [
    ...parseIdList(params.get("l")).map((id) => ({ kind: "location" as const, id })),
    ...parseIdList(params.get("i")).map((id) => ({ kind: "item" as const, id })),
  ];
  const sizeParam = params.get("size");
  const size: LabelSize = isLabelSize(sizeParam) ? sizeParam : "medium";

  const labels = useQuery<Label[], Error>({
    queryKey: ["labels", refs],
    queryFn: () => locationsApi.labels(refs),
    enabled: refs.length > 0,
  });

  const setSize = (next: LabelSize) => {
    const copy = new URLSearchParams(params);
    copy.set("size", next);
    setParams(copy, { replace: true });
  };

  const withTitle = (body: React.ReactNode) => (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("labels.title")}</h1>
      {body}
    </div>
  );
  if (refs.length === 0) {
    return withTitle(<EmptyState title={t("labels.nothing")} description={t("labels.nothingHint")} />);
  }
  if (labels.isLoading) return withTitle(<LoadingSpinner />);
  if (labels.isError || !labels.data) return withTitle(<ErrorMessage message={t("common.error")} />);

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("labels.title")}</h1>
        <label className="flex flex-col gap-1 text-sm">
          {t("labels.size")}
          <SelectControl
            value={size}
            onChange={(e) => setSize(e.target.value as LabelSize)}
            className="rounded border border-border bg-surface px-2 py-1"
          >
            {LABEL_SIZE_ORDER.map((s) => (
              <option key={s} value={s}>{t(`labels.sizes.${s}`)}</option>
            ))}
          </SelectControl>
        </label>
        <Button onClick={() => window.print()}>{t("labels.print")}</Button>
      </div>
      <p className="no-print text-sm text-content-muted">{t("labels.hint")}</p>
      <LabelSheet labels={labels.data} size={size} />
      <ul className="no-print flex flex-col gap-1 text-sm">
        {labels.data.map((label) => (
          <li key={`${label.kind}-${label.id}`} className="flex flex-wrap items-center gap-3">
            <span className="font-medium">{label.title}</span>
            {(["png", "svg"] as const).map((fmt) => (
              <a
                key={fmt}
                className="text-accent-fg hover:underline"
                href={`/api/qr/${label.kind}/${label.id}.${fmt}`}
                download
                aria-label={t("labels.download", { format: fmt.toUpperCase(), title: label.title })}
              >
                {fmt.toUpperCase()}
              </a>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
