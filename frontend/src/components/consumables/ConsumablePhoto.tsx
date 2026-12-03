import { consumablePhotoUrl } from "../../services/consumablesApi";
import type { Consumable } from "../../types/consumable";

interface ConsumablePhotoProps {
  consumable: Pick<Consumable, "id" | "hasPhoto" | "updatedAt" | "name">;
  className?: string;
}

/** Thumbnail, or a neutral placeholder tile when there is no photo (decorative). */
export function ConsumablePhoto({ consumable, className = "h-14 w-14" }: ConsumablePhotoProps) {
  if (!consumable.hasPhoto) {
    return (
      <span
        aria-hidden="true"
        className={`flex shrink-0 items-center justify-center rounded-md bg-gray-100 text-xl text-gray-400 ${className}`}
      >
        ▢
      </span>
    );
  }
  return (
    <img
      src={consumablePhotoUrl(consumable.id, consumable.updatedAt)}
      alt=""
      loading="lazy"
      className={`shrink-0 rounded-md object-cover ${className}`}
    />
  );
}
