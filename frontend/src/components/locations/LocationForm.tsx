import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";

const KIND_SUGGESTIONS = ["house", "room", "furniture", "shelf", "box"] as const;

interface LocationFormProps {
  initialName?: string;
  initialKind?: string | null;
  submitLabel: string;
  onSubmit: (values: { name: string; kind: string | null }) => void;
  onCancel: () => void;
  isPending?: boolean;
}

export function LocationForm({
  initialName = "",
  initialKind = null,
  submitLabel,
  onSubmit,
  onCancel,
  isPending = false,
}: LocationFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [kind, setKind] = useState(initialKind ?? "");

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSubmit({ name: trimmed, kind: kind.trim() || null });
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
      <label className="flex flex-col gap-1 text-sm">
        {t("locations.name")}
        <input
          required
          maxLength={200}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded border border-border bg-surface px-2 py-1"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {t("locations.kind")}
        <input
          list="location-kinds"
          maxLength={30}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          className="rounded border border-border bg-surface px-2 py-1"
        />
        <datalist id="location-kinds">
          {KIND_SUGGESTIONS.map((k) => (
            <option key={k} value={t(`locations.kinds.${k}`)} />
          ))}
        </datalist>
      </label>
      <Button requiresWrite type="submit" isLoading={isPending}>
        {submitLabel}
      </Button>
      <Button type="button" variant="secondary" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
    </form>
  );
}
