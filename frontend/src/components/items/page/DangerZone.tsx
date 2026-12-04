import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../ui/Button";
import { ItemPanel } from "./ItemPanel";

interface DangerZoneProps {
  onDelete: () => void;
}

/** Destructive actions of the copy; deleting asks for an explicit confirmation. */
export function DangerZone({ onDelete }: DangerZoneProps) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  return (
    <ItemPanel id="item-danger" title={t("itemTabs.danger")} className="border-danger-soft-border">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-danger-soft-fg">{t("itemPage.deleteConfirm")}</span>
          <Button requiresWrite variant="danger" onClick={onDelete}>
            {t("itemPage.deleteYes")}
          </Button>
          <Button variant="secondary" onClick={() => setConfirming(false)}>
            {t("common.cancel")}
          </Button>
        </div>
      ) : (
        <Button requiresWrite variant="danger" onClick={() => setConfirming(true)}>
          {t("itemPage.deleteCopy")}
        </Button>
      )}
    </ItemPanel>
  );
}
