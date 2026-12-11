import { useState } from "react";
import { useTranslation } from "react-i18next";

import { usePendingCompletion } from "../../hooks/usePendingCompletion";
import { usePending } from "../../hooks/useCollectorWorkflow";
import { currentValueOf, fieldSpec, supplierTypeLabelKey } from "../../lib/pendingFields";
import type { Pending } from "../../types/collectorWorkflow";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Modal } from "../ui/Modal";
import { MutationError } from "../ui/MutationError";
import { Select } from "../ui/Select";

interface PendingCompleteDialogProps {
  pending: Pending | null;
  onClose: () => void;
}

/** Quick form with ONLY the fields that are missing for one pending. */
export function PendingCompleteDialog({ pending, onClose }: PendingCompleteDialogProps) {
  const { t } = useTranslation();
  return (
    <Modal
      isOpen={pending !== null}
      onClose={onClose}
      title={t("pending.completeTitle", { name: pending?.entity?.title ?? "" })}
    >
      {pending && <CompleteForm key={pending.id} pending={pending} onClose={onClose} />}
    </Modal>
  );
}

function CompleteForm({ pending, onClose }: { pending: Pending; onClose: () => void }) {
  const { t } = useTranslation();
  const complete = usePendingCompletion();
  const { resolve } = usePending();
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(pending.missingFields.map((f) => [f, currentValueOf(pending, f)])),
  );
  const anyFilled = Object.values(values).some((v) => v.trim() !== "");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    complete.mutate({ pending, values }, { onSuccess: onClose });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <p className="text-sm text-content-muted">{t("pending.completeHelp")}</p>
      {pending.missingFields.map((field) => {
        const spec = fieldSpec(pending.entityType, field);
        const label = spec.labelKey ? t(spec.labelKey) : field;
        const common = {
          label,
          value: values[field] ?? "",
          onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLSelectElement>) =>
            setValues((v) => ({ ...v, [field]: e.target.value })),
        };
        return spec.input === "select" ? (
          <Select
            key={field}
            {...common}
            placeholder={t("pending.choose")}
            options={(spec.options ?? []).map((o) => ({
              value: o,
              label: t(supplierTypeLabelKey(o)),
            }))}
          />
        ) : (
          <Input key={field} {...common} type={spec.input} />
        );
      })}
      <MutationError error={complete.error ?? resolve.error} />
      {confirmSkip && (
        <div role="alert" className="rounded border border-border bg-surface-muted p-3 text-sm">
          <p>{t("pending.skipExplain")}</p>
          <Button
            type="button"
            variant="danger"
            requiresWrite
            isLoading={resolve.isPending}
            onClick={() =>
              resolve.mutate(
                { id: pending.id, completedFields: pending.missingFields },
                { onSuccess: onClose },
              )
            }
          >
            {t("pending.skipConfirm")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button requiresWrite type="submit" disabled={!anyFilled} isLoading={complete.isPending}>
          {t("common.save")}
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button
          requiresWrite
          type="button"
          variant="secondary"
          onClick={() => setConfirmSkip(true)}
        >
          {t("pending.skip")}
        </Button>
      </div>
    </form>
  );
}
