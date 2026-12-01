import { useTranslation } from "react-i18next";
import type { CatalogItem } from "../../types/item";
import type { SourceEntry } from "../../types/catalogSearch";
import { SourcesList } from "./SourcesList";

/** "Fuentes de este ítem": data / metadata / image pages plus the PriceCharting link. */
export function ItemSources({ item }: { item: CatalogItem }) {
  const { t } = useTranslation();
  const list: SourceEntry[] = [...(item.sources ?? [])];
  const seen = new Set(list.map((s) => s.url).filter(Boolean));
  for (const img of item.images ?? []) {
    if (img.pageUrl && !seen.has(img.pageUrl)) {
      seen.add(img.pageUrl);
      list.push({
        name: [img.source, img.license].filter(Boolean).join(" · ") || img.pageUrl,
        url: img.pageUrl,
        kind: "image",
      });
    }
  }
  for (const link of item.externalLinks ?? []) {
    if (!seen.has(link.url)) {
      seen.add(link.url);
      list.push({ name: t(`sources.sites.${link.site}`, { defaultValue: link.site }), url: link.url, kind: "price" });
    }
  }
  return <SourcesList title={t("sources.itemTitle")} sources={list} testId="item-sources" />;
}
