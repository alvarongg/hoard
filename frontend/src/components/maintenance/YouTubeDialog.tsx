import { useTranslation } from "react-i18next";
import { youtubeEmbedUrl } from "../../lib/links";
import { Modal } from "../ui/Modal";

interface YouTubeDialogProps {
  videoId: string;
  title: string;
  url: string;
  onClose: () => void;
}

/** Embedded player. Mount it only after the user asks: nothing external loads before. */
export function YouTubeDialog({ videoId, title, url, onClose }: YouTubeDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal isOpen onClose={onClose} title={title} wide>
      <p className="mb-2 text-sm text-content-muted">{t("maintenance.links.youtubeNotice")}</p>
      <div className="aspect-video w-full overflow-hidden rounded-md bg-surface-muted">
        <iframe
          title={title}
          src={youtubeEmbedUrl(videoId)}
          className="h-full w-full"
          allow="encrypted-media; picture-in-picture; fullscreen"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      </div>
      <p className="mt-2 text-sm">
        <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-accent-fg underline">
          {t("maintenance.links.openYoutube")}
        </a>
      </p>
    </Modal>
  );
}
