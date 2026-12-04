import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { useCollectionItems } from "../../hooks/useCollectionItems";
import { captureFrame, CameraError, openCamera, stopStream } from "../../lib/camera";
import {
  addCapture,
  listCaptures,
  removeCapture,
  subscribeCaptures,
  type CapturedPhoto,
} from "../../offline/captureQueue";
import { imagesApi } from "../../services/imagesApi";
import { Button } from "../ui/Button";
import { Select } from "../ui/Select";

interface BatchCaptureProps {
  collectionId: string;
}

function Thumbnail({ photo, alt }: { photo: CapturedPhoto; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const objectUrl = URL.createObjectURL(photo.blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo.blob]);
  return url ? <img src={url} alt={alt} className="aspect-square w-full rounded object-cover" /> : null;
}

/** Take N photos in a row (stored in IndexedDB), assign them to items later. */
export function BatchCapture({ collectionId }: BatchCaptureProps) {
  const { t } = useTranslation();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [photos, setPhotos] = useState<CapturedPhoto[]>([]);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [targets, setTargets] = useState<Record<number, string>>({});
  const { data: items = [] } = useCollectionItems(collectionId);

  const refresh = useCallback(() => {
    void listCaptures().then(setPhotos);
  }, []);

  useEffect(() => {
    refresh();
    return subscribeCaptures(refresh);
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;
    openCamera()
      .then(async (stream) => {
        if (cancelled) return stopStream(stream);
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) setCameraFailed(error instanceof CameraError || true);
      });
    return () => {
      cancelled = true;
      stopStream(streamRef.current);
      streamRef.current = null;
    };
  }, []);

  const shoot = async () => {
    if (!videoRef.current) return;
    const blob = await captureFrame(videoRef.current);
    if (!blob) return;
    await addCapture(blob);
    setMessage(t("capture.taken", { count: photos.length + 1 }));
  };

  const assign = async (photo: CapturedPhoto) => {
    const itemId = targets[photo.id];
    if (!itemId) return;
    const file = new File([photo.blob], `capture-${photo.id}.jpg`, { type: "image/jpeg" });
    try {
      await imagesApi.upload(itemId, file);
      await removeCapture(photo.id);
      setMessage(t("capture.assigned"));
    } catch {
      setMessage(t("capture.assignError"));
    }
  };

  const itemOptions = items.map((item) => ({
    value: item.id,
    label: item.catalogTitle ?? item.id,
  }));

  return (
    <div className="flex flex-col gap-4">
      {cameraFailed ? (
        <p role="alert" className="text-sm text-danger-fg">{t("scanner.error.unknown")}</p>
      ) : (
        <video
          ref={videoRef}
          playsInline
          muted
          aria-label={t("scanner.preview")}
          className="aspect-video w-full max-w-3xl rounded-lg bg-black object-cover"
        />
      )}
      <div>
        <Button requiresWrite type="button" onClick={() => void shoot()} disabled={cameraFailed}>
          {t("capture.shoot")}
        </Button>
      </div>
      <p role="status" className="text-sm text-content-muted">{message}</p>

      <section aria-labelledby="capture-queue-title">
        <h3 id="capture-queue-title" className="mb-2 font-semibold">
          {t("capture.queue", { count: photos.length })}
        </h3>
        {photos.length === 0 ? (
          <p className="text-sm text-content-muted">{t("capture.empty")}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
            {photos.map((photo, index) => (
              <li key={photo.id} className="flex flex-col gap-2 rounded border border-border p-2">
                <Thumbnail photo={photo} alt={t("capture.photoAlt", { number: index + 1 })} />
                <Select
                  label={t("capture.assignTo")}
                  placeholder={t("capture.pickItem")}
                  options={itemOptions}
                  value={targets[photo.id] ?? ""}
                  onChange={(event) =>
                    setTargets((prev) => ({ ...prev, [photo.id]: event.target.value }))
                  }
                />
                <div className="flex gap-2">
                  <Button requiresWrite type="button" disabled={!targets[photo.id]} onClick={() => void assign(photo)}>
                    {t("capture.assign")}
                  </Button>
                  <Button requiresWrite type="button" variant="secondary" onClick={() => void removeCapture(photo.id)}>
                    {t("capture.discard")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
