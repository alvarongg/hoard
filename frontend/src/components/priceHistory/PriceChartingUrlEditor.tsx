import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePriceChartingUrl } from "../../hooks/usePriceChartingUrl";
import type { PriceChartingTargetKind } from "../../types/globalPrice";
import { ExternalAnchor } from "../catalog/SourcesList";
import { AnimatedCollapse, FadeIn } from "../motion";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";

interface PriceChartingUrlEditorProps {
  kind: PriceChartingTargetKind;
  targetId: string;
}

/**
 * Lets the user correct the PriceCharting page of an item (catalog edition,
 * owned copy or wishlist entry). The server only checks the URL syntax; the
 * browser extension reads the prices from that exact page.
 */
export function PriceChartingUrlEditor({ kind, targetId }: PriceChartingUrlEditorProps) {
  const { t } = useTranslation();
  const { data, isLoading, isError, save } = usePriceChartingUrl(kind, targetId);
  const [draft, setDraft] = useState<string | null>(null);

  if (isLoading) return <p role="status">{t("common.loading")}</p>;
  if (isError || !data) {
    return (
      <p role="alert" className="text-sm text-danger-fg">
        {t("pricechartingUrl.loadError")}
      </p>
    );
  }

  const value = draft ?? data.ownUrl ?? data.url ?? "";
  const errorMessage = save.error ? t("pricechartingUrl.invalid") : undefined;
  const commit = (url: string | null) => save.mutate(url, { onSuccess: () => setDraft(null) });

  return (
    <section aria-labelledby={`pcu-${kind}`} className="flex flex-col gap-3 rounded-lg border border-border p-4" data-origin={data.origin ?? "none"}>
      <h3 id={`pcu-${kind}`} className="text-sm font-semibold">
        {t("pricechartingUrl.title")}
      </h3>
      <form
        className="flex flex-col gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          commit(value.trim() || null);
        }}
      >
        <Input
          label={t("pricechartingUrl.field")}
          type="url"
          inputMode="url"
          value={value}
          placeholder="https://www.pricecharting.com/game/…"
          onChange={(e) => setDraft(e.target.value)}
          error={errorMessage}
        />
        <p className="text-xs text-content-muted" data-testid="pcu-origin">
          {data.origin ? t(`pricechartingUrl.origin.${data.origin}`) : t("pricechartingUrl.origin.none")}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button requiresWrite type="submit" isLoading={save.isPending}>
            {t("pricechartingUrl.save")}
          </Button>
          <Button requiresWrite
            type="button"
            variant="secondary"
            disabled={!data.ownUrl || save.isPending}
            onClick={() => commit(null)}
          >
            {t("pricechartingUrl.reset")}
          </Button>
        </div>
      </form>
      <p className="flex flex-wrap gap-4 text-sm">
        {data.url && <ExternalAnchor href={data.url}>{t("pricechartingUrl.open")}</ExternalAnchor>}
        <ExternalAnchor href={data.searchUrl}>{t("pricechartingUrl.search")}</ExternalAnchor>
      </p>
      <AnimatedCollapse open={Boolean(data.pageName)}>
        <FadeIn>
          <p className="text-sm" role="status" data-testid="pcu-page-name">
            {t("pricechartingUrl.pageName", { name: data.pageName ?? "" })}
          </p>
          {data.nameMismatch && (
            <p role="alert" className="text-sm text-warning-fg">
              {t("pricechartingUrl.mismatch")}
            </p>
          )}
        </FadeIn>
      </AnimatedCollapse>
      {data.state === "pending" && data.ownUrl && (
        <p role="status" className="text-xs text-content-muted">
          {t("pricechartingUrl.rereadPending")}
        </p>
      )}
    </section>
  );
}
