import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

interface YearRangeProps {
  /** Bounds available in the data (from the backend facet). */
  min: number | null;
  max: number | null;
  valueMin: number | null;
  valueMax: number | null;
  onChange: (min: number | null, max: number | null) => void;
}

/** Two linked range sliders (keyboard accessible) committing after a short pause. */
export function YearRange({ min, max, valueMin, valueMax, onChange }: YearRangeProps) {
  const { t } = useTranslation();
  const lo = min ?? 1970;
  const hi = max ?? new Date().getFullYear();
  const [from, setFrom] = useState(valueMin ?? lo);
  const [to, setTo] = useState(valueMax ?? hi);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => setFrom(valueMin ?? lo), [valueMin, lo]);
  useEffect(() => setTo(valueMax ?? hi), [valueMax, hi]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const commit = (nextFrom: number, nextTo: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => onChange(nextFrom <= lo ? null : nextFrom, nextTo >= hi ? null : nextTo),
      350,
    );
  };

  if (min === null || max === null || min >= max) {
    return <p className="text-sm text-content-muted">{t("catalogUx.filters.noYears")}</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span>
          {t("catalogUx.filters.yearFrom")}: <strong>{from}</strong>
        </span>
        <input
          type="range"
          min={lo}
          max={hi}
          value={from}
          aria-label={t("catalogUx.filters.yearFrom")}
          onChange={(e) => {
            const v = Math.min(Number(e.target.value), to);
            setFrom(v);
            commit(v, to);
          }}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        <span>
          {t("catalogUx.filters.yearTo")}: <strong>{to}</strong>
        </span>
        <input
          type="range"
          min={lo}
          max={hi}
          value={to}
          aria-label={t("catalogUx.filters.yearTo")}
          onChange={(e) => {
            const v = Math.max(Number(e.target.value), from);
            setTo(v);
            commit(from, v);
          }}
        />
      </label>
    </div>
  );
}
