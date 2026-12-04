import { useTranslation } from "react-i18next";
import type { ItemEditForm } from "../../../hooks/useItemEditForm";
import type { FieldSchema } from "../../../types/fieldSchema";
import type { CollectionItem } from "../../../types/item";
import { ItemLocationSection } from "../../locations/ItemLocationSection";
import { Button } from "../../ui/Button";
import { LoadingSpinner } from "../../ui/LoadingSpinner";
import { CopiesComparison } from "../CopiesComparison";
import { CustomFieldsEditor } from "../CustomFieldsEditor";
import { ItemAttachments } from "../ItemAttachments";
import { ItemPhotoManager } from "../ItemPhotoManager";
import { ItemRelations } from "../ItemRelations";
import { PartsEditor } from "../PartsEditor";
import { TagsEditor } from "../TagsEditor";
import { DetailsPanel } from "./DetailsPanel";
import { GoalsPanel, type TemplatePart } from "./GoalsPanel";
import { ItemColumn, ItemColumns, ItemPanel } from "./ItemPanel";

interface GeneralTabProps {
  item: CollectionItem;
  collectionId: string;
  form: ItemEditForm;
  template: TemplatePart[];
  partsLoading: boolean;
  fieldSchemas: FieldSchema[];
  onSave: () => void;
  isSaving: boolean;
  onSaveParts: () => void;
  isSavingParts: boolean;
}

/** Basics of the copy in three columns: data and goals, parts and place, media and links. */
export function GeneralTab(props: GeneralTabProps) {
  const { item, collectionId, form, template, fieldSchemas } = props;
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <CopiesComparison itemId={item.id} collectionId={collectionId} />
      <ItemColumns>
        <ItemColumn>
          <DetailsPanel form={form} supplierName={item.supplierName} />
          <GoalsPanel form={form} template={template} onSave={props.onSave} isSaving={props.isSaving} />
        </ItemColumn>
        <ItemColumn>
          <section aria-labelledby="item-parts">
            <h2 id="item-parts" className="sr-only">
              {t("parts.title")}
            </h2>
            {props.partsLoading ? (
              <LoadingSpinner />
            ) : (
              <>
                <PartsEditor template={template} value={form.partState} onChange={form.setPartState} />
                <div className="mt-3">
                  <Button requiresWrite onClick={props.onSaveParts} isLoading={props.isSavingParts}>
                    {t("itemPage.saveParts")}
                  </Button>
                </div>
              </>
            )}
          </section>
          <div className="[&>section]:mt-0">
            <ItemLocationSection itemId={item.id} locationId={item.locationId} />
          </div>
          <ItemPanel id="item-tags" title={t("tags.title")}>
            <TagsEditor tags={form.tags} onChange={form.setTags} />
          </ItemPanel>
          {fieldSchemas.length > 0 && (
            <ItemPanel id="item-custom" title={t("customFields.title")}>
              <CustomFieldsEditor fields={fieldSchemas} values={form.custom} onChange={form.setCustom} />
            </ItemPanel>
          )}
        </ItemColumn>
        <ItemColumn>
          <ItemPhotoManager itemId={item.id} partKeys={template.map((p) => p.key)} />
          <ItemAttachments itemId={item.id} />
          <ItemRelations itemId={item.id} />
        </ItemColumn>
      </ItemColumns>
    </div>
  );
}
