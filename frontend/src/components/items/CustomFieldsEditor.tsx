import { useTranslation } from "react-i18next";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { customKey, valueOf, type CustomValues } from "../../lib/customFields";
import type { FieldSchema } from "../../types/fieldSchema";

interface CustomFieldsEditorProps {
  fields: FieldSchema[];
  values: CustomValues;
  onChange: (values: CustomValues) => void;
}

/** Inputs for the custom fields defined for the item's sub-category. */
export function CustomFieldsEditor({ fields, values, onChange }: CustomFieldsEditorProps) {
  const { t } = useTranslation();
  if (fields.length === 0) return null;

  const set = (field: FieldSchema, value: unknown) =>
    onChange({ ...values, [customKey(field.fieldName)]: value });

  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {fields.map((field) => {
        const label = field.isRequired ? `${field.fieldLabel} *` : field.fieldLabel;
        const current = valueOf(values, field);
        const hint = field.helpText ?? undefined;
        if (field.fieldType === "boolean") {
          return (
            <label key={field.id} className="flex items-center gap-2 self-end text-sm" title={hint}>
              <input
                type="checkbox"
                checked={current === true}
                onChange={(e) => set(field, e.target.checked)}
              />
              {label}
            </label>
          );
        }
        if (field.fieldType === "select") {
          return (
            <Select
              key={field.id}
              label={label}
              value={typeof current === "string" ? current : ""}
              placeholder={t("customFields.choose")}
              onChange={(e) => set(field, e.target.value)}
              options={(field.fieldOptions?.values ?? []).map((v) => ({ value: v, label: v }))}
            />
          );
        }
        const inputType =
          field.fieldType === "number" ? "number" : field.fieldType === "date" ? "date" : "text";
        return (
          <Input
            key={field.id}
            label={label}
            title={hint}
            type={inputType}
            value={current === undefined || current === null ? "" : String(current)}
            required={field.isRequired}
            onChange={(e) =>
              set(
                field,
                field.fieldType === "number" && e.target.value !== ""
                  ? Number(e.target.value)
                  : e.target.value,
              )
            }
          />
        );
      })}
    </div>
  );
}
