import { BookOpen, Link as LinkIcon, Network, PlayCircle, ShoppingCart, type LucideIcon } from "lucide-react";
import type { TFunction } from "i18next";
import type { LinkKind, MaintenanceLink } from "../../types/maintenance";

export const KIND_ICONS: Record<LinkKind, LucideIcon> = {
  manual: BookOpen,
  diagram: Network,
  video: PlayCircle,
  purchase: ShoppingCart,
  other: LinkIcon,
};

export function kindOptions(t: TFunction) {
  return (["manual", "diagram", "video", "purchase", "other"] as LinkKind[]).map((value) => ({
    value,
    label: t(`maintenance.links.kinds.${value}`),
  }));
}

/** Badge text: "YouTube", "Vimeo" or the domain without ``www.``. */
export function providerLabel(link: Pick<MaintenanceLink, "provider" | "host" | "url">): string {
  if (link.provider === "youtube") return "YouTube";
  if (link.provider === "vimeo") return "Vimeo";
  return (link.host ?? new URL(link.url).hostname).replace(/^www\./, "");
}

export function linkLabel(link: MaintenanceLink): string {
  return link.title?.trim() || providerLabel(link);
}
