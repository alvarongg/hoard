import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAnnouncement } from "../../hooks/useAnnouncement";
import { OPERATION_QUEUED_EVENT } from "../../offline/offlineMutation";

/** Confirms to screen-reader users that an offline change was queued. */
export function OperationQueuedAnnouncer() {
  const { t } = useTranslation();
  const announce = useAnnouncement();

  useEffect(() => {
    const handler = () => announce(t("offline.queued"));
    window.addEventListener(OPERATION_QUEUED_EVENT, handler);
    return () => window.removeEventListener(OPERATION_QUEUED_EVENT, handler);
  }, [announce, t]);

  return null;
}
