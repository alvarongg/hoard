import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useVariants } from "../../hooks/useCatalogSearch";
import { ItemCover } from "../ui/ItemCover";
import { Badge } from "../ui/Badge";
import { PHOTO_GRID } from "../../lib/layout";

function groupSummaries<T extends { title: string; region: string | null; country: string | null; language: string | null; releaseYear?: number | null; variation?: string | null; platform?: string | null }>(
  items: T[],
): Array<{ item: T; count: number }> {
  const groups = new Map<string, Array<T>>();
  for (const v of items) {
    const key = [v.title, v.region, v.country, v.language, v.releaseYear, v.variation, v.platform].join("|");
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  return [...groups.values()].flatMap((m) => (m[0] ? [{ item: m[0], count: m.length }] : []));
}

/** "Otras ediciones": every item sharing the same ``related_items_group``. */
export function VariantsSection({ itemId }: { itemId: string }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data } = useVariants(itemId);
  const others = groupSummaries((data ?? []).filter((v) => !v.isCurrent));
  if (others.length === 0) return null;
  const from = (location.state as { from?: string } | null)?.from;

  return (
    <section aria-labelledby="variants-title" className="mt-2">
      <h2 id="variants-title" className="text-lg font-semibold">
        {t("catalogUx.variants.title")}
      </h2>
      <ul className={`mt-3 ${PHOTO_GRID}`}>
        {others.map(({ item: v, count }) => (
          <li key={v.id} className="h-full">
            <Link
              to={`/catalogs/${v.catalogId}/items/${v.id}`}
              state={{ from }}
              className="flex h-full flex-col gap-2 rounded-lg border border-border p-2 hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ItemCover
                src={v.coverLocalUrl ?? v.coverUrl}
                fallbackSrc={v.coverLocalUrl ? v.coverUrl : null}
                title={v.title}
                size="fluid"
              />
              <span className="line-clamp-2 text-sm font-medium">{v.title}</span>
              <span className="flex flex-wrap gap-1">
                {v.region && <Badge label={v.region} tone="neutral" />}
                {v.country && <Badge label={v.country} tone="neutral" />}
                {v.language && <Badge label={v.language} tone="neutral" />}
                {v.releaseYear && <Badge label={String(v.releaseYear)} tone="neutral" />}
                {count > 1 && <Badge label={`×${count}`} tone="warning" />}
              </span>
              {(v.variation || v.platform) && (
                <span className="truncate text-xs text-content-muted">
                  {[v.platform, v.variation].filter(Boolean).join(" · ")}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
