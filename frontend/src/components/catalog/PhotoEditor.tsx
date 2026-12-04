import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCatalogPhotos } from "../../hooks/useCatalogSearch";
import { mergeImages, splitImages } from "../../lib/catalogImages";
import { IMAGE_TYPES, type CatalogImage } from "../../types/catalogSearch";
import type { ImageInput } from "../../services/catalogSearchApi";
import { Button } from "../ui/Button";
import { ItemCover } from "../ui/ItemCover";
import { Select } from "../ui/Select";

interface PhotoEditorProps {
  itemId: string;
  images: CatalogImage[];
}

const toInput = (img: CatalogImage): ImageInput => ({
  url: img.url,
  type: img.type,
  manual: img.manual,
  source: img.source ?? null,
});

/** Admin-only photo manager: upload (file or camera), reorder, primary, type, delete. */
export function PhotoEditor({ itemId, images: allImages }: PhotoEditorProps) {
  const { classified: images, unassigned } = splitImages(allImages);
  const { t } = useTranslation();
  const { upload, replace } = useCatalogPhotos(itemId);
  const [uploadType, setUploadType] = useState("photo");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = upload.isPending || replace.isPending;

  const apply = (next: CatalogImage[]) => {
    setError(null);
    replace.mutate(mergeImages(next, unassigned).map(toInput), {
      onSuccess: () => setMessage(t("catalogUx.photos.saved")),
      onError: () => setError(t("catalogUx.photos.error")),
    });
  };

  const move = (from: number, to: number) => {
    const next = [...images];
    const [item] = next.splice(from, 1);
    if (item) next.splice(to, 0, item);
    apply(next);
  };

  const onFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    upload.mutate(
      { files: Array.from(files), type: uploadType },
      {
        onSuccess: () => setMessage(t("catalogUx.photos.saved")),
        onError: () => setError(t("catalogUx.photos.error")),
      },
    );
    if (fileRef.current) fileRef.current.value = "";
  };

  const typeOptions = IMAGE_TYPES.map((v) => ({ value: v, label: t(`catalogUx.imageTypes.${v}`) }));

  return (
    <section aria-labelledby="photo-editor-title" className="rounded-lg border border-border p-4">
      <h2 id="photo-editor-title" className="text-lg font-semibold">
        {t("catalogUx.photos.manage")}
      </h2>

      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Select
          label={t("catalogUx.photos.uploadType")}
          value={uploadType}
          onChange={(e) => setUploadType(e.target.value)}
          options={typeOptions}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="photo-upload" className="text-sm font-medium text-content">
            {t("catalogUx.photos.upload")}
          </label>
          <input
            ref={fileRef}
            id="photo-upload"
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            disabled={busy}
            onChange={(e) => onFiles(e.target.files)}
            className="text-sm"
          />
        </div>
      </div>
      <p className="mt-1 text-xs text-content-muted">{t("catalogUx.photos.uploadHint")}</p>

      <div aria-live="polite">
        {message && !error && <p className="mt-2 text-sm text-success-fg">{message}</p>}
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger-fg">
            {error}
          </p>
        )}
      </div>

      {images.length === 0 ? (
        <p className="mt-3 text-sm text-content-muted">{t("catalogUx.photos.empty")}</p>
      ) : (
        <ol className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {images.map((img, i) => (
            <li key={img.url} className="flex gap-3 rounded border border-border p-2">
              <ItemCover
                src={img.localUrl ?? img.url}
                fallbackSrc={img.localUrl ? img.url : null}
                title={`${t(`catalogUx.imageTypes.${img.type}`, { defaultValue: img.type })} ${i + 1}`}
                size="md"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <p className="text-xs text-content-muted">
                  {i === 0 && <strong>{t("catalogUx.photos.primary")} · </strong>}
                  {img.manual ? t("catalogUx.photos.manual") : t("catalogUx.photos.official")}
                </p>
                <Select
                  label={t("catalogUx.photos.type")}
                  value={img.type}
                  disabled={busy}
                  onChange={(e) =>
                    apply(images.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))
                  }
                  options={typeOptions}
                />
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={busy || i === 0}
                    onClick={() => move(i, 0)}
                  >
                    {t("catalogUx.photos.makePrimary")}
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={busy || i === 0}
                    onClick={() => move(i, i - 1)}
                    aria-label={`${t("catalogUx.photos.moveUp")} ${i + 1}`}
                  >
                    ↑
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    disabled={busy || i === images.length - 1}
                    onClick={() => move(i, i + 1)}
                    aria-label={`${t("catalogUx.photos.moveDown")} ${i + 1}`}
                  >
                    ↓
                  </Button>
                  <Button requiresWrite
                    variant="danger"
                    type="button"
                    disabled={busy}
                    onClick={() => apply(images.filter((_, j) => j !== i))}
                    aria-label={`${t("catalogUx.photos.remove")} ${i + 1}`}
                  >
                    {t("catalogUx.photos.remove")}
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
