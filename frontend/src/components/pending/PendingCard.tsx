import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { fieldSpec, ownedItemTarget, pendingTarget } from "../../lib/pendingFields";
import type { Pending } from "../../types/collectorWorkflow";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ItemCover } from "../ui/ItemCover";

interface PendingCardProps {
  pending: Pending;
  onComplete: (pending: Pending) => void;
}

const LINK_CLASS = "font-medium text-accent-fg underline-offset-2 hover:underline";

/** One pending: WHAT it refers to, WHAT is missing, and how to open / complete it. */
export function PendingCard({ pending, onComplete }: PendingCardProps) {
  const { t } = useTranslation();
  const entity = pending.entity;
  const exists = entity?.exists ?? false;
  const title = entity?.title ?? t("pending.unknownEntity");
  const target = pendingTarget(pending);
  const owned = ownedItemTarget(pending);
  const meta = [entity?.catalogName, entity?.region, entity?.year].filter(Boolean);

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
      {pending.entityType === "catalog_item" && (
        <ItemCover
          src={entity?.coverUrl}
          fallbackSrc={entity?.coverFallbackUrl}
          title={title}
          size="sm"
        />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge label={t(`pending.entityOne.${pending.entityType}`)} tone="neutral" />
          {target ? (
            <Link to={target} className={LINK_CLASS}>
              {title}
            </Link>
          ) : (
            <span className="font-medium">{title}</span>
          )}
        </div>
        {meta.length > 0 && (
          <p className="text-sm text-content-muted">{meta.join(" · ")}</p>
        )}
        {(entity?.collectionName || entity?.subCategoryName) && (
          <div className="flex flex-wrap gap-1">
            {entity?.collectionName && <Badge label={entity.collectionName} tone="neutral" />}
            {entity?.subCategoryName && <Badge label={entity.subCategoryName} tone="neutral" />}
          </div>
        )}
        {!exists && <p className="text-sm text-danger-fg">{t("pending.gone")}</p>}
        <div className="flex flex-wrap items-center gap-1" aria-label={t("pending.missing")}>
          <span className="text-sm text-content-muted">{t("pending.missing")}:</span>
          {pending.missingFields.map((field) => {
            const key = fieldSpec(pending.entityType, field).labelKey;
            return <Badge key={field} label={key ? t(key) : field} tone="warning" />;
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 sm:flex-col">
        {exists && (
          <Button requiresWrite type="button" onClick={() => onComplete(pending)} className="min-h-11">
            {t("pending.complete")}
          </Button>
        )}
        {target && (
          <Link to={target} className="inline-flex min-h-11 items-center justify-center rounded border border-border px-3 text-sm">
            {t("pending.openItem")}
          </Link>
        )}
        {owned && (
          <Link to={owned} className="inline-flex min-h-11 items-center justify-center rounded border border-border px-3 text-sm">
            {t("pending.openOwned")}
          </Link>
        )}
      </div>
    </div>
  );
}
