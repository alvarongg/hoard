import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { withFilterChange, type SearchState } from "../../lib/catalogSearchState";
import { SelectControl } from "../ui/Select";

const COMMIT_DELAY_MS = 400;

interface PhotoAndPriceFiltersProps {
  state: SearchState;
  onChange: (next: SearchState) => void;
}

function toNumber(raw: string): number | null {
  if (raw.trim() === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** "With / without photo" selector and a latest-price (USD) range. */
export function PhotoAndPriceFilters({ state, onChange }: PhotoAndPriceFiltersProps) {
  const { t } = useTranslation();
  const [min, setMin] = useState(state.priceMin?.toString() ?? "");
  const [max, setMax] = useState(state.priceMax?.toString() ?? "");
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => setMin(state.priceMin?.toString() ?? ""), [state.priceMin]);
  useEffect(() => setMax(state.priceMax?.toString() ?? ""), [state.priceMax]);
  useEffect(() => {
    const nextMin = toNumber(min);
    const nextMax = toNumber(max);
    if (nextMin === latest.current.priceMin && nextMax === latest.current.priceMax) return;
    const id = setTimeout(
      () => onChange(withFilterChange(latest.current, { priceMin: nextMin, priceMax: nextMax })),
      COMMIT_DELAY_MS,
    );
    return () => clearTimeout(id);
  }, [min, max, onChange]);

  const photoValue = state.hasPhoto === null ? "" : state.hasPhoto ? "1" : "0";

  return (
    <>
      <div className="flex flex-col gap-1 text-sm">
        <label htmlFor="facet-photo" className="font-semibold">
          {t("catalogUx.filters.photo")}
        </label>
        <SelectControl
          id="facet-photo"
          className="rounded border border-border bg-surface px-2 py-1"
          value={photoValue}
          onChange={(e) =>
            onChange(
              withFilterChange(state, {
                hasPhoto: e.target.value === "" ? null : e.target.value === "1",
              }),
            )
          }
        >
          <option value="">{t("catalogUx.filters.photoAny")}</option>
          <option value="1">{t("catalogUx.filters.photoWith")}</option>
          <option value="0">{t("catalogUx.filters.photoWithout")}</option>
        </SelectControl>
      </div>
      <fieldset className="min-w-0 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">{t("catalogUx.filters.price")}</legend>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <label className="flex flex-col gap-1">
            {t("catalogUx.filters.priceMin")}
            <input
              type="number"
              min={0}
              inputMode="decimal"
              className="rounded border border-border bg-surface px-2 py-1"
              value={min}
              onChange={(e) => setMin(e.target.value)}
            />
          </label>
          <label className="flex flex-col gap-1">
            {t("catalogUx.filters.priceMax")}
            <input
              type="number"
              min={0}
              inputMode="decimal"
              className="rounded border border-border bg-surface px-2 py-1"
              value={max}
              onChange={(e) => setMax(e.target.value)}
            />
          </label>
        </div>
      </fieldset>
    </>
  );
}
