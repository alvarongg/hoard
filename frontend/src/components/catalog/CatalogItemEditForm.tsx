import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { CatalogItem } from "../../types/item";
import type { CatalogItemUpdate } from "../../hooks/useUpdateCatalogItem";
import { useExistingValues } from "../../hooks/useExistingValues";
import { countryCodeFromName } from "../../lib/countries";
import { formatLanguages, parseLanguages } from "../../lib/languageList";
import { normalizeRegion } from "../../lib/regions";
import { Button } from "../ui/Button";
import { ComboBox } from "../ui/ComboBox";
import { CountrySelect } from "../ui/CountrySelect";
import { Input } from "../ui/Input";
import { LanguageMultiSelect } from "../ui/LanguageMultiSelect";
import { RegionSelect } from "../ui/RegionSelect";

/** Canonical stored list ('En,Fr') keeping values that are not ISO codes. */
function formatLanguageValue(value: string): string | null {
  const { codes, unknown } = parseLanguages(value);
  return [formatLanguages(codes), ...unknown].filter(Boolean).join(",") || null;
}

interface CatalogItemEditFormProps {
  item: CatalogItem;
  onSubmit: (data: CatalogItemUpdate) => void;
  onCancel: () => void;
  isLoading?: boolean;
  /** Field to focus on open (deep link from the Pending page). */
  focusField?: string;
}

export function CatalogItemEditForm({
  item,
  onSubmit,
  onCancel,
  isLoading = false,
  focusField,
}: CatalogItemEditFormProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description ?? "");
  const [releaseDate, setReleaseDate] = useState(item.releaseDate ?? "");
  const initialRegion = normalizeRegion(item.region);
  const [region, setRegion] = useState(initialRegion);
  const initialLanguage = item.language ?? "";
  const [language, setLanguage] = useState(initialLanguage);
  const initialCountry = countryCodeFromName(item.country ?? "") ?? item.country ?? "";
  const [country, setCountry] = useState(initialCountry);
  const fetchManufacturers = useExistingValues("manufacturer");
  const fetchPublishers = useExistingValues("publisher");
  const fetchDevelopers = useExistingValues("developer");
  const fetchVariations = useExistingValues("variation");
  const [manufacturer, setManufacturer] = useState(item.manufacturer ?? "");
  const [publisher, setPublisher] = useState(item.publisher ?? "");
  const [developer, setDeveloper] = useState(item.developer ?? "");
  const [variation, setVariation] = useState(item.variation ?? "");
  const [variationDetails, setVariationDetails] = useState(
    item.variationDetails ?? "",
  );

  const initialLink = item.externalLinks?.find((l) => l.site === "pricecharting")?.url ?? "";
  const [pcLink, setPcLink] = useState(initialLink);
  const linkInvalid = pcLink.trim() !== "" && !/^https?:\/\//i.test(pcLink.trim());

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (linkInvalid) return;
    // Only send the links when they changed: a sent field is kept on re-import.
    const linkChange: Partial<CatalogItemUpdate> =
      pcLink.trim() === initialLink
        ? {}
        : {
            externalLinks: [
              ...(item.externalLinks ?? []).filter((l) => l.site !== "pricecharting"),
              ...(pcLink.trim()
                ? [{ site: "pricecharting", url: pcLink.trim(), verified: false }]
                : []),
            ],
          };
    // Region, language and country are sent only when edited: imported legacy values
    // would otherwise be rejected by the stricter API vocabulary on an unrelated edit.
    const vocabularyChange: Partial<CatalogItemUpdate> = {
      ...(region !== initialRegion ? { region: region.trim() || null } : {}),
      ...(language !== initialLanguage ? { language: formatLanguageValue(language) } : {}),
      ...(country !== initialCountry ? { country: country.trim() || null } : {}),
    };
    onSubmit({
      ...linkChange,
      ...vocabularyChange,
      title: title.trim(),
      description: description.trim() || null,
      releaseDate: releaseDate || null,
      manufacturer: manufacturer.trim() || null,
      publisher: publisher.trim() || null,
      developer: developer.trim() || null,
      variation: variation.trim() || null,
      variationDetails: variationDetails.trim() || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <Input
        label={t("catalogItemEdit.title")}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        required
      />
      <Input
        label={t("catalogItemEdit.description")}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <RegionSelect
        label={t("catalogItemEdit.region")}
        value={region}
        onChange={setRegion}
      />
      <LanguageMultiSelect
        label={t("catalogItemEdit.language")}
        value={language}
        onChange={setLanguage}
      />
      <CountrySelect
        label={t("catalogItemEdit.country")}
        value={country}
        includeEmpty
        onChange={setCountry}
      />
      <div className="grid gap-2 md:grid-cols-3">
        <ComboBox
          label={t("catalogItemEdit.manufacturer")}
          autoFocus={focusField === "manufacturer"}
          value={manufacturer}
          onChange={setManufacturer}
          fetchOptions={fetchManufacturers}
        />
        <ComboBox
          label={t("catalogItemEdit.publisher")}
          autoFocus={focusField === "publisher"}
          value={publisher}
          onChange={setPublisher}
          fetchOptions={fetchPublishers}
        />
        <ComboBox
          label={t("catalogItemEdit.developer")}
          value={developer}
          onChange={setDeveloper}
          fetchOptions={fetchDevelopers}
        />
      </div>
      <Input
        label={t("catalogItemEdit.releaseDate")}
        type="date"
        value={releaseDate}
        autoFocus={focusField === "release_date"}
        onChange={(e) => setReleaseDate(e.target.value)}
      />
      <ComboBox
        label={t("catalogItemEdit.variation")}
        value={variation}
        onChange={setVariation}
        fetchOptions={fetchVariations}
      />
      <Input
        label={t("catalogItemEdit.variationDetails")}
        value={variationDetails}
        onChange={(e) => setVariationDetails(e.target.value)}
      />
      <Input
        label={t("catalogItemEdit.pricechartingLink")}
        type="url"
        placeholder="https://www.pricecharting.com/game/..."
        value={pcLink}
        error={linkInvalid ? t("catalogItemEdit.invalidUrl") : undefined}
        onChange={(e) => setPcLink(e.target.value)}
      />
      <div className="flex gap-2">
        <Button requiresWrite type="submit" disabled={isLoading || !title.trim() || linkInvalid}>
          {t("common.save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}
