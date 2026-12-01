/** Search/filter state of the catalog views, serialised in the URL query string. */

export const MULTI_KEYS = [
  "kind",
  "brand",
  "region",
  "country",
  "platform",
  "variation",
  "publisher",
  "developer",
  "genre",
  "language",
  "label",
  "format",
] as const;
export type MultiKey = (typeof MULTI_KEYS)[number];

export const PAGE_SIZE = 48;
export const SORTS = ["title", "year_desc", "year_asc", "recent"] as const;
export type SortKey = (typeof SORTS)[number];

export interface SearchState {
  q: string;
  multi: Record<MultiKey, string[]>;
  yearMin: number | null;
  yearMax: number | null;
  unlicensed: boolean;
  sort: SortKey;
  page: number;
}

export function emptyState(): SearchState {
  return {
    q: "",
    multi: Object.fromEntries(MULTI_KEYS.map((k) => [k, []])) as unknown as Record<
      MultiKey,
      string[]
    >,
    yearMin: null,
    yearMax: null,
    unlicensed: false,
    sort: "title",
    page: 1,
  };
}

function intOrNull(raw: string | null): number | null {
  if (raw === null || raw === "") return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : null;
}

export function parseSearchState(sp: URLSearchParams): SearchState {
  const state = emptyState();
  state.q = sp.get("q") ?? "";
  for (const key of MULTI_KEYS) state.multi[key] = sp.getAll(key);
  state.yearMin = intOrNull(sp.get("ymin"));
  state.yearMax = intOrNull(sp.get("ymax"));
  state.unlicensed = sp.get("unlicensed") === "1";
  const sort = sp.get("sort");
  state.sort = (SORTS as readonly string[]).includes(sort ?? "") ? (sort as SortKey) : "title";
  state.page = Math.max(1, intOrNull(sp.get("page")) ?? 1);
  return state;
}

/** Query-string for the browser URL (defaults omitted). */
export function toUrlParams(state: SearchState): URLSearchParams {
  const sp = new URLSearchParams();
  if (state.q) sp.set("q", state.q);
  for (const key of MULTI_KEYS) for (const v of state.multi[key]) sp.append(key, v);
  if (state.yearMin !== null) sp.set("ymin", String(state.yearMin));
  if (state.yearMax !== null) sp.set("ymax", String(state.yearMax));
  if (state.unlicensed) sp.set("unlicensed", "1");
  if (state.sort !== "title") sp.set("sort", state.sort);
  if (state.page > 1) sp.set("page", String(state.page));
  return sp;
}

export const GAME_KINDS = ["videogame", "console", "accessory"];
export const MEDIA_KINDS = ["music_vinyl", "music_cd", "book"];

export function showRegion(kinds: string[]): boolean {
  return kinds.length === 0 || kinds.some((k) => GAME_KINDS.includes(k));
}

export function showCountry(kinds: string[]): boolean {
  return kinds.length === 0 || kinds.some((k) => MEDIA_KINDS.includes(k));
}

/** Facets to request: global set + the ones specific to a single selected kind. */
export function facetsFor(state: SearchState, catalogId: string | undefined): string[] {
  if (catalogId) {
    return [
      "platform", "region", "variation", "year", "publisher", "developer",
      "genre", "language", "unlicensed", "country",
    ];
  }
  const facets = ["kind", "brand", "year"];
  const kinds = state.multi.kind;
  if (showRegion(kinds)) facets.push("region");
  if (showCountry(kinds)) facets.push("country");
  if (kinds.length === 1) {
    const kind = kinds[0] ?? "";
    if (GAME_KINDS.includes(kind)) facets.push("platform");
    else if (kind === "book") facets.push("language", "publisher");
    else facets.push("label", "format");
  }
  return facets;
}

/** Query-string for the API. */
export function toApiQuery(
  state: SearchState,
  opts: { catalogId?: string; collectionId?: string; facets?: boolean } = {},
): string {
  const sp = new URLSearchParams();
  if (state.q) sp.set("q", state.q);
  if (opts.catalogId) sp.set("catalog_id", opts.catalogId);
  if (opts.collectionId) sp.set("collection_id", opts.collectionId);
  for (const key of MULTI_KEYS) for (const v of state.multi[key]) sp.append(key, v);
  if (state.yearMin !== null) sp.set("year_min", String(state.yearMin));
  if (state.yearMax !== null) sp.set("year_max", String(state.yearMax));
  if (state.unlicensed) sp.set("unlicensed", "true");
  sp.set("sort", state.sort);
  sp.set("skip", String((state.page - 1) * PAGE_SIZE));
  sp.set("limit", String(PAGE_SIZE));
  if (opts.facets !== false) sp.set("facets", facetsFor(state, opts.catalogId).join(","));
  return sp.toString();
}

export function activeFilterCount(state: SearchState): number {
  let n = 0;
  for (const key of MULTI_KEYS) n += state.multi[key].length;
  if (state.yearMin !== null || state.yearMax !== null) n += 1;
  if (state.unlicensed) n += 1;
  return n;
}

export function withFilterChange(state: SearchState, patch: Partial<SearchState>): SearchState {
  return { ...state, ...patch, page: patch.page ?? 1 };
}
