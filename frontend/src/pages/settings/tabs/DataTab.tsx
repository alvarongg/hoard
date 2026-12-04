import { useCanWrite } from "../../../hooks/useCanWrite";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { useAuth } from "../../../hooks/useAuth";
import { WipeCollectionCard } from "../WipeCollectionCard";

const LINKS = [
  { to: "/import", key: "navigation.import", hint: "settings.importHint" },
  { to: "/price-import", key: "priceImport.title", hint: "priceImport.subtitle" },
  { to: "/export", key: "navigation.export", hint: "settings.exportHint" },
  { to: "/settings/backups", key: "navigation.backups", hint: "settings.backupsHint" },
] as const;

/** Destinations that write data: unavailable to read-only accounts. */
const WRITE_LINKS: readonly string[] = ["/import", "/price-import"];

export function DataTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canWrite = useCanWrite();
  return (
    <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {LINKS.map((l) => (
        <Card key={l.to}>
          <CardHeader>
            <CardTitle>
              {canWrite || !WRITE_LINKS.includes(l.to) ? (
                <NavLink to={l.to} className="text-accent-fg underline">
                  {t(l.key)}
                </NavLink>
              ) : (
                <span aria-disabled="true" title={t("readOnly.actionDisabled")} className="text-content-muted">
                  {t(l.key)}
                </span>
              )}
            </CardTitle>
            <CardDescription>{t(l.hint)}</CardDescription>
          </CardHeader>
          <CardContent />
        </Card>
      ))}
    </div>
    {user?.role === "admin" && <WipeCollectionCard />}
    </div>
  );
}
