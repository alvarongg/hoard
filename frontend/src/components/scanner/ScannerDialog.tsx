import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { createBarcodeReader, type BarcodeReader } from "../../lib/barcodeReader";
import {
  openCamera,
  setTorch,
  stopStream,
  supportsTorch,
  type CameraErrorKind,
} from "../../lib/camera";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";

const SCAN_INTERVAL_MS = 250;
const CAMERA_ERROR_KINDS: CameraErrorKind[] = [
  "insecure",
  "unsupported",
  "denied",
  "notFound",
  "unknown",
];

function errorKind(caught: unknown): CameraErrorKind {
  const kind = (caught as { kind?: CameraErrorKind } | null)?.kind;
  return kind && CAMERA_ERROR_KINDS.includes(kind) ? kind : "unknown";
}

interface ScannerViewProps {
  /** Called once with the raw text of the first code read (or typed). */
  onScan: (code: string) => void;
}

/** Camera preview + continuous decoding + manual entry fallback. */
export function ScannerView({ onScan }: ScannerViewProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;
  const [error, setError] = useState<CameraErrorKind | null>(null);
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manual, setManual] = useState("");

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | undefined;

    async function start(): Promise<void> {
      try {
        const stream = await openCamera();
        if (cancelled) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        setTorchAvailable(supportsTorch(stream));
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        const reader: BarcodeReader = await createBarcodeReader();
        let busy = false;
        timer = setInterval(() => {
          if (busy || cancelled || !video) return;
          busy = true;
          reader
            .detect(video)
            .then((text) => {
              if (text && !cancelled) {
                cancelled = true;
                onScanRef.current(text);
              }
            })
            .catch(() => undefined)
            .finally(() => {
              busy = false;
            });
        }, SCAN_INTERVAL_MS);
      } catch (caught) {
        if (!cancelled) {
          setError(errorKind(caught));
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const toggleTorch = useCallback(async () => {
    const next = !torchOn;
    if (await setTorch(streamRef.current, next)) setTorchOn(next);
  }, [torchOn]);

  const submitManual = (event: React.FormEvent) => {
    event.preventDefault();
    const value = manual.trim();
    if (value) onScanRef.current(value);
  };

  return (
    <div className="flex flex-col gap-3">
      {error ? (
        <div role="alert" className="rounded border border-warning-soft-border bg-warning-soft p-3 text-sm text-warning-soft-fg">
          <p>{t(`scanner.error.${error}`)}</p>
          {error === "insecure" && <p className="mt-1">{t("scanner.secureContextHint")}</p>}
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            aria-label={t("scanner.preview")}
            className="aspect-video w-full object-cover"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[10%] top-1/2 h-0.5 bg-red-500/80 motion-safe:animate-pulse"
          />
        </div>
      )}
      <p className="text-sm text-content-muted" role="status">
        {error ? t("scanner.manualOnly") : t("scanner.aim")}
      </p>
      {torchAvailable && (
        <Button type="button" variant="secondary" aria-pressed={torchOn} onClick={() => void toggleTorch()}>
          {torchOn ? t("scanner.torchOff") : t("scanner.torchOn")}
        </Button>
      )}
      <form onSubmit={submitManual} className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label={t("scanner.manualLabel")}
            value={manual}
            inputMode="numeric"
            autoComplete="off"
            onChange={(event) => setManual(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={!manual.trim()}>
          {t("scanner.manualUse")}
        </Button>
      </form>
    </div>
  );
}

interface ScannerDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}

/** Reusable scanner modal. `onScan` receives the raw code text. */
export function ScannerDialog({ isOpen, onClose, onScan }: ScannerDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t("scanner.title")}>
      <ScannerView onScan={onScan} />
    </Modal>
  );
}
