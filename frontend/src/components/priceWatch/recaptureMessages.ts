import type { RecaptureFailure } from "../../lib/extensionLink";

/** Failures that are fixed in Settings → Extension (install, update, link, allow this origin). */
export const NEEDS_EXTENSION_SETUP: RecaptureFailure[] = ["not_installed", "outdated", "forbidden", "no_link"];

export function isPriceChartingWatch(selectors: Record<string, unknown>): boolean {
  return selectors.adapter === "pricecharting";
}

export function recaptureMessageKey(reason: RecaptureFailure): string {
  return `priceWatch.recapture.errors.${reason}`;
}
