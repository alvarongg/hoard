import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useItemCopies } from "../../hooks/useItemCopies";
import { CONDITIONS, CONDITION_KEYS, partName } from "../../lib/parts";
import { collectionItemsApi } from "../../services/collectionItemsApi";
import type { ItemCondition, PartInput } from "../../types/item";
import type { CopyColumn } from "../../types/itemCopies";
import { FadeIn } from "../motion";
import { ErrorMessage } from "../ui/ErrorMessage";
import { LoadingSpinner } from "../ui/LoadingSpinner";
import { SelectControl } from "../ui/Select";

interface CopiesComparisonProps {
  itemId: string;
  collectionId: string;
}

const ABSENT = "";

/**
 * Side-by-side state of every copy of the same edition held by the collection: overall
 * condition and each part (box, manual, cartridge, inserts...). Rows that differ between
 * copies are highlighted and labelled; every cell is editable.
 */
export function CopiesComparison({ itemId, collectionId }: CopiesComparisonProps) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const copies = useItemCopies(itemId, collectionId);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["items"] });
    qc.invalidateQueries({ queryKey: ["collections"] });
  };
  const setCondition = useMutation<unknown, Error, { id: string; condition: ItemCondition }>({
    mutationFn: ({ id, condition }) => collectionItemsApi.update(id, { condition }),
    onSuccess: refresh,
  });
  const setPart = useMutation<unknown, Error, { id: string; part: PartInput }>({
    mutationFn: ({ id, part }) => collectionItemsApi.updateParts(id, [part]),
    onSuccess: refresh,
  });

  if (copies.isLoading) return <LoadingSpinner />;
  if (copies.error || !copies.data) {
    return <ErrorMessage message={t("errors.loadFailed")} onRetry={() => copies.refetch()} />;
  }
  const { data } = copies;
  if (data.count < 2) return null;
  const differs = (key: string) => data.differences.includes(key);
  const label = (c: CopyColumn) => t("copies.copyN", { n: c.index });

  return (
    <FadeIn>
      <section aria-labelledby="copies-title" className="mt-6 rounded-lg border border-border p-4">
        <h2 id="copies-title" className="text-lg font-semibold">
          {t("copies.title", { count: data.count })}
        </h2>
        <p className="mt-1 text-sm text-content-muted">
          {data.differences.length > 0
            ? t("copies.differences", { count: data.differences.length })
            : t("copies.identical")}
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[32rem] border-collapse text-sm">
            <caption className="sr-only">{t("copies.caption")}</caption>
            <thead>
              <tr>
                <th scope="col" className="p-2 text-left">
                  {t("copies.attribute")}
                </th>
                {data.copies.map((c) => (
                  <th key={c.id} scope="col" className="p-2 text-left">
                    {c.id === itemId ? (
                      <span>
                        {label(c)} <span className="text-xs text-content-muted">({t("copies.current")})</span>
                      </span>
                    ) : (
                      <Link
                        to={`/collections/${collectionId}/items/${c.id}`}
                        className="text-accent-fg underline focus-visible:outline focus-visible:outline-2"
                      >
                        {label(c)}
                      </Link>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <Row
                header={t("items.condition")}
                differs={differs("condition")}
                marker={t("copies.differs")}
              >
                {data.copies.map((c) => (
                  <td key={c.id} className="p-2">
                    <SelectControl
                      aria-label={t("copies.conditionOf", { copy: label(c) })}
                      value={c.condition}
                      onChange={(e) =>
                        setCondition.mutate({ id: c.id, condition: e.target.value as ItemCondition })
                      }
                      className="rounded-md border border-border-strong px-2 py-1"
                    >
                      {CONDITIONS.map((o) => (
                        <option key={o} value={o}>
                          {t(CONDITION_KEYS[o])}
                        </option>
                      ))}
                    </SelectControl>
                  </td>
                ))}
              </Row>
              {data.parts.map((p) => {
                const name = partName(t, p.key, p.nameEs);
                return (
                  <Row key={p.key} header={name} differs={differs(p.key)} marker={t("copies.differs")}>
                    {data.copies.map((c) => {
                      const state = c.parts.find((x) => x.key === p.key);
                      const value = state?.isPresent ? (state.condition ?? "good") : ABSENT;
                      return (
                        <td key={c.id} className="p-2">
                          <SelectControl
                            aria-label={t("copies.partOf", { part: name, copy: label(c) })}
                            value={value}
                            onChange={(e) =>
                              setPart.mutate({
                                id: c.id,
                                part: e.target.value
                                  ? { key: p.key, isPresent: true, condition: e.target.value as ItemCondition }
                                  : { key: p.key, isPresent: false },
                              })
                            }
                            className="rounded-md border border-border-strong px-2 py-1"
                          >
                            <option value={ABSENT}>{t("copies.missing")}</option>
                            {CONDITIONS.map((o) => (
                              <option key={o} value={o}>
                                {t(CONDITION_KEYS[o])}
                              </option>
                            ))}
                          </SelectControl>
                        </td>
                      );
                    })}
                  </Row>
                );
              })}
            </tbody>
          </table>
        </div>
        {(setCondition.error || setPart.error) && (
          <p role="alert" className="mt-2 text-sm text-danger-fg">
            {(setCondition.error ?? setPart.error)?.message}
          </p>
        )}
      </section>
    </FadeIn>
  );
}

function Row({
  header,
  differs,
  marker,
  children,
}: {
  header: string;
  differs: boolean;
  marker: string;
  children: React.ReactNode;
}) {
  return (
    <tr className={differs ? "bg-warning-soft" : undefined}>
      <th scope="row" className="p-2 text-left font-medium">
        {header}
        {differs && (
          <span className="ml-2 rounded-full border border-warning-soft-border bg-warning-soft px-2 py-0.5 text-xs text-warning-soft-fg">
            {marker}
          </span>
        )}
      </th>
      {children}
    </tr>
  );
}
