import { UNASSIGNED_IMAGE_TYPE, type CatalogImage } from "../types/catalogSearch";

export const isUnassigned = (img: CatalogImage): boolean => img.type === UNASSIGNED_IMAGE_TYPE;

/** Splits an item's pictures into the ones with a part and the ones still to classify. */
export function splitImages(images: CatalogImage[]): {
  classified: CatalogImage[];
  unassigned: CatalogImage[];
} {
  return {
    classified: images.filter((img) => !isUnassigned(img)),
    unassigned: images.filter(isUnassigned),
  };
}

/** Classified pictures first (they decide the cover), unclassified ones after. */
export function mergeImages(
  classified: CatalogImage[],
  unassigned: CatalogImage[],
): CatalogImage[] {
  return [...classified, ...unassigned];
}

/** Assigns a part to one picture. `asCover` also moves it to the front of the classified ones. */
export function assignImage(
  images: CatalogImage[],
  url: string,
  type: string,
  asCover = false,
): CatalogImage[] {
  const { classified, unassigned } = splitImages(images);
  const target = unassigned.find((img) => img.url === url);
  if (!target) return images;
  const assigned = { ...target, type };
  const rest = unassigned.filter((img) => img.url !== url);
  return mergeImages(asCover ? [assigned, ...classified] : [...classified, assigned], rest);
}

export function removeImage(images: CatalogImage[], url: string): CatalogImage[] {
  return images.filter((img) => img.url !== url);
}

/** Moves a picture one place up/down among the unclassified ones. */
export function moveUnassigned(
  images: CatalogImage[],
  url: string,
  direction: -1 | 1,
): CatalogImage[] {
  const { classified, unassigned } = splitImages(images);
  const from = unassigned.findIndex((img) => img.url === url);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= unassigned.length) return images;
  const next = [...unassigned];
  const [moved] = next.splice(from, 1);
  if (moved) next.splice(to, 0, moved);
  return mergeImages(classified, next);
}
