import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useRelations } from "../../hooks/useItemExtras";
import { collectionSearchApi } from "../../services/collectionSearchApi";
import { RELATION_TYPES, type RelationType } from "../../types/itemExtras";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

interface ItemRelationsProps {
  itemId: string;
}

const MIN_QUERY_LENGTH = 2;
const SEARCH_PAGE_SIZE = 8;
const SEARCH_DEBOUNCE_MS = 250;

/** Links between separate owned copies: game <-> manual <-> box <-> DLC <-> console. */
export function ItemRelations({ itemId }: ItemRelationsProps) {
  const { t } = useTranslation();
  const relations = useRelations(itemId);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [type, setType] = useState<RelationType>("manual");
  const [error, setError] = useState<string | null>(null);
  const q = useDebouncedValue(text.trim(), SEARCH_DEBOUNCE_MS);

  const candidates = useQuery({
    queryKey: ["relation-candidates", q],
    queryFn: () =>
      collectionSearchApi.search(new URLSearchParams({ q, page_size: String(SEARCH_PAGE_SIZE) })),
    enabled: adding && q.length >= MIN_QUERY_LENGTH,
  });
  const hits = (candidates.data?.items ?? []).filter((h) => h.id !== itemId);
  const list = relations.data ?? [];

  const link = async (relatedItemId: string) => {
    setError(null);
    try {
      await relations.create.mutateAsync({ relatedItemId, relationType: type });
      setAdding(false);
      setText("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("itemExtras.relations.error"));
    }
  };

  return (
    <section aria-labelledby="item-relations" className="rounded-lg border border-border p-4">
      <h2 id="item-relations" className="text-lg font-semibold">
        {t("itemExtras.relations.title")}
      </h2>
      <p className="text-sm text-content-muted">{t("itemExtras.relations.hint")}</p>
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-content-muted">{t("itemExtras.relations.empty")}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {list.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="rounded bg-surface-muted px-2 py-0.5 text-xs font-medium">
                {t(`itemExtras.relations.${r.direction}.${r.relationType}`)}
              </span>
              <Link
                to={`/collections/${r.item.collectionId}/items/${r.item.id}`}
                className="text-accent-fg underline"
              >
                {r.item.title}
              </Link>
              {r.item.catalogName && <span className="text-content-muted">{r.item.catalogName}</span>}
              <Button requiresWrite
                variant="secondary"
                type="button"
                onClick={() => relations.remove.mutate(r.id)}
                aria-label={t("itemExtras.relations.unlinkOf", { name: r.item.title })}
              >
                {t("itemExtras.relations.unlink")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {adding ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <Select
              label={t("itemExtras.relations.type")}
              value={type}
              onChange={(e) => setType(e.target.value as RelationType)}
              options={RELATION_TYPES.map((k) => ({
                value: k,
                label: t(`itemExtras.relations.outgoing.${k}`),
              }))}
            />
            <Input
              label={t("itemExtras.relations.search")}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button variant="secondary" type="button" onClick={() => setAdding(false)}>
              {t("common.cancel")}
            </Button>
          </div>
          {q.length >= MIN_QUERY_LENGTH && !candidates.isLoading && hits.length === 0 && (
            <p className="text-sm text-content-muted">{t("itemExtras.relations.noResults")}</p>
          )}
          <ul className="flex flex-col gap-1">
            {hits.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span>
                  {h.title}
                  <span className="ml-2 text-content-muted">{h.catalogName}</span>
                </span>
                <Button requiresWrite
                  type="button"
                  onClick={() => void link(h.id)}
                  aria-label={t("itemExtras.relations.linkOf", { name: h.title })}
                >
                  {t("itemExtras.relations.link")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="mt-3">
          <Button requiresWrite type="button" onClick={() => setAdding(true)}>
            {t("itemExtras.relations.add")}
          </Button>
        </div>
      )}
    </section>
  );
}
