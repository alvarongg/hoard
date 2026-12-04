import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ChartReveal, ChartSkeleton } from "../motion/charts";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";
import { ChartDataTable } from "./ChartDataTable";
import type { ChartSeries } from "../../types/chart";

interface ChartContainerProps {
  title: string;
  description: string;
  data: ChartSeries[];
  isLoading?: boolean;
  error?: Error | null;
  onRetry?: () => void;
  children?: ReactNode;
}

/**
 * ChartContainer - accessible wrapper for a chart.
 *
 * Renders a <figure> with <figcaption>; the visual chart (children) is
 * marked aria-hidden, and an equivalent ChartDataTable is exposed inside a
 * <details> disclosure that is reachable by keyboard.
 */
export function ChartContainer({
  title,
  description,
  data,
  isLoading = false,
  error = null,
  onRetry,
  children,
}: ChartContainerProps) {
  const { t } = useTranslation();

  // Empty when there are no points, or every value is missing/zero (blank axes).
  const isEmpty = data.every((s) =>
    s.points.every((p) => !Number.isFinite(p.value) || p.value === 0),
  );

  return (
    <figure className="min-w-0 rounded-lg border border-border p-4">
      <figcaption className="mb-2">
        <span className="block text-base font-semibold text-content">
          {title}
        </span>
        <span className="block text-sm text-content-muted">
          {description}
        </span>
      </figcaption>

      {isLoading && <ChartSkeleton />}
      {error && (
        <ErrorMessage message={t("charts.loadError")} onRetry={onRetry} />
      )}

      {!isLoading && !error && isEmpty && (
        <EmptyState title={t("charts.noData")} />
      )}

      {!isLoading && !error && !isEmpty && (
        <>
          <div aria-hidden="true">
            <ChartReveal>{children}</ChartReveal>
          </div>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-accent-fg hover:underline focus:outline-none focus:ring-2 focus:ring-accent">
              {t("charts.viewDataTable")}
            </summary>
            <div className="mt-2">
              <ChartDataTable caption={title} series={data} />
            </div>
          </details>
        </>
      )}
    </figure>
  );
}
