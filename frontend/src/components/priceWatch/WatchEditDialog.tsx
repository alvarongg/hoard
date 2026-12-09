import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "../ui/Modal";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";
import { Button } from "../ui/shadcn/button";
import { ConfigHistory } from "./ConfigHistory";
import { ReadingTester } from "./ReadingTester";
import { RecaptureControls } from "./RecaptureControls";
import { WatchConditionFields } from "./WatchConditionFields";
import {
  buildPatch,
  CURRENCY_OPTIONS,
  EDITABLE_FIELDS,
  formFromWatch,
  invalidatesReadings,
  NUMBER_FORMATS,
  PATTERN_STATUSES,
  regexError,
  type EditFormState,
  type EditableField,
} from "./watchEditForm";
import type { PriceWatch, WatchEditPatch } from "../../types/priceWatch";

interface WatchEditDialogProps {
  watch: PriceWatch;
  isOpen: boolean;
  saving: boolean;
  onClose: () => void;
  onSave: (patch: WatchEditPatch) => Promise<void>;
}

export function WatchEditDialog({ watch, isOpen, saving, onClose, onSave }: WatchEditDialogProps) {
  const { t } = useTranslation();
  const [form, setForm] = useState<EditFormState>(() => formFromWatch(watch));
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const set = <K extends keyof EditFormState>(key: K, value: EditFormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const setField = (field: EditableField, part: "css" | "xpath", value: string) =>
    setForm((f) => ({ ...f, fields: { ...f.fields, [field]: { ...f.fields[field], [part]: value } } }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const built = buildPatch(watch, form);
    if (!built.ok) return setErrorKey(built.errorKey);
    setErrorKey(null);
    await onSave(built.patch);
    onClose();
  };
  const previewPatch = buildPatch(watch, form);
  const willReread = previewPatch.ok && invalidatesReadings(previewPatch.patch);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t("priceWatch.edit.title")} wide>
      <form onSubmit={(e) => void submit(e)} className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <Input label={t("priceWatch.edit.url")} type="url" value={form.url} onChange={(e) => set("url", e.target.value)} />
          <Input label={t("priceWatch.edit.label")} value={form.label} onChange={(e) => set("label", e.target.value)} />
          <Input label={t("priceWatch.edit.interval")} type="number" min={15} value={form.intervalMinutes} onChange={(e) => set("intervalMinutes", e.target.value)} />
          <Select
            label={t("priceWatch.edit.currency")}
            value={form.currencyOverride}
            onChange={(e) => set("currencyOverride", e.target.value)}
            options={[{ value: "", label: t("priceWatch.edit.currencyAuto") }, ...CURRENCY_OPTIONS.map((c) => ({ value: c, label: c }))]}
          />
          <Select
            label={t("priceWatch.edit.numberFormat")}
            value={form.numberFormat}
            onChange={(e) => set("numberFormat", e.target.value as EditFormState["numberFormat"])}
            options={NUMBER_FORMATS.map((f) => ({ value: f, label: t(`priceWatch.edit.formats.${f}`) }))}
          />
          <p className="text-xs text-content-muted">{t("priceWatch.edit.currencyHelp")}</p>
          <WatchConditionFields
            condition={form.itemCondition}
            completeness={form.itemCompleteness}
            suggestion={watch.conditionSuggestion}
            onChange={(itemCondition, itemCompleteness) =>
              setForm((f) => ({ ...f, itemCondition, itemCompleteness }))
            }
          />
        </div>
        <div className="space-y-3">
          {EDITABLE_FIELDS.map((field) => (
            <fieldset key={field} className="grid gap-2 md:grid-cols-2">
              <legend className="text-sm font-semibold">{t(`priceWatch.edit.fields.${field}`)}</legend>
              <Input label={t("priceWatch.edit.css")} value={form.fields[field].css} onChange={(e) => setField(field, "css", e.target.value)} />
              <Input label={t("priceWatch.edit.xpath")} value={form.fields[field].xpath} onChange={(e) => setField(field, "xpath", e.target.value)} />
            </fieldset>
          ))}
          <fieldset className="grid gap-2 md:grid-cols-3">
            <legend className="text-sm font-semibold">{t("priceWatch.edit.stockPattern")}</legend>
            <Input
              label={t("priceWatch.edit.regex")}
              value={form.regex}
              onChange={(e) => set("regex", e.target.value)}
              error={regexError(form.regex.trim()) ? t("priceWatch.edit.errors.regex") : undefined}
              placeholder="Restan (?P<qty>\d+) pzs"
            />
            <Select
              label={t("priceWatch.edit.regexStatus")}
              value={form.regexStatus}
              onChange={(e) => set("regexStatus", e.target.value as EditFormState["regexStatus"])}
              options={[{ value: "", label: t("priceWatch.edit.regexStatusAuto") }, ...PATTERN_STATUSES.map((s) => ({ value: s, label: t(`priceWatch.stock.status.${s}`) }))]}
            />
            <Input label={t("priceWatch.edit.regexGroup")} value={form.regexGroup} onChange={(e) => set("regexGroup", e.target.value)} placeholder="qty" />
          </fieldset>
          <p className="text-xs text-content-muted">{t("priceWatch.edit.pickHelp")}</p>
          <RecaptureControls watch={watch} url={form.url} withFields />
        </div>
        <div className="space-y-3 lg:col-span-2">
          <ReadingTester form={form} currencyHint={watch.currencyHint} />
          <ConfigHistory watchId={watch.id} />
          {willReread && (
            <p className="text-sm text-content-muted" role="note">
              {t("priceWatch.edit.rereadNote")}
            </p>
          )}
          {errorKey && (
            <p className="text-sm text-danger-fg" role="alert">
              {t(errorKey)}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button requiresWrite type="submit" disabled={saving}>
              {t("common.save")}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
