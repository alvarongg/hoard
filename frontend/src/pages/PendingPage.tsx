import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { PendingCard } from "../components/pending/PendingCard";
import { PendingCompleteDialog } from "../components/pending/PendingCompleteDialog";
import { RowItem, RowList } from "../components/motion";
import { usePending } from "../hooks/useCollectorWorkflow";
import { fieldSpec } from "../lib/pendingFields";
import type { Pending } from "../types/collectorWorkflow";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { Select } from "../components/ui/Select";

const ENTITY_TYPES = ["supplier", "catalog", "catalog_item", "collection_item"] as const;
const PAGE_SIZE = 20;

export function PendingPage() {
  const { t } = useTranslation();
  const { data: pendings = [], isLoading, isError } = usePending();
  const [type, setType] = useState("");
  const [field, setField] = useState("");
  const [collection, setCollection] = useState("");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [editing, setEditing] = useState<Pending | null>(null);

  const collections = useMemo(() => {
    const names = new Map<string, string>();
    for (const p of pendings) {
      const e = p.entity;
      if (e?.collectionId && e.collectionName) names.set(e.collectionId, e.collectionName);
    }
    return [...names].map(([value, label]) => ({ value, label }));
  }, [pendings]);

  const fieldOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of pendings) {
      for (const f of p.missingFields) {
        const key = fieldSpec(p.entityType, f).labelKey;
        seen.set(f, key ? t(key) : f);
      }
    }
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [pendings, t]);

  if (isLoading) return <LoadingSpinner />;
  if (isError) return <ErrorMessage message={t("common.error")} />;

  const filtered = pendings.filter(
    (p) =>
      (!type || p.entityType === type) &&
      (!field || p.missingFields.includes(field)) &&
      (!collection || p.entity?.collectionId === collection),
  );
  const shown = filtered.slice(0, visible);
  const typeOptions = ENTITY_TYPES.map((v) => ({
    value: v,
    label: `${t(`pending.entity.${v}`)} (${pendings.filter((p) => p.entityType === v).length})`,
  })).filter((o) => !o.label.endsWith("(0)"));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("pending.title")}</h1>
      <p className="text-sm text-content-muted">{t("pending.description")}</p>

      {pendings.length === 0 ? (
        <EmptyState title={t("pending.empty")} />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select label={t("pending.filterType")} value={type} placeholder={t("pending.all")}
              options={typeOptions} onChange={(e) => { setType(e.target.value); setVisible(PAGE_SIZE); }} />
            <Select label={t("pending.filterField")} value={field} placeholder={t("pending.all")}
              options={fieldOptions} onChange={(e) => { setField(e.target.value); setVisible(PAGE_SIZE); }} />
            {collections.length > 0 && (
              <Select label={t("pending.filterCollection")} value={collection} placeholder={t("pending.all")}
                options={collections} onChange={(e) => { setCollection(e.target.value); setVisible(PAGE_SIZE); }} />
            )}
          </div>
          <p role="status" className="text-sm text-content-muted">
            {t("pending.count", { shown: shown.length, total: filtered.length })}
          </p>
          {filtered.length === 0 ? (
            <EmptyState title={t("pending.noMatch")} />
          ) : (
            <Card>
              <ul className="flex flex-col gap-3">
                <RowList count={shown.length}>
                  {shown.map((p, index) => (
                    <RowItem
                      key={p.id}
                      index={index}
                      count={shown.length}
                      className="border-b border-border pb-3"
                    >
                      <PendingCard pending={p} onComplete={setEditing} />
                    </RowItem>
                  ))}
                </RowList>
              </ul>
              {filtered.length > visible && (
                <Button type="button" variant="secondary" onClick={() => setVisible((v) => v + PAGE_SIZE)}>
                  {t("pending.showMore")}
                </Button>
              )}
            </Card>
          )}
        </>
      )}
      <PendingCompleteDialog pending={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
