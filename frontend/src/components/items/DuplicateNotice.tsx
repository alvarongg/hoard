import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useDuplicateCheck } from "../../hooks/useItemCopies";
import { describeApiError } from "../../lib/apiErrors";
import { CONDITION_KEYS } from "../../lib/parts";
import { collectionItemsApi } from "../../services/collectionItemsApi";
import type { CollectionItem } from "../../types/item";
import type { DuplicateCopy } from "../../types/itemCopies";
import { Presence } from "../motion";
import { Button } from "../ui/Button";

interface DuplicateNoticeProps {
  collectionId: string;
  catalogItemId: string;
  /** Called once an existing copy was linked to the collection. */
  onShared: (item: CollectionItem) => void;
}

/**
 * Shown while adding an item that is already owned: offers to reuse the existing copy
 * (shared between collections) or to keep going and register a new, separate copy.
 */
export function DuplicateNotice({ collectionId, catalogItemId, onShared }: DuplicateNoticeProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const check = useDuplicateCheck(collectionId, catalogItemId);
  const share = useMutation<CollectionItem, Error, string>({
    mutationFn: (itemId) => collectionItemsApi.addToCollection(itemId, collectionId),
    onSuccess: (item) => {
      qc.invalidateQueries({ queryKey: ["collections"] });
      qc.invalidateQueries({ queryKey: ["items"] });
      qc.invalidateQueries({ queryKey: ["duplicate-check"] });
      onShared(item);
    },
  });
  const data = check.data;
  const show = Boolean(data?.hasDuplicates);

  return (
    <Presence show={show}>
      {data && (
        <section
          aria-labelledby="duplicate-title"
          className="rounded-lg border border-warning-soft-border bg-warning-soft p-4 text-sm text-warning-soft-fg"
        >
          <h3 id="duplicate-title" className="font-semibold">
            {t("copies.duplicateTitle")}
          </h3>
          {data.inCollection.length > 0 && (
            <p className="mt-1">
              {t("copies.alreadyHere", { count: data.inCollection.length, next: data.inCollection.length + 1 })}
            </p>
          )}
          {data.elsewhere.length > 0 && (
            <>
              <p className="mt-1">{t("copies.alreadyElsewhere", { count: data.elsewhere.length })}</p>
              <ul className="mt-2 flex flex-col gap-2">
                {data.elsewhere.map((copy) => (
                  <ElsewhereRow
                    key={copy.id}
                    copy={copy}
                    busy={share.isPending}
                    onUse={() => share.mutate(copy.id)}
                  />
                ))}
              </ul>
            </>
          )}
          <p className="mt-2">{t("copies.orNewCopy")}</p>
          {share.error && (
            <p role="alert" className="mt-1 text-danger-fg">
              {describeApiError(share.error, t, t("addItem.error"))}
            </p>
          )}
        </section>
      )}
    </Presence>
  );
}

function ElsewhereRow({
  copy,
  busy,
  onUse,
}: {
  copy: DuplicateCopy;
  busy: boolean;
  onUse: () => void;
}) {
  const { t } = useTranslation();
  const where = copy.collectionNames.join(", ");
  return (
    <li className="flex flex-wrap items-center gap-3">
      <span>
        {t("copies.existingCopy", { where, condition: t(CONDITION_KEYS[copy.condition]) })}
      </span>
      <Button type="button" variant="secondary" isLoading={busy} onClick={onUse}>
        {t("copies.useExisting")}
      </Button>
    </li>
  );
}
