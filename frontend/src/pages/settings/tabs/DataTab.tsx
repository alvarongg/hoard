import { useCanWrite } from "../../../hooks/useCanWrite";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Card, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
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

interface DataLinkCardProps {
  to: string;
  title: string;
  hint: string;
  disabled: boolean;
  disabledReason: string;
}

/** One destination card: the whole card is the link; disabled ones keep the same look, muted. */
function DataLinkCard({ to, title, hint, disabled, disabledReason }: DataLinkCardProps) {
  const body = (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className={disabled ? "text-content-muted" : "text-content"}>{title}</CardTitle>
        <CardDescription>{hint}</CardDescription>
      </CardHeader>
    </Card>
  );
  if (disabled) {
    return (
      <div aria-disabled="true" title={disabledReason} className="h-full opacity-60">
        {body}
      </div>
    );
  }
  return (
    <NavLink
      to={to}
      className="block h-full rounded-lg hover:[&>div]:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
    >
      {body}
    </NavLink>
  );
}

export function DataTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const canWrite = useCanWrite();
  return (
    <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {LINKS.map((l) => (
        <DataLinkCard
          key={l.to}
          to={l.to}
          title={t(l.key)}
          hint={t(l.hint)}
          disabled={!canWrite && WRITE_LINKS.includes(l.to)}
          disabledReason={t("readOnly.actionDisabled")}
        />
      ))}
    </div>
    {user?.role === "admin" && <WipeCollectionCard />}
    </div>
  );
}
