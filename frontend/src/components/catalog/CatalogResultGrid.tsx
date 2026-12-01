import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { CatalogSearchCard } from "../../types/catalogSearch";
import { ItemCover } from "../ui/ItemCover";
import { Badge } from "../ui/Badge";
import { Highlighted } from "./Highlighted";
import { CardGrid, CardItem } from "../motion";
import { rememberScroll } from "../../lib/scrollRestore";

interface CatalogResultGridProps {
  items: CatalogSearchCard[];
  /** Show the catalog name on each card (global search). */
  showCatalog?: boolean;
}

/** "NA · PAL · JP" chips when the card stands for several regional variants. */
function RegionChips({ item }: { item: CatalogSearchCard }) {
  const { t } = useTranslation();
  const regions = [
    ...new Set((item.variants ?? []).map((v) => v.region).filter((r): r is string => !!r)),
  ];
  if ((item.variantCount ?? 1) <= 1 || regions.length === 0) {
    return item.region ? <Badge label={item.region} tone="neutral" /> : null;
  }
  return (
    <>
      {regions.map((r) => (
        <Badge key={r} label={r} tone={r === item.region ? "success" : "neutral"} />
      ))}
      <span className="sr-only">
        {t("catalogUx.regional.count", { count: item.variantCount })}
      </span>
    </>
  );
}

/** Responsive photo grid: more columns on wide (16:9) and landscape-tablet screens. */
export function CatalogResultGrid({
  items,
  showCatalog = true,
}: CatalogResultGridProps) {
  const { t } = useTranslation();
  const location = useLocation();
  const from = `${location.pathname}${location.search}`;

  return (
    <ul
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8"
      aria-label={t("catalogUx.results")}
    >
      <CardGrid count={items.length}>
        {items.map((item, index) => (
          <CardItem as="li" key={item.id} index={index} count={items.length}>
            <Link
              to={`/catalogs/${item.catalogId}/items/${item.id}`}
              state={{ from }}
              onClick={() => rememberScroll(from)}
              className="group flex h-full flex-col gap-2 rounded-lg border border-border bg-surface p-2 shadow-sm hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              <ItemCover
                src={item.coverLocalUrl ?? item.coverUrl}
                fallbackSrc={item.coverLocalUrl ? item.coverUrl : null}
                title={item.title}
                size="fluid"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="line-clamp-2 text-sm font-semibold text-content">
                  <Highlighted
                    text={item.title}
                    ranges={item.highlight?.title}
                  />
                </span>
                <span className="flex flex-wrap gap-1">
                  <RegionChips item={item} />
                  {item.country && !item.variantCount && (
                    <Badge label={item.country} tone="neutral" />
                  )}
                  {(item.pendingImages ?? 0) > 0 && (
                    <Badge label={t("wishlist.pendingImages", { count: item.pendingImages })} tone="warning" />
                  )}
                  {item.releaseYear && (
                    <Badge label={String(item.releaseYear)} tone="neutral" />
                  )}
                </span>
                {(item.platform || (showCatalog && item.catalogName)) && (
                  <span className="truncate text-xs text-content-muted">
                    {[item.platform, showCatalog ? item.catalogName : null]
                      .filter((v, i, a) => v && a.indexOf(v) === i)
                      .join(" · ")}
                  </span>
                )}
                {item.variation && (
                  <span className="truncate text-xs text-content-muted">
                    {item.variation}
                  </span>
                )}
              </div>
            </Link>
          </CardItem>
        ))}
      </CardGrid>
    </ul>
  );
}
