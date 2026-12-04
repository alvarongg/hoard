import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useImages } from "../../hooks/useImages";
import { uploadUrl } from "../../services/imagesApi";
import { partName } from "../../lib/parts";
import type { ItemImage } from "../../types/image";
import { Button } from "../ui/Button";
import { SelectControl } from "../ui/Select";

interface ItemPhotoManagerProps {
  itemId: string;
  /** Template part keys the photos can be tagged with. */
  partKeys: string[];
}

/**
 * Photos of an owned copy: upload many (file or camera), tag each with a part or "general",
 * reorder, choose the primary one and delete. Shown grouped by part.
 */
export function ItemPhotoManager({ itemId, partKeys }: ItemPhotoManagerProps) {
  const { t } = useTranslation();
  const images = useImages(itemId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [tag, setTag] = useState("");
  const [error, setError] = useState<string | null>(null);
  const list = images.data ?? [];
  const busy = images.upload.isPending || images.update.isPending || images.reorder.isPending;

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    try {
      for (const file of Array.from(files)) {
        await images.upload.mutateAsync({ file, componentKey: tag || null });
      }
    } catch {
      setError(t("photos.error"));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const move = (index: number, to: number) => {
    const ids = list.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    if (moved) ids.splice(to, 0, moved);
    images.reorder.mutate(ids);
  };

  const groups: { key: string | null; items: ItemImage[] }[] = [
    { key: null, items: list.filter((i) => !i.componentKey) },
    ...partKeys.map((k) => ({ key: k, items: list.filter((i) => i.componentKey === k) })),
    ...Array.from(new Set(list.map((i) => i.componentKey).filter((k): k is string => !!k && !partKeys.includes(k)))).map(
      (k) => ({ key: k, items: list.filter((i) => i.componentKey === k) }),
    ),
  ].filter((g) => g.items.length > 0);

  const tagOptions = (
    <>
      <option value="">{t("photos.general")}</option>
      {partKeys.map((k) => (
        <option key={k} value={k}>
          {partName(t, k)}
        </option>
      ))}
    </>
  );

  return (
    <section aria-labelledby="item-photos-title" className="rounded-lg border border-border p-4">
      <h2 id="item-photos-title" className="text-lg font-semibold">
        {t("photos.title")}
      </h2>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="photo-tag" className="text-sm font-medium text-content">
            {t("photos.uploadTag")}
          </label>
          <SelectControl
            id="photo-tag"
            value={tag}
            onChange={(e) => setTag(e.target.value)}
            className="rounded-md border border-border-strong px-3 py-2 text-sm"
          >
            {tagOptions}
          </SelectControl>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="item-photo-upload" className="text-sm font-medium text-content">
            {t("photos.upload")}
          </label>
          <input
            ref={fileRef}
            id="item-photo-upload"
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            disabled={busy}
            onChange={(e) => void onFiles(e.target.files)}
            className="text-sm"
          />
        </div>
      </div>
      <p className="mt-1 text-xs text-content-muted">{t("photos.hint")}</p>
      <div aria-live="polite">
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger-fg">
            {error}
          </p>
        )}
      </div>

      {list.length === 0 ? (
        <p className="mt-3 text-sm text-content-muted">{t("photos.empty")}</p>
      ) : (
        groups.map((g) => (
          <div key={g.key ?? "general"} className="mt-4">
            <h3 className="text-sm font-semibold text-content">
              {g.key ? partName(t, g.key) : t("photos.general")}
            </h3>
            <ul className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {g.items.map((img) => {
                const index = list.findIndex((i) => i.id === img.id);
                return (
                  <li key={img.id} className="flex flex-col gap-1 rounded border border-border p-2">
                    <img
                      src={uploadUrl(img.filePath)}
                      alt={img.description ?? img.fileName}
                      className="aspect-[3/4] w-full rounded object-cover"
                      loading="lazy"
                    />
                    {img.isPrimary && (
                      <span className="text-xs font-semibold text-accent-fg">{t("photos.primary")}</span>
                    )}
                    <label className="text-xs text-content-muted" htmlFor={`tag-${img.id}`}>
                      {t("photos.tagOf", { name: img.fileName })}
                    </label>
                    <SelectControl
                      id={`tag-${img.id}`}
                      value={img.componentKey ?? ""}
                      onChange={(e) =>
                        images.update.mutate({ id: img.id, data: { componentKey: e.target.value || null } })
                      }
                      className="rounded-md border border-border-strong px-1 py-1 text-xs"
                    >
                      {tagOptions}
                    </SelectControl>
                    <div className="flex flex-wrap gap-1">
                      <Button requiresWrite
                        variant="secondary"
                        type="button"
                        disabled={busy || img.isPrimary}
                        onClick={() => images.update.mutate({ id: img.id, data: { isPrimary: true } })}
                        aria-label={`${t("photos.makePrimary")} ${index + 1}`}
                      >
                        ★
                      </Button>
                      <Button
                        variant="secondary"
                        type="button"
                        disabled={busy || index === 0}
                        onClick={() => move(index, index - 1)}
                        aria-label={`${t("photos.moveUp")} ${index + 1}`}
                      >
                        ↑
                      </Button>
                      <Button
                        variant="secondary"
                        type="button"
                        disabled={busy || index === list.length - 1}
                        onClick={() => move(index, index + 1)}
                        aria-label={`${t("photos.moveDown")} ${index + 1}`}
                      >
                        ↓
                      </Button>
                      <Button requiresWrite
                        variant="danger"
                        type="button"
                        disabled={busy}
                        onClick={() => images.remove.mutate(img.id)}
                        aria-label={`${t("photos.remove")} ${index + 1}`}
                      >
                        ✕
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  );
}
