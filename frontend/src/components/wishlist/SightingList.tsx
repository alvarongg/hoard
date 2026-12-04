import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { RowItem, RowList } from "../motion";
import { Money } from "../ui/Money";
import { MarketplaceLink } from "../ui/MarketplaceTag";
import type { Sighting } from "../../types/wishlist";
import { Badge } from "../ui/Badge";

interface SightingListProps {
  sightings: Sighting[];
  onEdit: (sighting: Sighting) => void;
  onDelete: (sightingId: string) => void;
}

/**
 * SightingList - List component for displaying wishlist item sightings.
 *
 * Features:
 * - Displays price, condition, availability
 * - Shows contact and decision status
 * - Edit and delete actions
 */
export function SightingList({ sightings, onEdit, onDelete }: SightingListProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();

  if (sightings.length === 0) {
    return (
      <p className="text-sm text-content-muted italic">
        {t("wishlist.sightings.empty")}
      </p>
    );
  }

  // Sort sightings by sightedAt descending
  const sortedSightings = [...sightings].sort((a, b) => {
    if (!a.sightedAt) return 1;
    if (!b.sightedAt) return -1;
    return new Date(b.sightedAt).getTime() - new Date(a.sightedAt).getTime();
  });

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return null;
    return new Date(dateStr).toLocaleDateString();
  };

  return (
    <ul className="space-y-3" role="list">
      <RowList count={sortedSightings.length}>
{sortedSightings.map((sighting, index) => (
        <RowItem
          key={sighting.id}
          index={index}
          count={sortedSightings.length}
          className="rounded-lg border border-border bg-surface p-4"
        >
          <div className="flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <span className="text-lg font-semibold text-content">
                  <Money
                    amount={sighting.price}
                    currency={sighting.currency}
                    date={sighting.sightedAt?.slice(0, 10)}
                  />
                </span>
                {sighting.isAvailable ? (
                  <Badge label={t("wishlist.sightings.available")} tone="success" />
                ) : (
                  <Badge label={t("wishlist.sightings.unavailable")} tone="neutral" />
                )}
              </div>

              {sighting.condition && (
                <p className="mt-1 text-sm text-content-muted">
                  {t("wishlist.sightings.condition")}: {sighting.condition}
                </p>
              )}

              {sighting.url && (
                <p className="mt-1 text-sm">
                  <MarketplaceLink url={sighting.url}>
                    {t("wishlist.sightings.viewListing")}
                  </MarketplaceLink>
                </p>
              )}

              <div className="mt-2 flex flex-wrap gap-2 text-xs text-content-muted">
                {sighting.sightedAt && (
                  <span>{t("wishlist.sightings.sighted")}: {formatDate(sighting.sightedAt)}</span>
                )}
                {sighting.contacted && (
                  <Badge
                    label={t("wishlist.sightings.contacted")}
                    tone="neutral"
                    className="text-xs"
                  />
                )}
                {sighting.decision && (
                  <Badge
                    label={t(`wishlist.sightings.decision.${sighting.decision}`)}
                    tone={sighting.decision === "buy" ? "success" : "neutral"}
                    className="text-xs"
                  />
                )}
              </div>
            </div>

            <div className="flex gap-2">
              <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
                onClick={() => onEdit(sighting)}
                className="rounded-md bg-surface-muted px-2 py-1 text-sm text-content hover:bg-surface-strong focus:outline-none focus:ring-2 focus:ring-accent"
                aria-label={t("wishlist.sightings.edit")}
              >
                {t("common.edit")}
              </button>
              <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
                onClick={() => onDelete(sighting.id)}
                className="rounded-md bg-danger-soft px-2 py-1 text-sm text-danger-fg hover:bg-danger-soft focus:outline-none focus:ring-2 focus:ring-danger"
                aria-label={t("wishlist.sightings.delete")}
              >
                {t("common.delete")}
              </button>
            </div>
          </div>
        </RowItem>
      ))}
</RowList>
    </ul>
  );
}
