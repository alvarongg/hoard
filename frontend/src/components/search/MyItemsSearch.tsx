import { formatNumber } from "../../lib/format";
import { formatDate } from "../../lib/format";
import { MobileFiltersPanel } from "../ui/MobileFiltersPanel";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { collectionSearchApi } from "../../services/collectionSearchApi";
import { uploadUrl } from "../../services/imagesApi";
import { useCollections } from "../../hooks/useCollections";
import { ItemCover } from "../ui/ItemCover";
import { ItemOriginChips } from "../items/ItemOriginChips";
import { RowItem, RowList } from "../motion";
import { SmartLists } from "./SmartLists";
import { useTags } from "../../hooks/useSmartLists";
import { Badge } from "../ui/shadcn/badge";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { ErrorMessage } from "../ui/ErrorMessage";
import { EmptyState } from "../ui/EmptyState";
import { SUMMARY_KEYS, CONDITION_KEYS } from "../../lib/parts";
import {
  FACET_NAMES,
  RANGE_KEYS,
  SORTS,
  activeFilterCount,
  emptyState,
  parseState,
  toApiParams,
  toParams,
  type MyItemsState,
  type RangeKey,
  type SortKey,
  type TriState,
} from "../../lib/collectionSearchState";
import { pct, usd } from "../dashboard/format";
import { Highlighted } from "../catalog/Highlighted";
import { HitCopies } from "./HitCopies";
import { groupHits } from "../../lib/groupHits";
import type { FacetName, FacetValue, SearchHit } from "../../types/dashboard";
import type { ItemCondition, PartsSummaryCode } from "../../types/item";
import { HORIZONTAL_CARD_GRID, HORIZONTAL_CARD_OWNED } from "../../lib/layout";
import { SelectControl } from "../ui/Select";

interface Props {
  /** Scope the search to one collection (embedded in its page; state stays local). */
  collectionId?: string;
  /** Extra block rendered in the results column (e.g. wishlist cards); gets the search text. */
  renderExtra?: (query: string) => ReactNode;
}

const RANGE_LABEL: Record<RangeKey, string> = {
  yearMin: "mySearch.yearMin",
  yearMax: "mySearch.yearMax",
  paidMin: "mySearch.paidMin",
  paidMax: "mySearch.paidMax",
  valueMin: "mySearch.valueMin",
  valueMax: "mySearch.valueMax",
  acquiredFrom: "mySearch.acquiredFrom",
  acquiredTo: "mySearch.acquiredTo",
};
const RANGE_TYPE: Record<RangeKey, "number" | "date"> = {
  yearMin: "number",
  yearMax: "number",
  paidMin: "number",
  paidMax: "number",
  valueMin: "number",
  valueMax: "number",
  acquiredFrom: "date",
  acquiredTo: "date",
};

function useSearchState(scoped: boolean): [MyItemsState, (next: MyItemsState) => void] {
  const [sp, setSp] = useSearchParams();
  const [local, setLocal] = useState<MyItemsState>(emptyState);
  const urlState = useMemo(() => parseState(sp), [sp]);
  if (scoped) return [local, setLocal];
  return [urlState, (next) => setSp(toParams(next), { replace: true })];
}

