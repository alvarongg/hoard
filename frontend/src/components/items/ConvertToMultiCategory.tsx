import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { collectionsApi } from "../../services/collectionsApi";
import { describeApiError } from "../../lib/apiErrors";
import { Button } from "../ui/Button";
import { AnimatedCollapse } from "../motion";

interface ConvertToMultiCategoryProps {
  collectionId: string;
  /** Called once the collection is multi-category, so the add can be retried. */
  onConverted: () => void;
}

/** Explicit, confirmed conversion of a single-category collection (never automatic). */
export function ConvertToMultiCategory({ collectionId, onConverted }: ConvertToMultiCategoryProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const convert = useMutation({
    mutationFn: () => collectionsApi.update(collectionId, { collectionType: "multi_category" }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["collections"] });
      onConverted();
    },
  });

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border p-3 text-sm">
      {!confirming && (
        <Button requiresWrite type="button" variant="secondary" onClick={() => setConfirming(true)}>
          {t("addItem.convert.button")}
        </Button>
      )}
      <AnimatedCollapse open={confirming}>
        <p>{t("addItem.convert.explain")}</p>
        <div className="mt-2 flex gap-2">
          <Button requiresWrite type="button" isLoading={convert.isPending} onClick={() => convert.mutate()}>
            {t("addItem.convert.confirm")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      </AnimatedCollapse>
      {convert.error && (
        <p role="alert" className="text-danger-fg">
          {describeApiError(convert.error, t, t("errors.saveFailed"))}
        </p>
      )}
    </div>
  );
}
