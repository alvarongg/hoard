import { useId } from "react";
import { motion } from "framer-motion";
import { HOVER_LIFT_PX, SPRING } from "../../lib/motion";

interface CardProps {
  children: React.ReactNode;
  title?: string;
  className?: string;
}

export function Card({ children, title, className = "" }: CardProps) {
  const generatedId = useId();
  const titleId = title ? `card-${generatedId}` : undefined;

  return (
    <motion.article
      whileHover={{ y: HOVER_LIFT_PX }}
      transition={SPRING}
      aria-labelledby={titleId}
      className={`rounded-lg border border-border bg-surface p-4 shadow-sm ${className}`}
    >
      {title && (
        <h2 id={titleId} className="mb-2 text-lg font-semibold text-content">
          {title}
        </h2>
      )}
      {children}
    </motion.article>
  );
}
