import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCollectionCatalogItems } from "../../hooks/useCollectionCatalogItems";
import { useWishlist } from "../../hooks/useWishlist";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

const MAX_OPTIONS = 50;

interface AddToWishlistDialogProps {
  collectionId: string;
  isOpen: boolean;
  onClose: () => void;
}

/** Pick a catalog item of the collection's catalogs and wish for it in this collection. */
export function AddToWishlistDialog({ collectionId, isOpen, onClose }: AddToWishlistDialogProps) {
  const { t } = useTranslation();
  const { items, isLoading } = useCollectionCatalogItems(collectionId);
  const { create } = useWishlist({ collectionId });
  const [filter, setFilter] = useState("");
  const [selectedId, setSelectedId] = useState("");

  const options = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    const matches = needle
      ? items.filter((i) => i.title.toLowerCase().includes(needle))
      : items;
    return matches.slice(0, MAX_OPTIONS);
  }, [items, filter]);

  const close = () => {
    setFilter("");
    setSelectedId("");
    onClose();
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedId) return;
    create.mutate({ collectionId, catalogItemId: selectedId }, { onSuccess: close });
  };

  return (
    <Modal isOpen={isOpen} onClose={close} title={t("collectionWishlist.addTitle")}>
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Input
          label={t("collectionWishlist.search")}
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        <fieldset className="max-h-64 overflow-auto rounded-md border border-border p-2">
          <legend className="px-1 text-sm font-medium">{t("collectionWishlist.choose")}</legend>
          {isLoading && <p className="text-sm">{t("common.loading")}</p>}
          {!isLoading && options.length === 0 && (
            <p className="text-sm text-content-muted">{t("collectionWishlist.noMatches")}</p>
          )}
          <ul className="space-y-1">
            {options.map((item) => (
              <li key={item.id}>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="wishlist-catalog-item"
                    value={item.id}
                    checked={selectedId === item.id}
                    onChange={() => setSelectedId(item.id)}
                  />
                  {item.title}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
        {create.error && (
          <p role="alert" className="text-sm text-danger-fg">
            {t("errors.saveFailed")}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button requiresWrite type="submit" disabled={!selectedId || create.isPending}>
            {t("collectionWishlist.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
