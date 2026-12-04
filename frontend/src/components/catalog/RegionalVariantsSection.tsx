import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useRegionalVariants } from "../../hooks/useCatalogSearch";
import type { RegionalVariant } from "../../types/catalogSearch";
import { Badge } from "../ui/Badge";
import { groupRegionalVariants } from "../../lib/regionalVariants";

const FIELD_LABELS: ReadonlyArray<keyof RegionalVariant> = [
  "region",
  "country",
  "language",
  "releaseDate",
  "barcode",
  "sku",
  "publisher",
  "pricechartingUrl",
];

const FIELD_KEYS: Record<string, string> = {
  region: "region",
  country: "country",
  language: "language",
  release_date: "releaseDate",
  barcode: "barcode",
  sku: "sku",
  publisher: "publisher",
  cover_image_url: "coverImageUrl",
  pricecharting_url: "pricechartingUrl",
};

/** Region/language variants of this exact edition, each linking to its own item. */
export function RegionalVariantsSection({
  itemId,
  catalogId,
}: {
  itemId: string;
  catalogId: string;
}) {
  const { t } = useTranslation();
  const location = useLocation();
  const { data } = useRegionalVariants(itemId);
  if (!data || data.variants.length < 2) return null;
  const from = (location.state as { from?: string } | null)?.from;
  const differing = new Set(data.differingFields.map((f) => FIELD_KEYS[f]).filter(Boolean));
  const inLabel = new Set(["region", "country", "language"]);
  const columns = FIELD_LABELS.filter((f) => differing.has(f) && !inLabel.has(f));
  const groups = groupRegionalVariants(data.variants);

  return (
    <section aria-labelledby="regional-variants-title" className="mt-2">
      <h2 id="regional-variants-title" className="text-lg font-semibold">
        {t("catalogUx.regional.title")}
      </h2>
      <p className="text-sm text-content-muted">
        {t("catalogUx.regional.hint", { count: data.variants.length })}
      </p>
      <ul className="mt-2 flex flex-wrap gap-2" aria-label={t("catalogUx.regional.title")}>
        {groups.map(({ variant: v, count, label }) => (
          <li key={v.id}>
            <Link
              to={`/catalogs/${catalogId}/items/${v.id}`}
              state={{ from }}
              aria-current={v.isCurrent ? "page" : undefined}
              className="inline-flex items-center rounded-full border border-border px-3 py-1 text-sm hover:border-accent max-sm:min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent aria-[current=page]:border-accent aria-[current=page]:bg-accent/10"
            >
              {label}
              {count > 1 && <span className="ml-1 text-content-muted">×{count}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {columns.length > 0 && (
        <div className="mt-3 max-w-4xl overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">{t("catalogUx.regional.compare")}</caption>
            <thead>
              <tr>
                <th scope="col" className="py-1 pr-3">{t("catalogUx.regional.variant")}</th>
                {columns.map((c) => (
                  <th key={c} scope="col" className="py-1 pr-3">
                    {t(`catalogUx.regional.fields.${c}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map(({ variant: v, count, label }) => (
                <tr key={v.id} className="border-t border-border">
                  <th scope="row" className="py-1 pr-3 font-medium">
                    {v.isCurrent && <Badge label={t("catalogUx.regional.current")} tone="success" />}{" "}
                    {label}
                    {count > 1 && <span className="ml-1 text-content-muted">×{count}</span>}
                  </th>
                  {columns.map((c) => (
                    <td key={c} className="py-1 pr-3">
                      {String(v[c] ?? "—")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
