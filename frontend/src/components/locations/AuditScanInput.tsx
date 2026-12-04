import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { ScannerDialog } from "../scanner/ScannerDialog";

interface AuditScanInputProps {
  /** Reusable entry point shared with any other input source (e.g. camera). */
  onScan: (code: string) => Promise<unknown>;
}

export function AuditScanInput({ onScan }: AuditScanInputProps) {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    await send(code.trim());
  };

  const send = async (value: string) => {
    if (!value) return;
    setPending(true);
    setError(null);
    try {
      await onScan(value);
      setCode("");
    } catch {
      setError(t("audit.scanFailed"));
    } finally {
      setPending(false);
    }
  };

  return (
    <>
      <form
        onSubmit={(e) => void submit(e)}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="flex min-w-72 flex-1 flex-col gap-1 text-sm">
          {t("audit.codeLabel")}
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoFocus
            autoComplete="off"
            aria-describedby={error ? "audit-scan-error" : undefined}
            className="rounded border border-border bg-surface px-2 py-1"
            placeholder={t("audit.codePlaceholder")}
          />
        </label>
        <Button requiresWrite type="submit" isLoading={pending}>
          {t("audit.addCode")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setCameraOpen(true)}
        >
          {t("audit.scanWithCamera")}
        </Button>
        {error && (
          <p
            id="audit-scan-error"
            role="alert"
            className="w-full text-sm text-danger-fg"
          >
            {error}
          </p>
        )}
      </form>
      <ScannerDialog
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onScan={(scanned) => {
          setCameraOpen(false);
          void send(scanned.trim());
        }}
      />
    </>
  );
}
