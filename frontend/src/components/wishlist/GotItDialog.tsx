import { useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";
import { AddToCollectionForm } from "../collector/AddToCollectionForm";
import type { AddToCollectionResult } from "../collector/AddToCollectionForm";
import { itemCopiesApi } from "../../services/itemCopiesApi";
import type { WishlistItem } from "../../types/wishlist";

export type GotItMode = "add" | "link" | "only";

const MODES: GotItMode[] = ["add", "link", "only"];

interface GotItDialogProps {
  item: WishlistItem;
  isOpen: boolean;
  onClose: () => void;
  /** (A) create the collection item now and mark the search as acquired. */
  onAddNow: (result: AddToCollectionResult) => void;
  /** (B) link an item that is already loaded in the collection. */
  onLinkExisting: (collectionItemId: string) => void;
  /** (C) only mark the search as acquired. */
  onMarkOnly: () => void;
  isLoading?: boolean;
  errorMessage?: string | null;
}

/**
 * "Ya lo conseguí": the only way to close a search as acquired. The three outcomes are
 * explicit radio options so nobody has to guess what each button does.
 */
export function GotItDialog({
  item,
  isOpen,
  onClose,
  onAddNow,
  onLinkExisting,
  onMarkOnly,
  isLoading = false,
  errorMessage,
}: GotItDialogProps) {
  const { t } = useTranslation();
  const groupName = useId();
  const [mode, setMode] = useState<GotItMode>("add");
  const [copyId, setCopyId] = useState("");
  const copies = useQuery({
    queryKey: ["wishlist", "copies", item.collectionId, item.catalogItemId],
    queryFn: () =>
      itemCopiesApi.duplicateCheck(item.collectionId, item.catalogItemId),
    enabled: isOpen && mode === "link",
  });
  const options = [
    ...(copies.data?.inCollection ?? []),
    ...(copies.data?.elsewhere ?? []),
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={t("wishlist.gotIt.title")}
      wide
    >
      {isOpen && (
        <div className="space-y-4">
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-content">
              {t("wishlist.gotIt.question")}
            </legend>
            {MODES.map((value) => (
              <label
                key={value}
                className={`flex cursor-pointer gap-3 rounded-md border p-3 ${
                  mode === value
                    ? "border-accent bg-accent-soft"
                    : "border-border"
                }`}
              >
                <input
                  type="radio"
                  name={groupName}
                  value={value}
                  checked={mode === value}
                  onChange={() => setMode(value)}
                  className="mt-1"
                />
                <span>
                  <span className="block text-sm font-medium text-content">
                    {t(`wishlist.gotIt.options.${value}.label`)}
                  </span>
                  <span className="block text-xs text-content-muted">
                    {t(`wishlist.gotIt.options.${value}.help`)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {errorMessage && (
            <p role="alert" className="text-sm text-danger-fg">
              {errorMessage}
            </p>
          )}

          {mode === "add" && (
            <AddToCollectionForm
              catalogItemId={item.catalogItemId}
              fixedCollectionId={
                (item.collections?.length ?? 0) > 1
                  ? undefined
                  : item.collectionId
              }
              allowedCollections={item.collections}
              showWishlistToggle
              isLoading={isLoading}
              onSubmit={onAddNow}
              onCancel={onClose}
            />
          )}

          {mode === "link" && (
            <div className="space-y-3">
              {copies.isLoading && <p role="status">{t("common.loading")}</p>}
              {copies.isSuccess && options.length === 0 && (
                <p role="status" className="text-sm text-content-muted">
                  {t("wishlist.gotIt.noCopies")}
                </p>
              )}
              {options.length > 0 && (
                <Select
                  label={t("wishlist.gotIt.pickCopy")}
                  value={copyId}
                  onChange={(e) => setCopyId(e.target.value)}
                  placeholder={t("wishlist.gotIt.pickCopyPlaceholder")}
                  options={options.map((copy) => ({
                    value: copy.id,
                    label: `${copy.collectionNames.join(", ")} · ${copy.condition}`,
                  }))}
                />
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button requiresWrite
                  type="button"
                  disabled={!copyId}
                  isLoading={isLoading}
                  onClick={() => onLinkExisting(copyId)}
                >
                  {t("wishlist.gotIt.confirmLink")}
                </Button>
              </div>
            </div>
          )}

          {mode === "only" && (
            <div className="space-y-3">
              <p
                role="note"
                className="rounded border border-warning-soft-border bg-warning-soft p-2 text-sm text-warning-soft-fg"
              >
                {t("wishlist.gotIt.onlyWarning")}
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button requiresWrite
                  type="button"
                  isLoading={isLoading}
                  onClick={onMarkOnly}
                >
                  {t("wishlist.gotIt.confirmOnly")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
