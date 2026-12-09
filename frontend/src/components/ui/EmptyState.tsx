import { useTranslation } from "react-i18next";
import { FadeIn } from "../motion";

interface EmptyStateProps {
  title?: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  const { t } = useTranslation();

  return (
    <FadeIn className="flex flex-col items-center justify-center py-12 text-center">
      <p className="text-lg font-medium text-content">
        {title ?? t("ui.emptyTitle")}
      </p>
      {(description ?? (title === undefined ? t("ui.emptyDescription") : undefined)) && (
        <p className="mt-1 text-sm text-content-muted">
          {description ?? t("ui.emptyDescription")}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </FadeIn>
  );
}
