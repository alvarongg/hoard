import { useTranslation } from "react-i18next";
import type { Catalog } from "../../types/catalog";

interface AutoCatalogsPreviewProps {
  catalogs: Catalog[];
  selectedSubCategoryIds: string[];
}

/** Lists the catalogs that will be linked automatically to the selected sub-categories. */
export function AutoCatalogsPreview({
  catalogs,
  selectedSubCategoryIds,
}: AutoCatalogsPreviewProps) {
  const { t } = useTranslation();
  if (selectedSubCategoryIds.length === 0) return null;

  const matching = catalogs.filter(
    (catalog) =>
      catalog.isActive && selectedSubCategoryIds.includes(catalog.subCategoryId),
  );

  return (
    <section aria-live="polite" className="rounded-md bg-surface-muted p-3 text-sm">
      <h3 className="font-medium text-content">
        {t("collections.form.autoCatalogsTitle")}
      </h3>
      {matching.length === 0 ? (
        <p className="text-content-muted">{t("collections.form.autoCatalogsNone")}</p>
      ) : (
        <ul className="mt-1 list-disc pl-5 text-content">
          {matching.map((catalog) => (
            <li key={catalog.id}>{catalog.name}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
