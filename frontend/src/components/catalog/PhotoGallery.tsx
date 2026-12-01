import { useState } from "react";
import { useTranslation } from "react-i18next";
import { splitImages } from "../../lib/catalogImages";
import type { CatalogImage } from "../../types/catalogSearch";
import { ItemCover } from "../ui/ItemCover";
import { ExternalAnchor } from "./SourcesList";

interface PhotoGalleryProps {
  images: CatalogImage[];
  coverUrl: string | null | undefined;
  coverLocalUrl: string | null | undefined;
  title: string;
}

/** Read-only gallery: big photo + typed thumbnails. Local (offline) copy first. */
export function PhotoGallery({ images: allImages, coverUrl, coverLocalUrl, title }: PhotoGalleryProps) {
  const { t } = useTranslation();
  const images = splitImages(allImages).classified;
  const [index, setIndex] = useState(0);
  const current = images[index];
  const src = current ? (current.localUrl ?? current.url) : (coverLocalUrl ?? coverUrl);
  const fallback = current ? (current.localUrl ? current.url : null) : coverLocalUrl ? coverUrl : null;

  return (
    <div className="flex w-full max-w-sm flex-col gap-2">
      <ItemCover src={src} fallbackSrc={fallback} title={title} size="fluid" />
      {current && (current.source || current.license || current.pageUrl) && (
        <p className="text-xs text-content-muted" data-testid="photo-credit">
          {[current.source, current.license].filter(Boolean).join(" · ")}
          {current.pageUrl && (
            <>
              {current.source || current.license ? " · " : ""}
              <ExternalAnchor href={current.pageUrl}>{t("sources.photoSource")}</ExternalAnchor>
            </>
          )}
        </p>
      )}
      {images.length > 1 && (
        <ul className="flex flex-wrap gap-2" aria-label={t("catalogUx.photos.title")}>
          {images.map((img, i) => (
            <li key={img.url}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-pressed={i === index}
                aria-label={`${t(`catalogUx.imageTypes.${img.type}`, { defaultValue: img.type })} ${i + 1}`}
                className={`rounded border p-0.5 ${i === index ? "border-accent" : "border-border"}`}
              >
                <ItemCover
                  src={img.localUrl ?? img.url}
                  fallbackSrc={img.localUrl ? img.url : null}
                  title=""
                  size="sm"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
