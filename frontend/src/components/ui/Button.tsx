import { useTranslation } from "react-i18next";
import { motion, type HTMLMotionProps } from "framer-motion";
import { SPRING, TAP_SCALE } from "../../lib/motion";
import { useCanWrite } from "../../hooks/useCanWrite";

type ButtonVariant = "primary" | "secondary" | "danger";

interface ButtonProps extends Omit<HTMLMotionProps<"button">, "children"> {
  variant?: ButtonVariant;
  isLoading?: boolean;
  /** Writes data: disabled (with an explanatory tooltip) for read-only accounts. */
  requiresWrite?: boolean;
  children: React.ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "bg-accent text-white hover:bg-accent-hover focus:ring-accent",
  secondary: "bg-surface-strong text-content hover:bg-surface-strong focus:ring-accent",
  danger: "bg-danger text-white hover:bg-danger-hover focus:ring-danger",
};

export function Button({
  variant = "primary",
  isLoading = false,
  requiresWrite = false,
  disabled,
  children,
  className = "",
  ...props
}: ButtonProps) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const readOnlyBlocked = requiresWrite && !canWrite;
  const isDisabled = disabled || isLoading || readOnlyBlocked;

  return (
    <motion.button
      whileTap={isDisabled ? undefined : { scale: TAP_SCALE }}
      transition={SPRING}
      className={`inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${className}`}
      disabled={isDisabled}
      aria-busy={isLoading}
      aria-disabled={isDisabled || undefined}
      {...props}
      title={readOnlyBlocked ? t("readOnly.actionDisabled") : props.title}
    >
      {isLoading ? (
        <>
          <span className="mr-2 animate-spin" aria-hidden="true">⟳</span>
          {t("common.loading")}
        </>
      ) : (
        children
      )}
    </motion.button>
  );
}
