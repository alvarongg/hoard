import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { FadeIn } from "../motion";
import { Button } from "../ui/shadcn/button";
import { recaptureWatch, type RecaptureField, type RecaptureOutcome } from "../../lib/extensionLink";
import { isPriceChartingWatch, NEEDS_EXTENSION_SETUP, recaptureMessageKey } from "./recaptureMessages";
import type { PriceWatch } from "../../types/priceWatch";

const FIELDS: RecaptureField[] = ["name", "price", "stock"];

interface RecaptureControlsProps {
  watch: PriceWatch;
  /** URL to open (the dialog passes the possibly edited one). Defaults to the saved URL. */
  url?: string;
  /** Show one button per field in addition to the generic one. */
  withFields?: boolean;
  /** PriceCharting watches are corrected through the URL editor instead. */
  onEditUrl?: () => void;
}

export function RecaptureControls({ watch, url, withFields = false, onEditUrl }: RecaptureControlsProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<RecaptureOutcome | null>(null);

  if (isPriceChartingWatch(watch.selectors)) {
    return (
      <div className="space-y-1">
        <p className="text-xs text-content-muted">{t("priceWatch.recapture.priceCharting")}</p>
        {onEditUrl && (
          <Button requiresWrite type="button" size="sm" variant="outline" onClick={onEditUrl}>
            {t("priceWatch.recapture.editPriceChartingUrl")}
          </Button>
        )}
      </div>
    );
  }

  const start = async (field?: RecaptureField) => {
    setBusy(true);
    setOutcome(null);
    const target = url?.trim() && url.trim() !== watch.url ? url.trim() : undefined;
    setOutcome(await recaptureWatch(watch.id, { ...(target ? { url: target } : {}), ...(field ? { field } : {}) }));
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button requiresWrite type="button" size="sm" variant="outline" disabled={busy} onClick={() => void start()}>
          {t("priceWatch.recapture.button")}
        </Button>
        {withFields &&
          FIELDS.map((field) => (
            <Button requiresWrite key={field} type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void start(field)}>
              {t("priceWatch.recapture.pickField", { field: t(`priceWatch.edit.fields.${field}`) })}
            </Button>
          ))}
      </div>
      {outcome?.ok && (
        <FadeIn>
          <p className="text-xs text-content-muted" role="status">
            {t("priceWatch.recapture.started")}
          </p>
        </FadeIn>
      )}
      {outcome && !outcome.ok && (
        <FadeIn>
          <p className="text-xs text-danger-fg" role="alert">
            {t(recaptureMessageKey(outcome.reason))}{" "}
            {NEEDS_EXTENSION_SETUP.includes(outcome.reason) && (
              <Link to="/settings/extension" className="text-accent-fg underline">
                {t("priceWatch.recapture.openExtensionSettings")}
              </Link>
            )}
          </p>
        </FadeIn>
      )}
    </div>
  );
}
