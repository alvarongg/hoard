import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { collectionSearchApi } from "../../services/collectionSearchApi";
import { useWishlist } from "../../hooks/useWishlist";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { emptyState, toApiParams } from "../../lib/collectionSearchState";
import { matchesSearch } from "../../lib/wishlistList";
import { formatCurrency } from "../../lib/money";
import { CONDITION_KEYS } from "../../lib/parts";
import {
  STORE_CHECK_DEBOUNCE_MS,
  STORE_CHECK_MAX_LISTED,
  STORE_CHECK_MIN_CHARS,
  computeVerdict,
  type StoreVerdict,
} from "../../lib/storeCheck";
import type { SearchHit } from "../../types/dashboard";
import type { ItemCondition } from "../../types/item";
import type { WishlistItem } from "../../types/wishlist";

/** Same limit/filters as WishlistPage so both share one cached request. */
const WISHLIST_LIMIT = 500;

const TONE: Record<StoreVerdict["kind"], string> = {
  owned: "border-success bg-success-soft text-success-soft-fg",
  wanted: "border-warning bg-warning-soft text-warning-soft-fg",
  none: "border-border bg-surface-muted text-content",
  unknown: "border-danger bg-danger-soft text-danger-soft-fg",
};
const ICON: Record<StoreVerdict["kind"], string> = { owned: "✓", wanted: "★", none: "✗", unknown: "?" };

function ownedDetail(hit: SearchHit, t: (k: string, o?: Record<string, unknown>) => string): string {
  const where = hit.collections.map((c) => c.name).join(", ") || t("storeCheck.noCollection");
  const state = t(CONDITION_KEYS[hit.condition as ItemCondition] ?? "", { defaultValue: hit.condition });
  return t("storeCheck.ownedDetail", { collection: where, condition: state });
}

function wantedDetail(item: WishlistItem, t: (k: string, o?: Record<string, unknown>) => string): string {
  const low = item.lowestSighting;
  if (low) {
    return t("storeCheck.wantedPrice", { price: formatCurrency(low.price, low.currency ?? "USD") });
  }
  return t("storeCheck.wantedNoPrice");
}

function Verdict({ verdict }: { verdict: StoreVerdict }) {
  const { t } = useTranslation();
  const firstOwned = verdict.owned[0];
  const firstWanted = verdict.wanted[0];
  const headline = t(`storeCheck.verdict.${verdict.kind}`);
  let detail = "";
  if (verdict.kind === "owned" && firstOwned) detail = ownedDetail(firstOwned, t);
  if (verdict.kind === "wanted" && firstWanted) detail = wantedDetail(firstWanted, t);
  if (verdict.kind === "unknown") detail = t("storeCheck.unknownHint");
  return (
    <div className={`rounded-xl border-2 p-4 ${TONE[verdict.kind]}`}>
      <p className="flex items-center gap-3 text-2xl font-bold leading-tight">
        <span aria-hidden="true" className="text-3xl">{ICON[verdict.kind]}</span>
        {headline}
      </p>
      {detail && <p className="mt-2 break-words text-base">{detail}</p>}
      {verdict.kind === "owned" && verdict.owned.length > 1 && (
        <p className="mt-1 text-base">{t("storeCheck.copies", { count: verdict.owned.length })}</p>
      )}
      {verdict.kind === "owned" && verdict.wanted.length > 0 && (
        <p className="mt-1 text-base">{t("storeCheck.alsoWanted")}</p>
      )}
    </div>
  );
}

const ROW_LINK = "flex min-h-11 items-center break-words rounded px-1 py-2 text-base text-accent-fg underline";

function MatchList({ verdict }: { verdict: StoreVerdict }) {
  const { t } = useTranslation();
  const owned = verdict.owned.slice(0, STORE_CHECK_MAX_LISTED);
  const wanted = verdict.wanted.slice(0, STORE_CHECK_MAX_LISTED);
  if (owned.length === 0 && wanted.length === 0) return null;
  return (
    <ul className="mt-2 divide-y divide-border">
      {owned.map((hit) => (
        <li key={`o-${hit.id}`}>
          <Link to={`/collections/${hit.collectionId}/items/${hit.id}`} className={ROW_LINK}>
            {t("storeCheck.rowOwned", { title: hit.title })}
          </Link>
        </li>
      ))}
      {wanted.map((item) => (
        <li key={`w-${item.id}`}>
          <Link to={`/wishlist/${item.id}`} className={ROW_LINK}>
            {t("storeCheck.rowWanted", { title: item.catalogTitle ?? item.id.slice(0, 8) })}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * "Do I already have it?" box for use inside a shop: one big search field over
 * the wishlist and the owned items, answered with a large verdict.
 */
export function StoreCheck() {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const debounced = useDebouncedValue(text.trim(), STORE_CHECK_DEBOUNCE_MS);
  const active = debounced.length >= STORE_CHECK_MIN_CHARS;
  const settling = text.trim() !== debounced;

  const wishlist = useWishlist({ includeAcquired: false, limit: WISHLIST_LIMIT });
  const owned = useQuery({
    queryKey: ["store-check-owned", debounced],
    queryFn: () => collectionSearchApi.search(toApiParams({ ...emptyState(), q: debounced })),
    enabled: active,
    staleTime: 30 * 1000,
  });

  const wanted = useMemo(
    () => (active ? (wishlist.data ?? []).filter((i) => matchesSearch(i, debounced)) : []),
    [active, wishlist.data, debounced],
  );
  const loading = active && (settling || owned.isLoading || (wishlist.isLoading && !wishlist.data));
  const verdict = computeVerdict(owned.data?.items, wanted, !owned.isError);

  return (
    <section aria-label={t("storeCheck.title")} className="rounded-xl border border-border bg-surface p-3 shadow-sm">
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="store-check-input" className="block text-base font-semibold">
          {t("storeCheck.title")}
        </label>
        <div className="mt-2 flex items-stretch gap-2">
          <div className="relative min-w-0 flex-1">
            <input
              id="store-check-input"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect="off"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("storeCheck.placeholder")}
              className="h-14 w-full rounded-lg border border-border bg-surface px-4 pr-12 text-base"
            />
            {text && (
              <button
                type="button"
                onClick={() => setText("")}
                aria-label={t("storeCheck.clear")}
                className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-xl text-content-muted"
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
          </div>
          <Link
            to="/scan"
            className="flex h-14 min-w-14 items-center justify-center rounded-lg border border-border px-3 text-base font-medium"
          >
            {t("storeCheck.scan")}
          </Link>
        </div>
      </form>
      <div role="status" aria-live="polite" className="mt-3">
        {!active && <p className="text-base text-content-muted">{t("storeCheck.hint")}</p>}
        {loading && <p className="text-base text-content-muted">{t("storeCheck.loading")}</p>}
        {active && !loading && (
          <>
            <Verdict verdict={verdict} />
            <MatchList verdict={verdict} />
          </>
        )}
      </div>
    </section>
  );
}
