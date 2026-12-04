import { useTranslation } from "react-i18next";
import type { WishlistItem } from "../../types/wishlist";
import { Button } from "../ui/Button";

interface OwnershipNoticeProps {
  item: WishlistItem;
  /** One click: add the owned copy to this wishlist's collection. */
  onAddCopy?: (wishlistId: string, collectionItemId: string) => void;
  busy?: boolean;
}

/**
 * "Adquirido" when a copy is already held in the collection; offers adding an owned copy
 * of the same item; for another edition of the same game only shows a notice.
 */
export function OwnershipNotice({ item, onAddCopy, busy }: OwnershipNoticeProps) {
  const { t } = useTranslation();
  const own = item.ownership;
  if (!own || own.state === "none") return null;

  if (own.state === "owned") {
    if (item.isAcquired || own.inCollection) {
      return (
        <p role="status" className="mt-2 text-sm font-medium text-success-fg">
          {t("wishlist.ownership.acquired")}
        </p>
      );
    }
    return (
      <div role="status" className="mt-2 rounded border border-accent-soft-border bg-accent-soft p-2 text-sm">
        <p>{t("wishlist.ownership.owned")}</p>
        {onAddCopy && own.collectionItemId && (
          <Button requiresWrite
            type="button"
            className="mt-1"
            isLoading={busy}
            onClick={() => onAddCopy(item.id, own.collectionItemId as string)}
          >
            {t("wishlist.ownership.addCopy")}
          </Button>
        )}
      </div>
    );
  }

  return (
    <p role="status" className="mt-2 rounded border border-warning-soft-border bg-warning-soft p-2 text-sm text-warning-soft-fg">
      {t("wishlist.ownership.edition", { edition: own.editionLabel ?? "" })}
    </p>
  );
}
