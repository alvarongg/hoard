/** Closed vocabularies shared by wishlist, sighting and price forms. */

export interface VocabOption {
  value: string;
  /** i18n key of the visible label. */
  labelKey: string;
}

/** Condition of an owned copy; wishlist wishes and sightings use the same set. */
export const CONDITION_OPTIONS: readonly VocabOption[] = [
  { value: "sealed", labelKey: "vocab.sealed" },
  { value: "mint", labelKey: "items.mint" },
  { value: "near_mint", labelKey: "items.nearMint" },
  { value: "excellent", labelKey: "items.excellent" },
  { value: "good", labelKey: "items.good" },
  { value: "fair", labelKey: "items.fair" },
  { value: "poor", labelKey: "items.poor" },
];

/** Old wishlist vocabulary, read as the closest item condition. */
export const LEGACY_CONDITIONS: Readonly<Record<string, string>> = {
  new: "sealed",
  like_new: "mint",
  acceptable: "fair",
};

/** Maps a stored condition to the item enum ("" stays empty, unknown stays as is). */
export function normalizeCondition(value: string | null | undefined): string {
  if (!value) return "";
  const lower = value.trim().toLowerCase();
  return LEGACY_CONDITIONS[lower] ?? lower;
}

/** Condition vocabulary of market prices (PriceCharting). */
export const PRICE_CONDITION_OPTIONS: readonly VocabOption[] = [
  { value: "new", labelKey: "vocab.priceCondition.new" },
  { value: "graded", labelKey: "vocab.priceCondition.graded" },
  { value: "box_only", labelKey: "vocab.priceCondition.box_only" },
  { value: "cib", labelKey: "vocab.priceCondition.cib" },
  { value: "loose", labelKey: "vocab.priceCondition.loose" },
  { value: "manual_only", labelKey: "vocab.priceCondition.manual_only" },
];

/** How the seller of a sighting was contacted. */
export const CONTACT_METHOD_OPTIONS: readonly VocabOption[] = [
  { value: "email", labelKey: "vocab.contactMethod.email" },
  { value: "phone", labelKey: "vocab.contactMethod.phone" },
  { value: "message", labelKey: "vocab.contactMethod.message" },
  { value: "in_person", labelKey: "vocab.contactMethod.in_person" },
];
