import { useTranslation } from "react-i18next";
import type { Collection } from "../../../types/collection";
import { ItemHistory } from "../ItemHistory";
import { CollectionsPanel } from "./CollectionsPanel";
import { DangerZone } from "./DangerZone";
import { ItemColumn, ItemPanel } from "./ItemPanel";

interface HistoryTabProps {
  itemId: string;
  holding: Collection[];
  others: Collection[];
  onRemoveFromCollection: (collectionId: string) => void;
  onAddToCollection: (collectionId: string, done: () => void) => void;
  onDelete: () => void;
}

/** Audit trail plus the extra settings of the copy: collections and the danger zone. */
export function HistoryTab(props: HistoryTabProps) {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
      <div className="xl:col-span-2">
        <ItemPanel id="item-history" title={t("history.title")}>
          <ItemHistory itemId={props.itemId} />
        </ItemPanel>
      </div>
      <ItemColumn>
        <CollectionsPanel
          holding={props.holding}
          others={props.others}
          onRemove={props.onRemoveFromCollection}
          onAdd={props.onAddToCollection}
        />
        <DangerZone onDelete={props.onDelete} />
      </ItemColumn>
    </div>
  );
}
