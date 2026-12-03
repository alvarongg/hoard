import { useState } from "react";
import { useTranslation } from "react-i18next";

import { BatchCapture } from "../components/capture/BatchCapture";
import { PhotoOcrSearch } from "../components/scanner/PhotoOcrSearch";
import { ScanAddPanel } from "../components/scanner/ScanAddPanel";
import { ScannerDialog } from "../components/scanner/ScannerDialog";
import { Button } from "../components/ui/Button";
import { Select } from "../components/ui/Select";
import { useCollections } from "../hooks/useCollections";
import { normalizeBarcode } from "../lib/barcode";
import { lookupApi } from "../services/lookupApi";
import type { LookupMatch } from "../types/lookup";

type Mode = "barcode" | "ocr" | "batch";
const MODES: Mode[] = ["barcode", "ocr", "batch"];

interface ScanResult {
  code: string | null;
  query: string;
  matches: LookupMatch[];
}

export function ScanPage() {
  const { t } = useTranslation();
  const { data: collections = [] } = useCollections();
  const [collectionId, setCollectionId] = useState("");
  const [mode, setMode] = useState<Mode>("barcode");
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<ScanResult | null>(null);
  const [notice, setNotice] = useState("");

  const handleScan = async (raw: string) => {
    setScanning(false);
    const code = normalizeBarcode(raw);
    if (!code) {
      setNotice(t("scanner.invalidCode", { code: raw }));
      return;
    }
    try {
      const response = await lookupApi.byCode(code);
      setResult({ code: response.code, query: "", matches: response.matches });
      setNotice(t("scanner.scanned", { code }));
    } catch {
      setNotice(t("scanner.lookupError"));
    }
  };

  const handleOcr = (query: string, matches: LookupMatch[]) => {
    setResult({ code: null, query, matches });
    setNotice(t("scanner.ocrQuery", { query }));
  };

  const handleAdded = (title: string) => {
    setResult(null);
    setNotice(t("scanner.added", { title }));
  };

  return (
    <div className="flex w-full flex-col gap-4">
      <h1 className="text-2xl font-bold">{t("scanner.pageTitle")}</h1>
      <p className="text-sm text-content-muted">{t("scanner.pageHelp")}</p>

      <div className="max-w-md">
        <Select
          label={t("scanner.collection")}
          placeholder={t("scanner.collectionPlaceholder")}
          options={collections.map((c) => ({ value: c.id, label: c.name }))}
          value={collectionId}
          onChange={(event) => {
            setCollectionId(event.target.value);
            setResult(null);
          }}
        />
      </div>

      <div role="group" aria-label={t("scanner.modes")} className="flex flex-wrap gap-2">
        {MODES.map((value) => (
          <Button
            key={value}
            type="button"
            variant={mode === value ? "primary" : "secondary"}
            aria-pressed={mode === value}
            onClick={() => setMode(value)}
          >
            {t(`scanner.mode.${value}`)}
          </Button>
        ))}
      </div>

      <p role="status" className="min-h-6 text-sm text-content">{notice}</p>

      {!collectionId ? (
        <p className="text-sm text-content-muted">{t("scanner.pickCollection")}</p>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <section aria-label={t(`scanner.mode.${mode}`)}>
            {mode === "barcode" && (
              <Button type="button" onClick={() => setScanning(true)}>
                {t("scanner.open")}
              </Button>
            )}
            {mode === "ocr" && <PhotoOcrSearch onResult={handleOcr} />}
            {mode === "batch" && <BatchCapture collectionId={collectionId} />}
          </section>
          {result && mode !== "batch" && (
            <section aria-label={t("scanner.matches")}>
              <ScanAddPanel
                collectionId={collectionId}
                code={result.code}
                matches={result.matches}
                suggestedTitle={result.query}
                onAdded={handleAdded}
              />
            </section>
          )}
        </div>
      )}

      <ScannerDialog
        isOpen={scanning}
        onClose={() => setScanning(false)}
        onScan={(code) => void handleScan(code)}
      />
    </div>
  );
}
