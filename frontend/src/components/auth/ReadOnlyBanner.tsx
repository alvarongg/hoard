import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";

/** Persistent notice shown to read-only (viewer) accounts. */
export function ReadOnlyBanner() {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  if (canWrite) return null;
  return (
    <div role="status" className="bg-surface-muted px-4 py-2 text-center text-sm text-content">
      {t("readOnly.banner")}
    </div>
  );
}
