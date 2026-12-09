import { useCanWrite } from "../../../hooks/useCanWrite";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { OfficialCatalogList } from "../../../components/catalog/OfficialCatalogList";
import { CatalogStructureGraph } from "../CatalogStructureGraph";
import { MirrorCard } from "../../../components/catalog/MirrorCard";
import { PartTypesCard } from "../../../components/catalog/PartTypesCard";
import { useAuth } from "../../../hooks/useAuth";

export function CatalogsTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canWrite = useCanWrite();
  const isAdmin = user?.role === "admin" || user === null; // user null: isolated render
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
            {canWrite ? (
              <NavLink to="/catalogs/manage" className="text-accent-fg underline">
                {t("settings.createCatalog")}
              </NavLink>
            ) : (
              <span aria-disabled="true" title={t("readOnly.actionDisabled")} className="text-content-muted">
                {t("settings.createCatalog")}
              </span>
            )}
            {canWrite ? (
              <NavLink to="/settings/catalog-import" className="text-accent-fg underline">
                {t("settings.importCatalog")}
              </NavLink>
            ) : (
              <span aria-disabled="true" title={t("readOnly.actionDisabled")} className="text-content-muted">
                {t("settings.importCatalog")}
              </span>
            )}
          </div>
          <p className="mt-3 text-xs text-content-muted">{t("catalogLibrary.generateNote")}</p>
        </CardContent>
      </Card>
      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>{t("catalogUx.mirror.title")}</CardTitle>
            <CardDescription>{t("catalogUx.mirror.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <MirrorCard />
          </CardContent>
        </Card>
      )}
      {isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>{t("partTypes.title")}</CardTitle>
            <CardDescription>{t("partTypes.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <PartTypesCard />
          </CardContent>
        </Card>
      )}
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
