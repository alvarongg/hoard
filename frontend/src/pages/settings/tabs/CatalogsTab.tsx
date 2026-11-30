import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { OfficialCatalogList } from "../../../components/catalog/OfficialCatalogList";
import { CatalogStructureGraph } from "../CatalogStructureGraph";

export function CatalogsTab() {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("catalogLibrary.title")}</CardTitle>
          <CardDescription>{t("catalogLibrary.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <OfficialCatalogList />
          <div className="mt-4 flex flex-wrap gap-4 text-sm">
            <NavLink to="/catalogs/manage" className="text-accent underline">
              {t("settings.createCatalog")}
            </NavLink>
            <NavLink to="/settings/catalog-import" className="text-accent underline">
              {t("settings.importCatalog")}
            </NavLink>
          </div>
          <p className="mt-3 text-xs text-content-muted">{t("catalogLibrary.generateNote")}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.structure")}</CardTitle>
          <CardDescription>{t("settings.structureHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CatalogStructureGraph />
        </CardContent>
      </Card>
    </div>
  );
}
