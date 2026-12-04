import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { LanguageSelector } from "../../../components/layout/LanguageSelector";
import { ThemeToggle } from "../../../components/ui/ThemeToggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { Button } from "../../../components/ui/shadcn/button";
import { useMotionPreference } from "../../../components/motion";
import { VariantPrefsCard } from "../VariantPrefsCard";
import { useAuth } from "../../../hooks/useAuth";
import { useFx } from "../../../hooks/useFx";
import { fxApi } from "../../../services/fxApi";
import { FX_RATE_TYPES, type FxDisplay, type FxRateType, type FxSide } from "../../../types/fx";
import { SelectControl } from "../../../components/ui/Select";

const DISPLAYS: FxDisplay[] = ["usd", "ars", "both"];

export function GeneralTab() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { display, setDisplay, settings } = useFx();
  const qc = useQueryClient();
  const isAdmin = user?.role === "admin";
  const { reduceMotion, setReduceMotion } = useMotionPreference();

  const save = useMutation({
    mutationFn: (data: { rateType?: FxRateType; side?: FxSide; display?: FxDisplay }) =>
      fxApi.updateSettings(data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["fx"] }),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("settings.appearance")}</CardTitle>
          <CardDescription>{t("settings.appearanceHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <p className="mb-1 text-sm font-medium">{t("theme.label")}</p>
            <ThemeToggle />
          </div>
          <div>
            <p className="mb-1 text-sm font-medium">{t("settings.language")}</p>
            <LanguageSelector />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={reduceMotion}
              onChange={(e) => setReduceMotion(e.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="block font-medium">{t("settings.reduceMotion")}</span>
              <span className="text-content-muted">{t("settings.reduceMotionHint")}</span>
            </span>
          </label>
        </CardContent>
      </Card>

      <VariantPrefsCard />

      <Card>
        <CardHeader>
          <CardTitle>{t("fx.displayTitle")}</CardTitle>
          <CardDescription>{t("fx.displayHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div role="group" aria-label={t("fx.displayTitle")} className="flex flex-wrap gap-2">
            {DISPLAYS.map((d) => (
              <Button
                key={d}
                size="sm"
                variant={display === d ? "default" : "outline"}
                aria-pressed={display === d}
                onClick={() => setDisplay(d)}
              >
                {t(`fx.display.${d}`)}
              </Button>
            ))}
          </div>
          {isAdmin && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                <span className="mb-1 block font-medium">{t("fx.rateType")}</span>
                <SelectControl
                  value={settings.rateType}
                  onChange={(e) => save.mutate({ rateType: e.target.value as FxRateType })}
                  className="w-full rounded-md border border-border bg-surface px-2 py-1.5"
                >
                  {FX_RATE_TYPES.map((r) => (
                    <option key={r} value={r}>
                      {t(`fx.types.${r}`)}
                    </option>
                  ))}
                </SelectControl>
              </label>
              <label className="text-sm">
                <span className="mb-1 block font-medium">{t("fx.side")}</span>
                <SelectControl
                  value={settings.side}
                  onChange={(e) => save.mutate({ side: e.target.value as FxSide })}
                  className="w-full rounded-md border border-border bg-surface px-2 py-1.5"
                >
                  <option value="sell">{t("fx.sell")}</option>
                  <option value="buy">{t("fx.buy")}</option>
                </SelectControl>
              </label>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
