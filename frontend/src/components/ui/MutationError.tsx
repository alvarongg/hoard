import { useTranslation } from "react-i18next";
import { describeApiError } from "../../lib/apiErrors";

interface MutationErrorProps {
  /** ``error`` of a React Query mutation; nothing is rendered while it is empty. */
  error: Error | null | undefined;
}

/** Inline alert so a failed save/delete/move is never silent. */
export function MutationError({ error }: MutationErrorProps) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-danger-fg">
      {t("errors.actionFailed", { message: describeApiError(error, t, t("errors.saveFailed")) })}
    </p>
  );
}
