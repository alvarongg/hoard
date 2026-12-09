import { formatNumber } from "../../lib/format";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  MULTI_KEYS,
  activeFilterCount,
  showCountry,
  showRegion,
  withFilterChange,
  type MultiKey,
  type SearchState,
} from "../../lib/catalogSearchState";
import type { CatalogSearchResponse, FacetValue } from "../../types/catalogSearch";
import { YearRange } from "./YearRange";
import { PhotoAndPriceFilters } from "./PhotoAndPriceFilters";

const VISIBLE = 8;

interface CatalogFiltersProps {
  state: SearchState;
  data: CatalogSearchResponse | undefined;
  mode: "global" | "catalog";
  onChange: (next: SearchState) => void;
}

interface GroupProps {
  name: MultiKey;
  legend: string;
  values: FacetValue[];
  selected: string[];
  format?: (value: string) => string;
  onToggle: (name: MultiKey, value: string) => void;
}

function FacetGroup({ name, legend, values, selected, format, onToggle }: GroupProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  // Keep selected values visible even when the facet no longer lists them.
  const merged = [
    ...values,
    ...selected.filter((s) => !values.some((v) => v.value === s)).map((s) => ({ value: s, count: 0 })),
  ];
  if (merged.length === 0) return null;
  const shown = expanded ? merged : merged.slice(0, VISIBLE);
  return (
    <fieldset className="min-w-0 border-0 p-0" data-testid={`facet-${name}`}>
      <legend className="mb-1 text-sm font-semibold text-content">{legend}</legend>
      <ul className="flex flex-col gap-1">
        {shown.map((v) => {
          const id = `facet-${name}-${v.value}`;
          return (
            <li key={v.value} className="flex items-center gap-2 text-sm">
              <input
                id={id}
                type="checkbox"
                checked={selected.includes(v.value)}
                onChange={() => onToggle(name, v.value)}
              />
              <label htmlFor={id} className="flex min-w-0 flex-1 justify-between gap-2">
                <span className="truncate">{format ? format(v.value) : v.value}</span>
                <span className="text-content-muted" aria-label={formatNumber(v.count)}>
                  {formatNumber(v.count)}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      {merged.length > VISIBLE && (
        <button
          type="button"
          className="mt-1 text-sm text-accent-fg underline"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
        >
          {expanded ? t("catalogUx.filters.showLess") : t("catalogUx.filters.showMore", { count: merged.length - VISIBLE })}
        </button>
      )}
    </fieldset>
  );
}

const GLOBAL_ORDER: MultiKey[] = [
  "kind", "brand", "region", "country", "platform", "language", "publisher", "label", "format",
];
const CATALOG_ORDER: MultiKey[] = [
  "platform", "region", "country", "variation", "publisher", "developer", "genre", "language",
];

export function CatalogFilters({ state, data, mode, onChange }: CatalogFiltersProps) {
  const { t } = useTranslation();
  const facets = (data?.facets ?? {}) as Record<string, FacetValue[]>;
  const kinds = state.multi.kind;

  const toggle = (name: MultiKey, value: string) => {
    const current = state.multi[name];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    onChange(withFilterChange(state, { multi: { ...state.multi, [name]: next } }));
  };

  const order = mode === "catalog" ? CATALOG_ORDER : GLOBAL_ORDER;
  const visibleKeys = order.filter((key) => {
    if (key === "region") return showRegion(kinds);
    if (key === "country") return showCountry(kinds);
    return MULTI_KEYS.includes(key);
  });
  const unlicensedCount = (facets.unlicensed as unknown as { unlicensed?: number } | undefined)
    ?.unlicensed;

  return (
    <form
      className="flex flex-col gap-5"
      aria-label={t("catalogUx.filters.title")}
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{t("catalogUx.filters.title")}</h2>
        {activeFilterCount(state) > 0 && (
          <button
            type="button"
            className="text-sm text-accent-fg underline"
            onClick={() =>
              onChange({
                ...withFilterChange(state, {}),
                multi: Object.fromEntries(MULTI_KEYS.map((k) => [k, []])) as unknown as SearchState["multi"],
                yearMin: null,
                yearMax: null,
                unlicensed: false,
                hasPhoto: null,
                priceMin: null,
                priceMax: null,
              })
            }
          >
            {t("catalogUx.filters.clear")}
          </button>
        )}
      </div>

      {visibleKeys.map((key) => (
        <FacetGroup
          key={key}
          name={key}
          legend={t(`catalogUx.filters.${key}`)}
          values={facets[key] ?? []}
          selected={state.multi[key]}
          format={key === "kind" ? (v) => t(`catalogUx.kinds.${v}`, { defaultValue: v }) : undefined}
          onToggle={toggle}
        />
      ))}

      <fieldset className="min-w-0 border-0 p-0">
        <legend className="mb-1 text-sm font-semibold">{t("catalogUx.filters.year")}</legend>
        <YearRange
          min={data?.yearRange?.min ?? null}
          max={data?.yearRange?.max ?? null}
          valueMin={state.yearMin}
          valueMax={state.yearMax}
          onChange={(min, max) => onChange(withFilterChange(state, { yearMin: min, yearMax: max }))}
        />
      </fieldset>

      <PhotoAndPriceFilters state={state} onChange={onChange} />

      {mode === "catalog" && (
        <div className="flex items-center gap-2 text-sm">
          <input
            id="facet-unlicensed"
            type="checkbox"
            checked={state.unlicensed}
            onChange={(e) => onChange(withFilterChange(state, { unlicensed: e.target.checked }))}
          />
          <label htmlFor="facet-unlicensed">
            {t("catalogUx.filters.unlicensed")}
            {typeof unlicensedCount === "number" ? ` (${unlicensedCount})` : ""}
          </label>
        </div>
      )}
    </form>
  );
}
