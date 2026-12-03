import { useTranslation } from "react-i18next";
import type { WishlistViewMode } from "../../hooks/useWishlistViewMode";

interface WishlistViewToggleProps {
  mode: WishlistViewMode;
  onChange: (mode: WishlistViewMode) => void;
}

const MODES: WishlistViewMode[] = ["cards", "list"];

/** "Cards | List" switch (a group of toggle buttons, keyboard and screen-reader friendly). */
export function WishlistViewToggle({ mode, onChange }: WishlistViewToggleProps) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t("wishlist.view.label")} className="inline-flex rounded-md border border-border">
      {MODES.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={`min-h-11 px-4 py-1.5 text-base font-medium sm:min-h-0 sm:px-3 sm:text-sm transition-colors first:rounded-l-md last:rounded-r-md focus:outline-none focus:ring-2 focus:ring-accent ${
            mode === value ? "bg-accent text-white" : "bg-surface text-content hover:bg-surface-muted"
          }`}
        >
          {t(`wishlist.view.${value}`)}
        </button>
      ))}
    </div>
  );
}
