import { useTranslation } from "react-i18next";

interface ErrorMessageProps {
  message?: string;
  onRetry?: () => void;
}

export function ErrorMessage({ message, onRetry }: ErrorMessageProps) {
  const { t } = useTranslation();

  return (
    <div role="alert" className="rounded-md border border-danger-soft-border bg-danger-soft p-4">
      <p className="text-sm text-danger-fg">
        {message ?? t("errors.generic")}
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-2 text-sm font-medium text-danger-fg underline hover:text-danger-soft-fg focus:outline-none focus:ring-2 focus:ring-danger focus:ring-offset-2"
          aria-label={t("common.retry")}
        >
          {t("common.retry")}
        </button>
      )}
    </div>
  );
}
