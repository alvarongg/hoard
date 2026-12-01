import { useTranslation } from "react-i18next";
import { PriceImportWizard } from "../components/priceImport/PriceImportWizard";

export function PriceImportPage() {
  const { t } = useTranslation();
  return (
    <main>
      <h1 className="text-2xl font-bold text-content">{t("priceImport.title")}</h1>
      <p className="mt-1 text-content-muted">{t("priceImport.subtitle")}</p>
      <div className="mt-4">
        <PriceImportWizard />
      </div>
    </main>
  );
}
