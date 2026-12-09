import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAttachments } from "../../hooks/useItemExtras";
import { formatBytes } from "../../lib/warranty";
import { attachmentUrl } from "../../services/itemExtrasApi";
import {
  ATTACHMENT_KINDS,
  ATTACHMENT_MIME_TYPES,
  type AttachmentKind,
  type ItemAttachment,
} from "../../types/itemExtras";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { Select } from "../ui/Select";

interface ItemAttachmentsProps {
  itemId: string;
}

function Preview({ attachment }: { attachment: ItemAttachment }) {
  const { t } = useTranslation();
  const src = attachmentUrl(attachment.id, true);
  if (attachment.mimeType === "application/pdf") {
    return <iframe src={src} title={attachment.fileName} className="h-[75vh] w-full rounded border" />;
  }
  return <img src={src} alt={t("itemExtras.attachments.previewAlt", { name: attachment.fileName })} className="mx-auto max-h-[75vh]" />;
}

/** Documents of an owned copy (invoice, manual, grading certificate): upload, preview, download, delete. */
export function ItemAttachments({ itemId }: ItemAttachmentsProps) {
  const { t } = useTranslation();
  const attachments = useAttachments(itemId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<AttachmentKind>("invoice");
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ItemAttachment | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const list = attachments.data ?? [];

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!ATTACHMENT_MIME_TYPES.includes(file.type)) {
      setError(t("itemExtras.attachments.badType"));
      return;
    }
    try {
      await attachments.upload.mutateAsync({ file, kind, title: title.trim() || undefined });
      setTitle("");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("itemExtras.attachments.error"));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <section aria-labelledby="item-attachments" className="rounded-lg border border-border p-4">
      <h2 id="item-attachments" className="text-lg font-semibold">
        {t("itemExtras.attachments.title")}
      </h2>
      <p className="text-sm text-content-muted">{t("itemExtras.attachments.hint")}</p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Select
          label={t("itemExtras.attachments.kind")}
          value={kind}
          onChange={(e) => setKind(e.target.value as AttachmentKind)}
          options={ATTACHMENT_KINDS.map((k) => ({ value: k, label: t(`itemExtras.attachments.kinds.${k}`) }))}
        />
        <Input
          label={t("itemExtras.attachments.titleField")}
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
        <div className="flex flex-col gap-1">
          <label htmlFor="attachment-file" className="text-sm font-medium text-content">
            {t("itemExtras.attachments.upload")}
          </label>
          <input
            id="attachment-file"
            ref={fileRef}
            type="file"
            accept={ATTACHMENT_MIME_TYPES.join(",")}
            disabled={attachments.upload.isPending}
            onChange={(e) => void onFile(e.target.files?.[0])}
            className="text-sm"
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {list.length === 0 ? (
        <p className="mt-3 text-sm text-content-muted">{t("itemExtras.attachments.empty")}</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {list.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 text-sm">
              <span className="font-medium">{a.title || a.fileName}</span>
              <span className="text-content-muted">
                {t(`itemExtras.attachments.kinds.${a.kind}`)} · {formatBytes(a.fileSize)}
              </span>
              <Button variant="secondary" type="button" onClick={() => setPreview(a)}
                aria-label={t("itemExtras.attachments.previewOf", { name: a.title || a.fileName })}>
                {t("itemExtras.attachments.preview")}
              </Button>
              <a
                href={attachmentUrl(a.id)}
                download={a.fileName}
                className="text-accent-fg underline"
                aria-label={t("itemExtras.attachments.downloadOf", { name: a.title || a.fileName })}
              >
                {t("itemExtras.attachments.download")}
              </a>
              {confirmId === a.id ? (
                <span className="flex items-center gap-2">
                  <Button requiresWrite
                    variant="danger"
                    type="button"
                    onClick={() => attachments.remove.mutate(a.id, { onSuccess: () => setConfirmId(null) })}
                  >
                    {t("itemExtras.attachments.deleteYes")}
                  </Button>
                  <Button variant="secondary" type="button" onClick={() => setConfirmId(null)}>
                    {t("common.cancel")}
                  </Button>
                </span>
              ) : (
                <Button requiresWrite variant="danger" type="button" onClick={() => setConfirmId(a.id)}
                  aria-label={t("itemExtras.attachments.deleteOf", { name: a.title || a.fileName })}>
                  {t("itemExtras.attachments.delete")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Modal
        isOpen={preview !== null}
        onClose={() => setPreview(null)}
        title={preview ? preview.title || preview.fileName : ""}
        wide
      >
        {preview && <Preview attachment={preview} />}
      </Modal>
    </section>
  );
}
