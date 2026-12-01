import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/shadcn/card";
import { useVariantPrefs } from "../../lib/variantPrefs";

/** Search preferences: group regional/language variants and pick the representative. */
export function VariantPrefsCard() {
  const { t } = useTranslation();
  const prefs = useVariantPrefs();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settings.variants.title")}</CardTitle>
        <CardDescription>{t("settings.variants.hint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={prefs.group}
            onChange={(e) => prefs.setGroup(e.target.checked)}
            className="mt-1"
          />
          <span className="font-medium">{t("settings.variants.group")}</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block font-medium">{t("settings.variants.region")}</span>
            <input
              type="text"
              value={prefs.preferRegion}
              onChange={(e) => prefs.setPreferRegion(e.target.value)}
              placeholder="NA, PAL, JP"
              disabled={!prefs.group}
              className="w-full rounded-md border border-border bg-surface px-2 py-1.5"
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium">{t("settings.variants.language")}</span>
            <input
              type="text"
              value={prefs.preferLanguage}
              onChange={(e) => prefs.setPreferLanguage(e.target.value)}
              placeholder="En, Es, Ja"
              disabled={!prefs.group}
              className="w-full rounded-md border border-border bg-surface px-2 py-1.5"
            />
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
