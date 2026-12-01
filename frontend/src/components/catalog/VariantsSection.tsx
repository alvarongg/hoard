import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useVariants } from "../../hooks/useCatalogSearch";
import { ItemCover } from "../ui/ItemCover";
import { Badge } from "../ui/Badge";

/** "Otras ediciones": every item sharing the same ``related_items_group``. */
export function VariantsSection({ itemId }: { itemId: string }) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data } = useVariants(itemId);
  const others = (data ?? []).filter((v) => !v.isCurrent);
  if (others.length === 0) return null;
  const from = (location.state as { from?: string } | null)?.from;

  return (
    <section aria-labelledby="variants-title" className="mt-2">
      <h2 id="variants-title" className="text-lg font-semibold">
        {t("catalogUx.variants.title")}
      </h2>
      <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
        {others.map((v) => (
          <li key={v.id}>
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
