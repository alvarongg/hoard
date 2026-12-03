import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { CameraError, captureFrame, openCamera, stopStream } from "../../lib/camera";
import { buildSearchQuery, isOcrAvailable, recognizeText } from "../../lib/ocr";
import { lookupApi } from "../../services/lookupApi";
import type { LookupMatch } from "../../types/lookup";
import { Button } from "../ui/Button";

interface PhotoOcrSearchProps {
  /** Receives the OCR text query and the local catalog matches. */
  onResult: (query: string, matches: LookupMatch[]) => void;
}

type Status = "idle" | "working" | "empty" | "error";

/** Optional: photograph a cover, read its text locally, search the catalog. */
export function PhotoOcrSearch({ onResult }: PhotoOcrSearchProps) {
  const { t, i18n } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [cameraError, setCameraError] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  useEffect(() => {
    let cancelled = false;
    void isOcrAvailable(i18n.language).then(async (ok) => {
      if (cancelled) return;
      setAvailable(ok);
      if (!ok) return;
      try {
        const stream = await openCamera();
        if (cancelled) return stopStream(stream);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (error) {
        if (error instanceof CameraError) setCameraError(true);
        else setCameraError(true);
      }
    });
    return () => {
      cancelled = true;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, [i18n.language]);

  if (available === null) return <p role="status">{t("common.loading")}</p>;
  if (!available) {
    return <p className="text-sm text-content-muted">{t("scanner.ocrUnavailable")}</p>;
  }
  if (cameraError) {
    return <p role="alert" className="text-sm text-danger-fg">{t("scanner.error.unknown")}</p>;
  }

  const run = async () => {
    const video = videoRef.current;
    if (!video) return;
    setStatus("working");
    try {
      const blob = await captureFrame(video);
      if (!blob) throw new Error("no-frame");
      const query = buildSearchQuery(await recognizeText(blob, i18n.language));
      if (!query) {
        setStatus("empty");
        return;
      }
      onResult(query, await lookupApi.byTitle(query));
      setStatus("idle");
    } catch {
      setStatus("error");
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={videoRef}
        playsInline
        muted
        aria-label={t("scanner.preview")}
        className="aspect-video w-full rounded-lg bg-black object-cover"
      />
      <div>
        <Button type="button" isLoading={status === "working"} onClick={() => void run()}>
          {t("scanner.ocrRead")}
        </Button>
      </div>
      <p role="status" className="text-sm text-content-muted">
        {status === "empty" && t("scanner.ocrEmpty")}
        {status === "error" && t("scanner.ocrError")}
      </p>
    </div>
  );
}
