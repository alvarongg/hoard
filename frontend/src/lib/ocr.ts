/**
 * Optional local OCR (tesseract.js). Everything is served from `/ocr/`:
 * `worker.min.js`, the wasm core in `/ocr/core/` (copied from node_modules at
 * build time by scripts/copy-ocr-assets.mjs) and language data in
 * `/ocr/lang/<lang>.traineddata.gz` (dropped there by the admin).
 * Nothing is fetched from the internet; when the assets are missing OCR is
 * reported as unavailable and the UI hides the feature.
 */

export const OCR_BASE_PATH = "/ocr";
const WORKER_FILE = "worker.min.js";
const DEFAULT_LANGUAGE = "eng";
const MAX_QUERY_LINES = 3;
const MIN_LINE_LENGTH = 3;

const UI_TO_OCR_LANGUAGE: Record<string, string> = {
  es: "spa",
  en: "eng",
  pt: "por",
  fr: "fra",
  de: "deu",
};

async function assetExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "HEAD" });
    if (!response.ok) return false;
    // A SPA fallback answers 200 with index.html for unknown paths.
    return !(response.headers.get("content-type") ?? "").includes("text/html");
  } catch {
    return false;
  }
}

/** Languages whose traineddata is installed, preferred UI language first. */
export async function availableOcrLanguages(uiLanguage: string): Promise<string[]> {
  const preferred = UI_TO_OCR_LANGUAGE[uiLanguage.slice(0, 2)] ?? DEFAULT_LANGUAGE;
  const candidates = [...new Set([preferred, DEFAULT_LANGUAGE])];
  const checks = await Promise.all(
    candidates.map(async (lang) =>
      (await assetExists(`${OCR_BASE_PATH}/lang/${lang}.traineddata.gz`)) ? lang : null,
    ),
  );
  return checks.filter((lang): lang is string => lang !== null);
}

/** True when the worker script and at least one language are installed. */
export async function isOcrAvailable(uiLanguage = "en"): Promise<boolean> {
  if (!(await assetExists(`${OCR_BASE_PATH}/${WORKER_FILE}`))) return false;
  return (await availableOcrLanguages(uiLanguage)).length > 0;
}

/** Recognizes the text of an image (lazy-loads tesseract.js). */
export async function recognizeText(
  image: Blob,
  uiLanguage = "en",
): Promise<string> {
  const languages = await availableOcrLanguages(uiLanguage);
  if (languages.length === 0) throw new Error("ocr-unavailable");
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker(languages.join("+"), 1, {
    workerPath: `${OCR_BASE_PATH}/${WORKER_FILE}`,
    corePath: `${OCR_BASE_PATH}/core`,
    langPath: `${OCR_BASE_PATH}/lang`,
    gzip: true,
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}

/** Turns raw OCR output into a short catalog search query (longest lines). */
export function buildSearchQuery(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/[^\p{L}\p{N}\s'&:-]/gu, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line.length >= MIN_LINE_LENGTH);
  return lines
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_QUERY_LINES)
    .join(" ");
}