export function MyItemsSearch({ collectionId, renderExtra }: Props) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useSearchState(Boolean(collectionId));
  const [qDraft, setQDraft] = useState(state.q);
  const lastQ = useRef(state.q);

  // The URL is the source of truth: a change coming from outside (header box, back button) wins.
  useEffect(() => {
    if (state.q !== lastQ.current) {
      lastQ.current = state.q;
      setQDraft(state.q);
    }
  }, [state.q]);

  // Debounce typing into the filter state (and therefore the URL).
  useEffect(() => {
    if (qDraft === state.q) return;
    const id = window.setTimeout(() => {
      lastQ.current = qDraft;
      setState({ ...state, q: qDraft, page: 1 });
    }, 300);
    return () => window.clearTimeout(id);
  }, [qDraft, state, setState]);

  const params = useMemo(() => toApiParams(state, collectionId), [state, collectionId]);
  const knownTags = useTags().data ?? [];
  const query = useQuery({
    queryKey: ["my-items-search", params.toString()],
    queryFn: () => collectionSearchApi.search(params),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  });

  const update = (patch: Partial<MyItemsState>) => setState({ ...state, ...patch, page: 1 });
  const toggleFacet = (name: FacetName, value: string) => {
    const cur = state.facets[name];
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    update({ facets: { ...state.facets, [name]: next } });
  };

  const facetLabel = (name: FacetName, f: FacetValue): string => {
    switch (name) {
      case "collection":
        return f.label ?? f.value;
      case "condition":
        return t(CONDITION_KEYS[f.value as ItemCondition] ?? "", { defaultValue: f.value });
      case "parts":
        return t(SUMMARY_KEYS[f.value as PartsSummaryCode] ?? "", { defaultValue: f.value });
      case "authenticity":
        return t(`parts.authenticity.${f.value}`, { defaultValue: f.value });
      case "kind":
        return t(`catalogUx.kinds.${f.value}`, { defaultValue: f.value });
      default:
        return f.value;
    }
  };

  const data = query.data;
  const hidden = collectionId ? new Set<FacetName>(["collection"]) : new Set<FacetName>();
  const filterCount = activeFilterCount(state);

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <MobileFiltersPanel count={filterCount}>
      <div role="group" aria-label={t("mySearch.filters")} className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">{t("mySearch.filters")}</h2>
          {filterCount > 0 && (
            <button
              type="button"
              className="text-sm text-accent-fg underline"
              onClick={() => setState({ ...emptyState(), q: state.q, sort: state.sort, view: state.view })}
            >
              {t("mySearch.clear", { count: filterCount })}
            </button>
          )}
        </div>

        <SmartLists
          state={state}
          canSave={filterCount > 0 || state.q.trim() !== ""}
          onApply={(next) => setState({ ...next, sort: next.sort, view: state.view })}
        />

        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">{t("mySearch.goals")}</legend>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={state.toComplete}
              onChange={(e) => update({ toComplete: e.target.checked })}
            />
            {t("parts.incomplete")}
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={state.toImprove}
              onChange={(e) => update({ toImprove: e.target.checked })}
            />
            {t("parts.toImprove")}
          </label>
          <label className="mt-2 flex flex-col gap-1">
            {t("mySearch.photos")}
            <SelectControl
              className="rounded border border-border bg-surface px-2 py-1"
              value={state.hasPhotos}
              onChange={(e) => update({ hasPhotos: e.target.value as TriState })}
            >
              <option value="">{t("mySearch.any")}</option>
              <option value="true">{t("mySearch.withPhotos")}</option>
              <option value="false">{t("mySearch.withoutPhotos")}</option>
            </SelectControl>
          </label>
          <label className="mt-2 flex flex-col gap-1">
            {t("mySearch.price")}
            <SelectControl
              className="rounded border border-border bg-surface px-2 py-1"
              value={state.hasPrice}
              onChange={(e) => update({ hasPrice: e.target.value as TriState })}
            >
              <option value="">{t("mySearch.any")}</option>
              <option value="true">{t("mySearch.withPrice")}</option>
              <option value="false">{t("mySearch.withoutPrice")}</option>
            </SelectControl>
          </label>
        </fieldset>

        {knownTags.length > 0 && (
          <fieldset className="text-sm">
            <legend className="mb-1 font-medium">{t("mySearch.tags")}</legend>
            <ul className="max-h-40 space-y-1 overflow-auto pr-1">
              {knownTags.map((k) => (
                <li key={k.tag}>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={state.tags.some((x) => x.toLowerCase() === k.tag.toLowerCase())}
                      onChange={(e) =>
                        update({
                          tags: e.target.checked
                            ? [...state.tags, k.tag]
                            : state.tags.filter((x) => x.toLowerCase() !== k.tag.toLowerCase()),
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{k.tag}</span>
                    <span className="text-xs text-content-muted">{formatNumber(k.count)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        {data &&
          FACET_NAMES.filter((n) => !hidden.has(n) && (data.facets[n]?.length ?? 0) > 0).map((name) => (
            <fieldset key={name} className="text-sm">
              <legend className="mb-1 font-medium">{t(`mySearch.facet.${name}`)}</legend>
              <ul className="max-h-48 space-y-1 overflow-auto pr-1">
                {data.facets[name].map((f) => (
                  <li key={f.value}>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={state.facets[name].includes(f.value)}
                        onChange={() => toggleFacet(name, f.value)}
                      />
                      <span className="min-w-0 flex-1 truncate">{facetLabel(name, f)}</span>
                      <span className="text-xs text-content-muted">{formatNumber(f.count)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ))}

        <fieldset className="grid min-w-0 grid-cols-[repeat(auto-fit,minmax(min(11rem,100%),1fr))] gap-2 text-sm">
          <legend className="mb-1 font-medium">{t("mySearch.ranges")}</legend>
          {RANGE_KEYS.map((k) => (
            <label key={k} className="flex min-w-0 flex-col gap-0.5 text-xs">
              {t(RANGE_LABEL[k])}
              <input
                type={RANGE_TYPE[k]}
                min={RANGE_TYPE[k] === "number" ? 0 : undefined}
                className="w-full min-w-0 rounded border border-border bg-surface px-2 py-1 text-sm"
                value={state.ranges[k]}
                onChange={(e) => update({ ranges: { ...state.ranges, [k]: e.target.value } })}
              />
            </label>
          ))}
        </fieldset>
      </div>
      </MobileFiltersPanel>

      <section aria-label={t("mySearch.results")} className="min-w-0">
        <h2 className="sr-only">{t("mySearch.results")}</h2>
        <form
          role="search"
          aria-label={t("mySearch.title")}
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            lastQ.current = qDraft;
            setState({ ...state, q: qDraft, page: 1 });
          }}
        >
          <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-sm">
            <span className="max-sm:sr-only">{t("mySearch.query")}</span>
            <input
              type="search"
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder={t("mySearch.placeholder")}
              className="rounded border border-border bg-surface px-3 py-2"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="max-sm:sr-only">{t("mySearch.sort")}</span>
            <SelectControl
              className="rounded border border-border bg-surface px-2 py-2"
              value={state.sort}
              onChange={(e) => update({ sort: e.target.value as SortKey })}
            >
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`mySearch.sorts.${s}`)}
                </option>
              ))}
            </SelectControl>
          </label>
          <div role="group" aria-label={t("mySearch.view")} className="flex gap-1">
            {(["grid", "list"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={state.view === v}
                onClick={() => setState({ ...state, view: v })}
                className={`rounded border px-3 py-2 text-sm ${
                  state.view === v ? "border-accent bg-accent text-white" : "border-border"
                }`}
              >
                {t(`mySearch.views.${v}`)}
              </button>
            ))}
          </div>
        </form>

        <p
          className="mt-3 text-sm text-content-muted max-sm:mt-2"
          role="status"
          aria-live="polite"
          data-testid="search-count"
        >
          {data ? t("mySearch.count", { count: data.total }) : ""}
        </p>

        {renderExtra?.(state.q)}

        {query.isLoading && <LoadingSpinner />}
        {query.error && !data && (
          <ErrorMessage message={t("errors.loadFailed")} onRetry={() => void query.refetch()} />
        )}
        {data && data.items.length === 0 && <EmptyState title={t("mySearch.empty")} description={t("mySearch.emptyHint")} />}
        {data && data.items.length > 0 && (
          <ul
            data-testid="search-results"
            className={
              state.view === "grid"
                ? `mt-3 ${HORIZONTAL_CARD_GRID}`
                : "mt-3 divide-y divide-border rounded-lg border border-border"
            }
          >
            <RowList count={groupHits(data.items).length}>
            {groupHits(data.items).map((copies, index, groups) => (
              <HitCard
                key={copies[0]!.id}
                index={index}
                count={groups.length}
                hit={copies[0]!}
                copies={copies}
                layout={state.view}
                lang={i18n.language}
              />
            ))}
            </RowList>
          </ul>
        )}

        {data && data.pages > 1 && (
          <nav aria-label={t("mySearch.pagination")} className="mt-4 flex items-center justify-center gap-3">
            <button
              type="button"
              className="rounded border border-border px-3 py-1 disabled:opacity-50"
              disabled={state.page <= 1}
              onClick={() => setState({ ...state, page: state.page - 1 })}
            >
              {t("mySearch.prev")}
            </button>
            <span className="text-sm">{t("mySearch.page", { page: data.page, pages: data.pages })}</span>
            <button
              type="button"
              className="rounded border border-border px-3 py-1 disabled:opacity-50"
              disabled={state.page >= data.pages}
              onClick={() => setState({ ...state, page: state.page + 1 })}
            >
              {t("mySearch.next")}
            </button>
          </nav>
        )}
      </section>
    </div>
  );
}

function HitCard({
  hit,
  copies,
  layout,
  lang,
  index,
  count,
}: {
  index: number;
  count: number;
  hit: SearchHit;
  copies: SearchHit[];
  layout: "grid" | "list";
  lang: string;
}) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const collections = useCollections();
  const [target, setTarget] = useState("");
  const add = useMutation({
    mutationFn: () => collectionSearchApi.addToCollection(hit.id, target),
    onSuccess: () => {
      setTarget("");
      void qc.invalidateQueries({ queryKey: ["my-items-search"] });
    },
  });
  const heldIn = new Set(hit.collections.map((c) => c.id));
  const options = (collections.data ?? []).filter((c) => !heldIn.has(c.id));
  const photo = hit.photoPath ? uploadUrl(hit.photoPath) : null;
  const itemPath = `/collections/${hit.collectionId}/items/${hit.id}`;
  const rowClass =
    layout === "grid"
      ? HORIZONTAL_CARD_OWNED
      : "flex gap-3 p-3";
  return (
    <RowItem className={rowClass} index={index} count={count}>
      <ItemCover
        src={photo ?? hit.coverImageUrl}
        fallbackSrc={photo ? hit.coverImageUrl : hit.coverFallbackUrl}
        title={hit.title}
        size="md"
      />
      <div className="flex min-w-0 flex-1 flex-col space-y-1">
        <h3 className="truncate font-semibold">
          <Link to={itemPath} className="text-accent-fg underline hover:text-accent-hover">
            <Highlighted text={hit.title} ranges={hit.highlight?.title} />
          </Link>
        </h3>
        <p className="truncate text-xs text-content-muted">
          {(hit.origin
            ? [hit.edition, hit.serialNumber && `S/N ${hit.serialNumber}`]
            : [hit.catalogName, hit.edition, hit.region, hit.year, hit.serialNumber && `S/N ${hit.serialNumber}`])
            .filter(Boolean)
            .join(" · ")}
        </p>
        <ItemOriginChips origin={hit.origin} />
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{t(CONDITION_KEYS[hit.condition as ItemCondition] ?? "", { defaultValue: hit.condition })}</Badge>
          {hit.partsCode && (
            <Badge variant="outline">
              {t(SUMMARY_KEYS[hit.partsCode as PartsSummaryCode] ?? "", { defaultValue: hit.partsCode })}
            </Badge>
          )}
          {hit.toComplete && <Badge variant="warning">{t("parts.incomplete")}</Badge>}
          {hit.toImprove && <Badge variant="warning">{t("parts.toImprove")}</Badge>}
          {hit.authenticity !== "original" && (
            <Badge variant="destructive">{t(`parts.authenticity.${hit.authenticity}`)}</Badge>
          )}
        </div>
        <p className="text-xs text-content-muted">{hit.collections.map((c) => c.name).join(", ")}</p>
        {copies.length > 1 && <HitCopies copies={copies} />}
        <p className="text-sm">
          {t("mySearch.paid")}: <strong>{usd(hit.paidUsd)}</strong> · {t("mySearch.value")}:{" "}
          <strong>{usd(hit.valueUsd)}</strong>
          {hit.changePct !== null && (
            <span className={hit.changePct >= 0 ? "ml-1 text-success-fg" : "ml-1 text-danger-fg"}>
              {pct(hit.changePct)}
            </span>
          )}
          <span className="ml-1 text-xs text-content-muted">
            {hit.valueSource !== "none" ? t(`mySearch.valueSource.${hit.valueSource}`) : ""}
          </span>
        </p>
        {hit.acquiredAt && (
          <p className="text-xs text-content-muted">
            {t("mySearch.acquired")}: {formatDate(hit.acquiredAt, lang)}
          </p>
        )}
        {options.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <label className="sr-only" htmlFor={`add-${hit.id}`}>
              {t("mySearch.addToLabel", { title: hit.title })}
            </label>
            <SelectControl
              id={`add-${hit.id}`}
              className="min-w-[13rem] flex-1 py-1 pl-2 text-xs"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">{t("mySearch.addTo")}</option>
              {options.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SelectControl>
            <button title={canWrite ? undefined : t("readOnly.actionDisabled")}
              type="button"
              className="rounded border border-border px-2 py-1 text-xs hover:bg-surface-muted disabled:opacity-50"
              disabled={!canWrite || !target || add.isPending}
              onClick={() => add.mutate()}
              aria-label={t("mySearch.addConfirm", { title: hit.title })}
            >
              {t("mySearch.add")}
            </button>
          </div>
        )}
      </div>
    </RowItem>
  );
}
