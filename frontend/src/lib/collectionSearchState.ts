/** Filter state of the owned-items search, serialised in the URL query string. */
import type { FacetName } from "../types/dashboard";

export const FACET_PARAMS: Record<FacetName, string> = {
  collection: "collection",
  kind: "kind",
  platform: "platform",
  region: "region",
  condition: "condition",
  parts: "parts",
  authenticity: "authenticity",
  source: "source",
};

export const FACET_NAMES = Object.keys(FACET_PARAMS) as FacetName[];

export const SORTS = ["recent", "title", "value", "paid", "change", "acquired"] as const;
export type SortKey = (typeof SORTS)[number];

export const RANGE_KEYS = [
  "yearMin",
  "yearMax",
  "paidMin",
  "paidMax",
  "valueMin",
  "valueMax",
  "acquiredFrom",
  "acquiredTo",
] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

const RANGE_PARAMS: Record<RangeKey, string> = {
  yearMin: "year_min",
  yearMax: "year_max",
  paidMin: "paid_min",
  paidMax: "paid_max",
  valueMin: "value_min",
  valueMax: "value_max",
  acquiredFrom: "acquired_from",
  acquiredTo: "acquired_to",
};

export const PAGE_SIZE = 24;

export type TriState = "" | "true" | "false";

export interface MyItemsState {
  q: string;
  facets: Record<FacetName, string[]>;
  ranges: Record<RangeKey, string>;
  toComplete: boolean;
  toImprove: boolean;
  hasPhotos: TriState;
  hasPrice: TriState;
  tags: string[];
  sort: SortKey;
  page: number;
  view: "grid" | "list";
}

export function emptyState(): MyItemsState {
  return {
    q: "",
    facets: Object.fromEntries(FACET_NAMES.map((n) => [n, []])) as unknown as Record<
      FacetName,
      string[]
    >,
    ranges: Object.fromEntries(RANGE_KEYS.map((k) => [k, ""])) as Record<RangeKey, string>,
    toComplete: false,
    toImprove: false,
    hasPhotos: "",
    hasPrice: "",
    tags: [],
    sort: "recent",
    page: 1,
    view: "grid",
  };
}

export function parseState(sp: URLSearchParams): MyItemsState {
  const s = emptyState();
  s.q = sp.get("q") ?? "";
  for (const n of FACET_NAMES) s.facets[n] = sp.getAll(FACET_PARAMS[n]);
  for (const k of RANGE_KEYS) s.ranges[k] = sp.get(RANGE_PARAMS[k]) ?? "";
  s.toComplete = sp.get("to_complete") === "true";
  s.toImprove = sp.get("to_improve") === "true";
  const photos = sp.get("has_photos");
  s.hasPhotos = photos === "true" || photos === "false" ? photos : "";
  const price = sp.get("has_price");
  s.hasPrice = price === "true" || price === "false" ? price : "";
  s.tags = sp.getAll("tag");
  const sort = sp.get("sort");
  s.sort = (SORTS as readonly string[]).includes(sort ?? "") ? (sort as SortKey) : "recent";
  const page = Number.parseInt(sp.get("page") ?? "1", 10);
  s.page = Number.isFinite(page) && page > 0 ? page : 1;
  s.view = sp.get("view") === "list" ? "list" : "grid";
  return s;
}

/** Query string for the page URL (defaults omitted so URLs stay short and shareable). */
export function toParams(s: MyItemsState): URLSearchParams {
  const sp = new URLSearchParams();
  if (s.q.trim()) sp.set("q", s.q.trim());
  for (const n of FACET_NAMES) for (const v of s.facets[n]) sp.append(FACET_PARAMS[n], v);
  for (const k of RANGE_KEYS) if (s.ranges[k] !== "") sp.set(RANGE_PARAMS[k], s.ranges[k]);
  if (s.toComplete) sp.set("to_complete", "true");
  if (s.toImprove) sp.set("to_improve", "true");
  if (s.hasPhotos) sp.set("has_photos", s.hasPhotos);
  if (s.hasPrice) sp.set("has_price", s.hasPrice);
  for (const tag of s.tags) sp.append("tag", tag);
  if (s.sort !== "recent") sp.set("sort", s.sort);
  if (s.page > 1) sp.set("page", String(s.page));
  if (s.view === "list") sp.set("view", "list");
  return sp;
}

/** Same as ``toParams`` plus the paging the API needs, optionally scoped to a collection. */
export function toApiParams(s: MyItemsState, scopeCollectionId?: string): URLSearchParams {
  const sp = toParams(s);
  sp.delete("view");
  if (scopeCollectionId) {
    sp.delete("collection");
    sp.append("collection", scopeCollectionId);
  }
  sp.set("sort", s.sort);
  sp.set("page", String(s.page));
  sp.set("page_size", String(PAGE_SIZE));
  return sp;
}

export function activeFilterCount(s: MyItemsState): number {
  let n = 0;
  for (const f of FACET_NAMES) n += s.facets[f].length;
  for (const k of RANGE_KEYS) if (s.ranges[k] !== "") n += 1;
  if (s.toComplete) n += 1;
  if (s.toImprove) n += 1;
  if (s.hasPhotos) n += 1;
  if (s.hasPrice) n += 1;
  n += s.tags.length;
  return n;
}
