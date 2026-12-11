import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRegionalVariants, useVariants } from "../../hooks/useCatalogSearch";
import { groupVariants, mergeVariants, visibleColumns } from "../../lib/variantsOverview";
import type { VariantEntry, VariantGroup } from "../../lib/variantsOverview";
import { PHOTO_GRID } from "../../lib/layout";
import { Badge } from "../ui/Badge";
import { ItemCover } from "../ui/ItemCover";

interface Props {
  itemId: string;
  catalogId: string;
}

const coverOf = (e: VariantEntry | null) => ({
  src: e?.coverLocalUrl ?? e?.coverUrl ?? null,
  fallback: e?.coverLocalUrl ? e.coverUrl : null,
});

/** Target of a group: its current item when it has one, else its first member. */
const targetOf = (g: VariantGroup, catalogId: string): string =>
  `/catalogs/${g.representative.catalogId ?? catalogId}/items/${g.representative.id}`;

function VariantChips({ groups, catalogId, from }: { groups: VariantGroup[]; catalogId: string; from?: string }) {
  const { t } = useTranslation();
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label={t("catalogUx.regional.title")}>
      {groups.map((g) => (
        <li key={g.key}>
          <Link
            to={targetOf(g, catalogId)}
            state={{ from }}
            aria-current={g.hasCurrent ? "page" : undefined}
            className="inline-flex items-center rounded-full border border-border px-3 py-1 text-sm hover:border-accent max-sm:min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:border-accent aria-[current=page]:bg-accent/10"
          >
            {g.label}
            {g.count > 1 && <span className="ml-1 text-content-muted">×{g.count}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function VariantsTable({ groups, catalogId, from }: { groups: VariantGroup[]; catalogId: string; from?: string }) {
  const { t } = useTranslation();
  const show = visibleColumns(groups);
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t("catalogUx.regional.compare")}</caption>
        <thead>
          <tr>
            <th scope="col" className="py-1 pr-3">{t("catalogUx.regional.fields.coverImageUrl")}</th>
            <th scope="col" className="py-1 pr-3">{t("catalogUx.regional.fields.region")}</th>
            {show.language && <th scope="col" className="py-1 pr-3">{t("catalogUx.regional.fields.language")}</th>}
            {show.year && <th scope="col" className="py-1 pr-3">{t("catalogUx.regional.fields.releaseDate")}</th>}
            {show.code && <th scope="col" className="py-1 pr-3">{t("r26a.variants.code")}</th>}
            <th scope="col" className="py-1">{t("r26a.variants.link")}</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => {
            const r = g.representative;
            const cover = coverOf(g.coverEntry);
            return (
              <tr key={g.key} className="border-t border-border align-middle">
                <td className="py-1 pr-3">
                  <ItemCover src={cover.src} fallbackSrc={cover.fallback} title="" size="sm" />
                </td>
                <th scope="row" className="py-1 pr-3 font-medium">
                  {r.region ?? "—"}
                  {g.count > 1 && <span className="ml-1 text-content-muted">×{g.count}</span>}
                  {g.hasCurrent && <> <Badge label={t("catalogUx.regional.current")} tone="success" /></>}
                </th>
                {show.language && (
                  <td className="py-1 pr-3">{[r.language, r.country].filter(Boolean).join(" · ") || "—"}</td>
                )}
                {show.year && <td className="py-1 pr-3">{r.year ?? "—"}</td>}
                {show.code && <td className="py-1 pr-3">{r.code || "—"}</td>}
                <td className="py-1">
                  {g.hasCurrent ? (
                    <span className="text-content-muted">{t("catalogUx.regional.current")}</span>
                  ) : (
                    <Link
                      to={targetOf(g, catalogId)}
                      state={{ from }}
                      aria-label={t("r26a.variants.openNamed", { name: g.label })}
                      className="text-accent-fg hover:underline max-sm:inline-block max-sm:min-h-11"
                    >
                      {t("r26a.variants.open")}
                    </Link>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EditionCards({ groups, catalogId, from }: { groups: VariantGroup[]; catalogId: string; from?: string }) {
  const { t } = useTranslation();
  if (groups.length === 0) return null;
  return (
    <section aria-labelledby="variants-title" className="mt-4">
      <h2 id="variants-title" className="text-lg font-semibold">{t("catalogUx.variants.title")}</h2>
      <ul className={`mt-3 ${PHOTO_GRID}`}>
        {groups.map((g) => {
          const r = g.representative;
          const cover = coverOf(g.coverEntry);
          return (
            <li key={g.key} className="h-full">
              <Link
                to={targetOf(g, catalogId)}
                state={{ from }}
                className="flex h-full flex-col gap-2 rounded-lg border border-border p-2 hover:border-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ItemCover src={cover.src} fallbackSrc={cover.fallback} title={r.title} size="fluid" />
                <span className="line-clamp-2 break-words text-sm font-medium">{r.title}</span>
                <span className="flex flex-wrap gap-1">
                  {r.region && <Badge label={r.region} tone="neutral" />}
                  {r.country && <Badge label={r.country} tone="neutral" />}
                  {r.language && <Badge label={r.language} tone="neutral" />}
                  {r.year && <Badge label={String(r.year)} tone="neutral" />}
                  {g.count > 1 && <Badge label={`×${g.count}`} tone="warning" />}
                </span>
                {(r.variation || r.platform) && (
                  <span className="truncate text-xs text-content-muted">
                    {[r.platform, r.variation].filter(Boolean).join(" · ")}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Variants of one item: coherent count, ×N chips, comparison table and edition cards. */
export function VariantsOverview({ itemId, catalogId }: Props) {
  const { t } = useTranslation();
  const location = useLocation();
  const regional = useRegionalVariants(itemId).data;
  const related = useVariants(itemId).data;
  const entries = mergeVariants(regional?.variants ?? [], related ?? [], itemId);
  if (entries.length < 2) return null;
  const from = (location.state as { from?: string } | null)?.from;
  const groups = groupVariants(entries);
  const others = groupVariants(entries.filter((e) => !e.isCurrent));

  return (
    <div className="mt-2">
      <section aria-labelledby="regional-variants-title">
        <h2 id="regional-variants-title" className="text-lg font-semibold">
          {t("catalogUx.regional.title")}
        </h2>
        <p className="text-sm text-content-muted">
          {t("catalogUx.regional.hint", { count: entries.length })}
        </p>
        <VariantChips groups={groups} catalogId={catalogId} from={from} />
        <VariantsTable groups={groups} catalogId={catalogId} from={from} />
      </section>
      <EditionCards groups={others} catalogId={catalogId} from={from} />
    </div>
  );
}
