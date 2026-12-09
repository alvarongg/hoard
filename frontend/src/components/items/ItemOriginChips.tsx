import { useTranslation } from "react-i18next";
import { StaggerItem, StaggerList } from "../motion";
import type { ItemOrigin } from "../../types/itemOrigin";

interface ItemOriginChipsProps {
  origin: ItemOrigin | null | undefined;
  className?: string;
}

interface Chip {
  key: string;
  text: string;
  srLabel: string;
  tone: "path" | "region" | "plain";
}

const TONES: Record<Chip["tone"], string> = {
  path: "border-transparent bg-accent/10 text-content",
  region: "border-accent-soft-border bg-accent-soft font-semibold text-accent-soft-fg",
  plain: "border-border bg-surface-muted text-content-muted",
};

const same = (a: string | null, b: string | null) =>
  Boolean(a && b && a.trim().toLowerCase() === b.trim().toLowerCase());

function buildChips(origin: ItemOrigin, t: (k: string) => string): Chip[] {
  const chips: Chip[] = [];
  const path = [origin.category, origin.subCategory].filter(Boolean).join(" › ");
  if (path) chips.push({ key: "path", text: path, srLabel: t("itemOrigin.category"), tone: "path" });
  const { platform, catalogName, subCategory } = origin;
  if (platform && !same(platform, subCategory)) {
    chips.push({ key: "platform", text: platform, srLabel: t("itemOrigin.platform"), tone: "plain" });
  }
  if (catalogName && !same(catalogName, platform) && !same(catalogName, subCategory)) {
    chips.push({ key: "catalog", text: catalogName, srLabel: t("itemOrigin.catalog"), tone: "plain" });
  }
  if (origin.region) {
    chips.push({ key: "region", text: origin.region, srLabel: t("itemOrigin.region"), tone: "region" });
  }
  if (origin.language) {
    chips.push({ key: "language", text: origin.language, srLabel: t("itemOrigin.language"), tone: "plain" });
  }
  if (origin.year) {
    chips.push({ key: "year", text: String(origin.year), srLabel: t("itemOrigin.year"), tone: "plain" });
  }
  return chips;
}

/**
 * Category › sub-category, platform/catalog, region, language and year of an
 * item, as small chips. Shared by every wishlist and collection card so the
 * user always knows which game / platform an entry is.
 */
export function ItemOriginChips({ origin, className = "" }: ItemOriginChipsProps) {
  const { t } = useTranslation();
  if (!origin) return null;
  const chips = buildChips(origin, (k) => t(k));
  if (chips.length === 0) return null;
  return (
    <div role="group" aria-label={t("itemOrigin.label")} className={className}>
      <StaggerList as="ul" className="flex flex-wrap items-center gap-1">
        {chips.map((chip) => (
          <StaggerItem
            key={chip.key}
            className={`max-w-full rounded-xl border px-2 py-0.5 text-sm sm:text-xs ${TONES[chip.tone]}`}
          >
            <span className="sr-only">{chip.srLabel}: </span>
            <span className="block truncate" title={chip.text}>{chip.text}</span>
          </StaggerItem>
        ))}
      </StaggerList>
    </div>
  );
}
