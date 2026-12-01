/** Convert between the search page state and the filter a smart list stores. */
import {
  RANGE_KEYS,
  emptyState,
  type MyItemsState,
  type SortKey,
  SORTS,
} from "./collectionSearchState";
import type { SmartListFilter } from "../types/smartList";

const triToBool = (v: string): boolean | null => (v === "true" ? true : v === "false" ? false : null);
const boolToTri = (v: boolean | null): "" | "true" | "false" =>
  v === true ? "true" : v === false ? "false" : "";
const num = (v: string): number | null => (v === "" || Number.isNaN(Number(v)) ? null : Number(v));

export function stateToFilter(s: MyItemsState): SmartListFilter {
  return {
    q: s.q.trim() || null,
    collectionIds: s.facets.collection,
    kinds: s.facets.kind,
    platforms: s.facets.platform,
    regions: s.facets.region,
    countries: [],
    yearMin: num(s.ranges.yearMin),
    yearMax: num(s.ranges.yearMax),
    conditions: s.facets.condition,
    parts: s.facets.parts,
    authenticity: s.facets.authenticity,
    toComplete: s.toComplete ? true : null,
    toImprove: s.toImprove ? true : null,
    sources: s.facets.source,
    paidMin: num(s.ranges.paidMin),
    paidMax: num(s.ranges.paidMax),
    valueMin: num(s.ranges.valueMin),
    valueMax: num(s.ranges.valueMax),
    acquiredFrom: s.ranges.acquiredFrom || null,
    acquiredTo: s.ranges.acquiredTo || null,
    hasPhotos: triToBool(s.hasPhotos),
    hasPrice: triToBool(s.hasPrice),
    tags: s.tags,
    sort: s.sort,
  };
}

export function filterToState(f: SmartListFilter, base: MyItemsState = emptyState()): MyItemsState {
  const s = emptyState();
  s.view = base.view;
  s.q = f.q ?? "";
  s.facets.collection = f.collectionIds;
  s.facets.kind = f.kinds;
  s.facets.platform = f.platforms;
  s.facets.region = f.regions;
  s.facets.condition = f.conditions;
  s.facets.parts = f.parts;
  s.facets.authenticity = f.authenticity;
  s.facets.source = f.sources;
  const ranges: Record<(typeof RANGE_KEYS)[number], unknown> = {
    yearMin: f.yearMin,
    yearMax: f.yearMax,
    paidMin: f.paidMin,
    paidMax: f.paidMax,
    valueMin: f.valueMin,
    valueMax: f.valueMax,
    acquiredFrom: f.acquiredFrom,
    acquiredTo: f.acquiredTo,
  };
  for (const k of RANGE_KEYS) s.ranges[k] = ranges[k] == null ? "" : String(ranges[k]);
  s.toComplete = f.toComplete === true;
  s.toImprove = f.toImprove === true;
  s.hasPhotos = boolToTri(f.hasPhotos);
  s.hasPrice = boolToTri(f.hasPrice);
  s.tags = f.tags;
  s.sort = (SORTS as readonly string[]).includes(f.sort) ? (f.sort as SortKey) : "recent";
  return s;
}

