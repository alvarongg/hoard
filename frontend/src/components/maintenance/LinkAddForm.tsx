import { useState } from "react";
import { useTranslation } from "react-i18next";
import { classifyUrl } from "../../lib/links";
import type { LinkInput, LinkKind } from "../../types/maintenance";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { kindOptions, providerLabel } from "./linkKinds";

interface LinkAddFormProps {
  onAdd: (link: LinkInput) => void;
  isLoading?: boolean;
}

/** URL + type + optional title. Detects the provider as soon as a URL is typed or pasted. */
export function LinkAddForm({ onAdd, isLoading = false }: LinkAddFormProps) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [chosen, setChosen] = useState<LinkKind | null>(null);
  const info = classifyUrl(url);
  const kind = chosen ?? info?.suggestedKind ?? "other";
  const invalid = url.trim() !== "" && info === null;

  const submit = () => {
    if (!info) return;
    onAdd({ url: url.trim(), title: title.trim() || null, kind });
    setUrl("");
    setTitle("");
    setChosen(null);
  };
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    submit();
  };

  return (
    <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto] md:items-end" onKeyDown={onEnter}>
      <Input
        label={t("maintenance.links.url")}
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        error={invalid ? t("maintenance.links.invalidUrl") : undefined}
        placeholder="https://"
      />
      <Select
        label={t("maintenance.links.kind")}
        value={kind}
        options={kindOptions(t)}
        onChange={(e) => setChosen(e.target.value as LinkKind)}
      />
      <Input label={t("maintenance.links.titleOptional")} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      <Button requiresWrite type="button" isLoading={isLoading} disabled={!info} onClick={submit}>
        {t("maintenance.links.add")}
      </Button>
      {info && (
        <p role="status" className="text-xs text-content-muted md:col-span-4">
          {t("maintenance.links.detected", {
            provider: providerLabel({ provider: info.provider, host: info.host, url }),
            kind: t(`maintenance.links.kinds.${info.suggestedKind}`),
          })}
        </p>
      )}
    </div>
  );
}
