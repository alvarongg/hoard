import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui/Button";
import { ErrorMessage } from "../../../components/ui/ErrorMessage";
import { Input } from "../../../components/ui/Input";
import { Select } from "../../../components/ui/Select";
import { FieldSchemaRow } from "../../../components/fieldSchemas/FieldSchemaRow";
import { useMainCategories, useSubCategories } from "../../../hooks/useCategories";
import { useFieldSchemas } from "../../../hooks/useFieldSchemas";
import { FIELD_TYPES, type FieldType } from "../../../types/fieldSchema";

const NAME_PATTERN = /^[a-z][a-z0-9_]{0,49}$/;

function parseOptions(raw: string): string[] {
  return [...new Set(raw.split(",").map((v) => v.trim()).filter(Boolean))];
}

/** Admin: define the custom fields of each sub-category (text, number, date, yes/no, list). */
export function FieldSchemasTab() {
  const { t } = useTranslation();
  const [mainId, setMainId] = useState("");
  const [subId, setSubId] = useState("");
  const mains = useMainCategories().data ?? [];
  const subs = useSubCategories(mainId).data ?? [];
  const schemas = useFieldSchemas(subId || null);

  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [type, setType] = useState<FieldType>("text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);

  const nameValid = NAME_PATTERN.test(name);
  const optionList = parseOptions(options);
  const canCreate =
    !!subId && nameValid && label.trim() !== "" && (type !== "select" || optionList.length > 0);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) return;
    schemas.create.mutate(
      {
        subCategoryId: subId,
        fieldName: name,
        fieldLabel: label.trim(),
        fieldType: type,
        fieldOptions: type === "select" ? { values: optionList } : null,
        isRequired: required,
        sortOrder: (schemas.data?.length ?? 0) + 1,
      },
      {
        onSuccess: () => {
          setName("");
          setLabel("");
          setOptions("");
          setRequired(false);
        },
      },
    );
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-content-muted">{t("customFields.hint")}</p>
      <div className="grid max-w-3xl gap-3 md:grid-cols-2">
        <Select
          label={t("customFields.mainCategory")}
          value={mainId}
          placeholder="—"
          onChange={(e) => {
            setMainId(e.target.value);
            setSubId("");
          }}
          options={mains.map((m) => ({ value: m.id, label: m.name }))}
        />
        <Select
          label={t("customFields.subCategory")}
          value={subId}
          placeholder="—"
          disabled={!mainId}
          onChange={(e) => setSubId(e.target.value)}
          options={subs.map((s) => ({ value: s.id, label: s.name }))}
        />
      </div>

      {subId && (
        <>
          <section aria-label={t("customFields.title")}>
            {schemas.isError && <ErrorMessage message={t("errors.loadFailed")} />}
            {(schemas.data ?? []).length === 0 ? (
              <p className="text-sm text-content-muted">{t("customFields.empty")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {(schemas.data ?? []).map((f) => (
                  <FieldSchemaRow
                    key={f.id}
                    field={f}
                    onSave={(data) => schemas.update.mutate({ id: f.id, data })}
                    onDelete={() => schemas.remove.mutate(f.id)}
                  />
                ))}
              </ul>
            )}
          </section>

          <form onSubmit={submit} className="grid max-w-3xl gap-3 rounded-lg border border-border p-4 md:grid-cols-2">
            <h2 className="text-lg font-semibold md:col-span-2">{t("customFields.add")}</h2>
            <Input
              label={t("customFields.key")}
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={name && !nameValid ? t("customFields.keyInvalid") : undefined}
            />
            <Input
              label={t("customFields.label")}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <Select
              label={t("customFields.type")}
              value={type}
              onChange={(e) => setType(e.target.value as FieldType)}
              options={FIELD_TYPES.map((v) => ({ value: v, label: t(`customFields.types.${v}`) }))}
            />
            {type === "select" && (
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
            <div className="md:col-span-2">
              <Button requiresWrite type="submit" disabled={!canCreate || schemas.create.isPending}>
                {t("customFields.create")}
              </Button>
            </div>
            {schemas.create.isError && (
              <p role="alert" className="text-sm text-danger-fg md:col-span-2">
                {schemas.create.error.message}
              </p>
            )}
          </form>
        </>
      )}
    </div>
  );
}
