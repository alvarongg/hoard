import { useTranslation } from "react-i18next";
import { formatPercent, percentTrend, type PercentTrend } from "../../lib/formatPercent";

interface PercentValueProps {
  value: string | number | null | undefined;
  /** Text when the value is unknown (e.g. "--"); defaults to an em dash. */
  unavailable?: string;
  className?: string;
}

const TREND_STYLE: Record<PercentTrend, { color: string; arrow: string }> = {
  up: { color: "text-success-fg", arrow: "▲" },
  down: { color: "text-danger-fg", arrow: "▼" },
  flat: { color: "text-content-muted", arrow: "▬" },
};

/** A percentage with sign, colour and an arrow, so the trend never depends on colour alone. */
export function PercentValue({ value, unavailable = "—", className = "" }: PercentValueProps) {
  const { i18n } = useTranslation();
  const text = formatPercent(value, i18n?.language);
  const trend = percentTrend(value);
  if (text === null || trend === null) {
    return <span className={`text-content-muted ${className}`}>{unavailable}</span>;
  }
  const { color, arrow } = TREND_STYLE[trend];
  return (
    <span className={`${color} ${className}`}>
      <span aria-hidden="true" className="mr-1 text-[0.7em]">{arrow}</span>
      {text}
    </span>
  );
}
