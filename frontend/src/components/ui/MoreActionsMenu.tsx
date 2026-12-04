import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsPhone } from "../../hooks/useMediaQuery";

interface MoreActionsMenuProps {
  children: ReactNode;
  className?: string;
}

/**
 * Secondary actions: inline from the sm breakpoint up, behind a "⋯ More actions"
 * disclosure on phones so the primary content stays on the first screen.
 */
export function MoreActionsMenu({ children, className = "" }: MoreActionsMenuProps) {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  if (!isPhone) return <>{children}</>;
  return (
    <details className={`relative ${className}`}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-md border border-border px-3 text-sm font-medium text-content hover:bg-surface-muted">
        <span aria-hidden="true">⋯</span>
        {t("ui.moreActions")}
      </summary>
      <div className="mt-2 flex flex-col items-start gap-2 rounded-md border border-border bg-surface p-3">
        {children}
      </div>
    </details>
  );
}
