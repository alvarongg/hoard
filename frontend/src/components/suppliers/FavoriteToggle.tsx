import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";

interface FavoriteToggleProps {
  isFavorite: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}

/**
 * FavoriteToggle - Accessible toggle button for marking suppliers as favorites.
 *
 * Accessibility features:
 * - Uses `aria-pressed` to convey toggle state
 * - Label changes based on state (favorite/unfavorite)
 * - Operable with keyboard (Enter, Space)
 */
export function FavoriteToggle({
  isFavorite,
  onToggle,
  ariaLabel,
}: FavoriteToggleProps) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();

  const label = isFavorite
    ? t("suppliers.unfavorite")
    : t("suppliers.favorite");

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!canWrite}
      aria-pressed={isFavorite}
      aria-label={ariaLabel ?? label}
      className="rounded-md p-2 text-content-muted hover:text-warning-fg focus:outline-none focus:ring-2 focus:ring-warning focus:ring-offset-2 aria-pressed:text-warning-fg disabled:cursor-not-allowed disabled:opacity-50"
      title={canWrite ? label : t("readOnly.actionDisabled")}
    >
      {isFavorite ? (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          fill="currentColor"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z"
            clipRule="evenodd"
          />
        </svg>
      ) : (
        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={1.5}
          stroke="currentColor"
          className="h-5 w-5"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M11.48 3.499a.562.562 0 0 1 1.04 0l2.125 5.111a.563.563 0 0 0 .475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 0 0-.182.557l1.285 5.385a.562.562 0 0 1-.84.61l-4.725-2.885a.562.562 0 0 0-.586 0L6.982 20.54a.562.562 0 0 1-.84-.61l1.285-5.386a.562.562 0 0 0-.182-.557l-4.204-3.602a.562.562 0 0 1 .321-.988l5.518-.442a.563.563 0 0 0 .475-.345L11.48 3.5Z"
          />
        </svg>
      )}
      <span className="sr-only">{label}</span>
    </button>
  );
}
