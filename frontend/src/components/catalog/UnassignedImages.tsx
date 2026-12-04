import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCatalogPhotos } from "../../hooks/useCatalogSearch";
import { assignImage, moveUnassigned, removeImage, splitImages } from "../../lib/catalogImages";
import type { ImageInput } from "../../services/catalogSearchApi";
import { IMAGE_TYPES, type CatalogImage } from "../../types/catalogSearch";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { ItemCover } from "../ui/ItemCover";
import { Select } from "../ui/Select";
import { CardGrid, CardItem } from "../motion";
import { ExternalAnchor } from "./SourcesList";

interface UnassignedImagesProps {
  itemId: string;
  images: CatalogImage[];
  canEdit: boolean;
}

const toInput = (img: CatalogImage): ImageInput => ({
  url: img.url,
  type: img.type,
  manual: img.manual,
  source: img.source ?? null,
});

/** Pictures brought from the web (extension) waiting for the user to choose their part. */
export function UnassignedImages({ itemId, images, canEdit }: UnassignedImagesProps) {
  const { t } = useTranslation();
  const { replace } = useCatalogPhotos(itemId);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { unassigned } = splitImages(images);
  if (unassigned.length === 0) return null;

  const apply = (next: CatalogImage[]) => {
    setError(null);
    replace.mutate(next.map(toInput), {
      onSuccess: () => setMessage(t("catalogUx.unassigned.saved")),
      onError: () => setError(t("catalogUx.unassigned.error")),
    });
  };
  const options = IMAGE_TYPES.map((v) => ({ value: v, label: t(`catalogUx.imageTypes.${v}`) }));

  return (
    <section aria-labelledby="unassigned-title" className="rounded-lg border border-warning-soft-border bg-warning-soft p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="unassigned-title" className="text-lg font-semibold">
          {t("catalogUx.unassigned.title")}
        </h2>
        <Badge label={t("catalogUx.unassigned.badge", { count: unassigned.length })} tone="warning" pop />
      </div>
      <p className="mt-1 text-sm text-content-muted">
        {canEdit ? t("catalogUx.unassigned.hint") : t("catalogUx.unassigned.readOnly")}
      </p>
      <div aria-live="polite">
        {message && !error && <p className="mt-2 text-sm text-success-fg">{message}</p>}
        {error && <p role="alert" className="mt-2 text-sm text-danger-fg">{error}</p>}
      </div>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        <CardGrid count={unassigned.length}>
          {unassigned.map((img, i) => (
            <CardItem as="li" key={img.url} index={i} count={unassigned.length}>
              <div className="flex gap-3 rounded border border-border bg-surface p-2">
                <ItemCover src={img.thumbUrl ?? img.localUrl ?? img.url} title="" size="md" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <p className="text-xs text-content-muted">
                    {img.width && img.height ? `${img.width}×${img.height}` : null}
                    {img.originUrl && (
                      <>
                        {" · "}
                        <ExternalAnchor href={img.originUrl}>{t("catalogUx.unassigned.imageSource")}</ExternalAnchor>
                      </>
                    )}
                    {img.pageUrl && (
                      <>
                        {" · "}
                        <ExternalAnchor href={img.pageUrl}>{t("catalogUx.unassigned.pageSource")}</ExternalAnchor>
                      </>
                    )}
                  </p>
                  {canEdit && (
                    <>
                      <Select
                        label={t("catalogUx.unassigned.assign")}
                        value=""
                        placeholder={t("catalogUx.unassigned.choose")}
                        disabled={replace.isPending}
                        onChange={(e) => e.target.value && apply(assignImage(images, img.url, e.target.value))}
                        options={options}
                      />
                      <div className="flex flex-wrap gap-1">
                        <Button requiresWrite
                          variant="secondary"
                          type="button"
                          disabled={replace.isPending}
                          onClick={() => apply(assignImage(images, img.url, "photo", true))}
                        >
                          {t("catalogUx.unassigned.makeCover")}
                        </Button>
                        <Button requiresWrite
                          variant="secondary"
                          type="button"
                          disabled={replace.isPending || i === 0}
                          aria-label={`${t("catalogUx.unassigned.moveUp")} ${i + 1}`}
                          onClick={() => apply(moveUnassigned(images, img.url, -1))}
                        >
                          ↑
                        </Button>
                        <Button requiresWrite
                          variant="secondary"
                          type="button"
                          disabled={replace.isPending || i === unassigned.length - 1}
                          aria-label={`${t("catalogUx.unassigned.moveDown")} ${i + 1}`}
                          onClick={() => apply(moveUnassigned(images, img.url, 1))}
                        >
                          ↓
                        </Button>
                        <Button requiresWrite
                          variant="danger"
                          type="button"
                          disabled={replace.isPending}
                          aria-label={`${t("catalogUx.unassigned.remove")} ${i + 1}`}
                          onClick={() => apply(removeImage(images, img.url))}
                        >
                          {t("catalogUx.unassigned.remove")}
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </CardItem>
          ))}
        </CardGrid>
      </ul>
    </section>
  );
}
