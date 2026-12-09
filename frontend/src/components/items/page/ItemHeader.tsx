import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useLocationTree } from "../../../hooks/useLocations";
import { flattenLocations } from "../../../lib/locationTree";
import { CONDITION_KEYS } from "../../../lib/parts";
import { uploadUrl } from "../../../services/imagesApi";
import type { CollectionItem } from "../../../types/item";
import { ItemCover } from "../../ui/ItemCover";
import { ItemBadges } from "../ItemBadges";
import { ItemOriginChips } from "../ItemOriginChips";

interface ItemHeaderProps {
  item: CollectionItem;
  /** Transient status text (saved...), announced politely. */
  message: string | null;
}

const FACT = "flex h-7 min-w-0 max-w-full items-center rounded-md border border-border bg-surface-muted px-2 text-xs text-content";

/** Fixed head of the page: cover, title, origin chips, status and location. */
export function ItemHeader({ item, message }: ItemHeaderProps) {
  const { t } = useTranslation();
  const tree = useLocationTree();
  const place = flattenLocations(tree.data ?? []).find((o) => o.id === item.locationId);
  return (
    <header className="mt-3 flex flex-wrap items-start gap-4">
      <ItemCover
        src={item.primaryImagePath ? uploadUrl(item.primaryImagePath) : item.catalogCoverImageUrl}
        fallbackSrc={item.primaryImagePath ? item.catalogCoverImageUrl : item.catalogCoverFallbackUrl}
        title={item.catalogTitle ?? ""}
        size="lg"
      />
      <div className="min-w-0 flex-1">
        <h1 className="line-clamp-2 break-words text-xl font-bold text-content sm:text-2xl" title={item.catalogTitle ?? undefined}>{item.catalogTitle}</h1>
        {item.catalogName && <p className="text-sm text-content-muted">{item.catalogName}</p>}
        <ItemOriginChips origin={item.origin} className="mt-1" />
        <ItemBadges item={item} />
        <ul className="mt-2 flex flex-wrap items-center gap-2" aria-label={t("itemTabs.facts")}>
          <li className={FACT}>
            {t("items.condition")}: {t(CONDITION_KEYS[item.condition])}
          </li>
          {place && item.locationId && (
            <li className={FACT}>
              <span className="shrink-0">{t("locations.itemSection.title")}:&nbsp;</span>
              <Link
                className="min-w-0 truncate text-accent-fg hover:underline"
                to={`/locations/${item.locationId}`}
                title={place.label}
              >
                {place.label}
              </Link>
            </li>
          )}
        </ul>
        <p role="status" className="mt-2 min-h-5 text-sm text-success-soft-fg">
          {message}
        </p>
      </div>
    </header>
  );
}
