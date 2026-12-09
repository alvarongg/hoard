import { ReadOnlyFieldset } from "../components/ui/ReadOnlyFieldset";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/shadcn/tabs";
import { useAuth } from "../hooks/useAuth";
import { GeneralTab } from "./settings/tabs/GeneralTab";
import { AccountTab } from "./settings/tabs/AccountTab";
import { UsersTab } from "./settings/tabs/UsersTab";
import { CatalogsTab } from "./settings/tabs/CatalogsTab";
import { DataTab } from "./settings/tabs/DataTab";
import { ExtensionTab } from "./settings/tabs/ExtensionTab";
import { FxTab } from "./settings/tabs/FxTab";
import { FieldSchemasTab } from "./settings/tabs/FieldSchemasTab";
import { AuditTab } from "./settings/tabs/AuditTab";

const TABS = [
  "general",
  "account",
  "users",
  "catalogs",
  "data",
  "extension",
  "fx",
  "customFields",
  "audit",
] as const;
const ADMIN_TABS: readonly string[] = ["users", "customFields", "audit"];
type TabId = (typeof TABS)[number];

/**
 * Administration module: every configuration function lives here
 * (appearance, language, currency, users, catalogs, data, extension, exchange rates).
 */
export function SettingsPage() {
  const { t } = useTranslation();
  const { tab } = useParams<{ tab?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "admin" || user === null; // user null: isolated render

  const visible = TABS.filter((id) => isAdmin || !ADMIN_TABS.includes(id));
  if (!tab) return <Navigate to="/settings/general" replace />;
  const current: TabId = (visible as readonly string[]).includes(tab)
    ? (tab as TabId)
    : "general";

  return (
    <div>
      <h1 className="text-2xl font-bold text-content">{t("settings.title")}</h1>
      <p className="mt-1 text-content-muted">{t("settings.subtitle")}</p>

      <Tabs
        value={current}
        onValueChange={(v) => navigate(`/settings/${v}`)}
        className="mt-6"
      >
        <TabsList aria-label={t("settings.title")}>
          {visible.map((id) => (
            <TabsTrigger key={id} value={id}>
              {t(`settings.tabs.${id}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="general">{current === "general" && <GeneralTab />}</TabsContent>
        <TabsContent value="account">{current === "account" && <AccountTab />}</TabsContent>
        <TabsContent value="users">{current === "users" && <UsersTab />}</TabsContent>
        <TabsContent value="catalogs">{current === "catalogs" && <ReadOnlyFieldset><CatalogsTab /></ReadOnlyFieldset>}</TabsContent>
        <TabsContent value="data">{current === "data" && <DataTab />}</TabsContent>
        <TabsContent value="extension">{current === "extension" && <ReadOnlyFieldset><ExtensionTab /></ReadOnlyFieldset>}</TabsContent>
        <TabsContent value="fx">{current === "fx" && <ReadOnlyFieldset><FxTab /></ReadOnlyFieldset>}</TabsContent>
        <TabsContent value="customFields">
          {current === "customFields" && <ReadOnlyFieldset><FieldSchemasTab /></ReadOnlyFieldset>}
        </TabsContent>
        <TabsContent value="audit">{current === "audit" && <AuditTab />}</TabsContent>
      </Tabs>
    </div>
  );
}
