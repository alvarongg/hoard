import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import type { FieldSchema, FieldSchemaUpdate } from "../../types/fieldSchema";

interface FieldSchemaRowProps {
  field: FieldSchema;
  onSave: (data: FieldSchemaUpdate) => void;
  onDelete: () => void;
}

/** One custom field definition: read view with edit (label, options, required) and delete. */
export function FieldSchemaRow({ field, onSave, onDelete }: FieldSchemaRowProps) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [label, setLabel] = useState(field.fieldLabel);
  const [options, setOptions] = useState((field.fieldOptions?.values ?? []).join(", "));
  const [required, setRequired] = useState(field.isRequired);
  const isSelect = field.fieldType === "select";

  const values = [...new Set(options.split(",").map((v) => v.trim()).filter(Boolean))];
  const canSave = label.trim() !== "" && (!isSelect || values.length > 0);

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    onSave({
      fieldLabel: label.trim(),
      isRequired: required,
      ...(isSelect ? { fieldOptions: { values } } : {}),
    });
    setEditing(false);
  };

  if (editing) {
    return (
      <li className="rounded-md border border-border p-3">
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <Input label={t("customFields.label")} value={label} onChange={(e) => setLabel(e.target.value)} />
          {isSelect && (
            <Input
              label={t("customFields.options")}
              value={options}
              onChange={(e) => setOptions(e.target.value)}
            />
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />
            {t("customFields.required")}
          </label>
          <Button requiresWrite type="submit" disabled={!canSave}>
            {t("common.save")}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </Button>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3 text-sm">
      <span className="font-medium">{field.fieldLabel}</span>
      <code className="text-xs text-content-muted">{field.fieldName}</code>
      <span>{t(`customFields.types.${field.fieldType}`)}</span>
      {field.isRequired && <span className="text-warning-fg">{t("customFields.required")}</span>}
      {isSelect && <span className="text-content-muted">{(field.fieldOptions?.values ?? []).join(", ")}</span>}
      <span className="ml-auto flex gap-2">
        <Button requiresWrite
          type="button"
          variant="secondary"
          aria-label={t("customFields.editLabel", { name: field.fieldLabel })}
          onClick={() => setEditing(true)}
        >
          {t("common.edit")}
        </Button>
        {confirmDelete ? (
          <>
            <Button requiresWrite type="button" variant="danger" onClick={onDelete}>
              {t("customFields.deleteYes")}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirmDelete(false)}>
              {t("common.cancel")}
            </Button>
          </>
        ) : (
          <Button requiresWrite
            type="button"
            variant="danger"
            aria-label={t("customFields.deleteLabel", { name: field.fieldLabel })}
            onClick={() => setConfirmDelete(true)}
          >
            {t("common.delete")}
          </Button>
        )}
      </span>
    </li>
  );
}
