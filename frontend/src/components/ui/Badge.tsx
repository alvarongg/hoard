import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { SPRING } from "../../lib/motion";

type BadgeTone = "neutral" | "success" | "warning" | "danger";

interface BadgeProps {
  label: string;
  tone: BadgeTone;
  icon?: ReactNode;
  className?: string;
  /** Pop-in entrance (opt-in: keep off in long lists). */
  pop?: boolean;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-surface-muted text-content border-border",
  success: "bg-success-soft text-success-soft-fg border-success-soft-border",
  warning: "bg-warning-soft text-warning-soft-fg border-warning-soft-border",
  danger: "bg-danger-soft text-danger-soft-fg border-danger-soft-border",
};

/**
 * Badge component for displaying status or category labels.
 *
 * Design principle (WCAG 2.1 AA compliance):
 * - Meaning is transmitted with text (label) and icon in addition to color
 * - Never relies solely on color to convey information
 *
 * @param label - The text content of the badge (required for meaning)
 * @param tone - Visual styling variant (neutral, success, warning, danger)
 * @param icon - Optional icon that reinforces the meaning
 * @param className - Optional additional CSS classes
 */
export function Badge({
  label,
  tone,
  icon,
  className = "",
  pop = false,
}: BadgeProps) {
  const Tag = pop ? motion.span : "span";
  const popProps = pop
    ? {
        initial: { opacity: 0, scale: 0.85 },
        animate: { opacity: 1, scale: 1 },
        transition: SPRING,
      }
    : {};

  return (
    <Tag
      {...popProps}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
      role="status"
    >
      {icon && <span aria-hidden="true">{icon}</span>}
      <span>{label}</span>
    </Tag>
  );
}
