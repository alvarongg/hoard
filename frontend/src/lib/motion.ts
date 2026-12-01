import type { Transition, Variants } from "framer-motion";

/** Duration tokens (seconds). Keep interactions under ~300 ms. */
export const DURATION = { instant: 0.1, fast: 0.15, base: 0.25, slow: 0.4 } as const;

export const EASE_OUT = [0.22, 1, 0.36, 1] as const;

export const SPRING: Transition = { type: "spring", stiffness: 380, damping: 30, mass: 0.8 };
export const SPRING_SOFT: Transition = { type: "spring", stiffness: 220, damping: 26 };

export const TWEEN: Transition = { duration: DURATION.base, ease: EASE_OUT };

export const STAGGER_DELAY = 0.04;
export const HOVER_LIFT_PX = -2;
export const TAP_SCALE = 0.97;

/** Only transform + opacity are animated (compositor-friendly). */
export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: TWEEN },
  exit: { opacity: 0, y: -4, transition: { duration: DURATION.fast } },
};

export const fade: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: TWEEN },
  exit: { opacity: 0, transition: { duration: DURATION.fast } },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: SPRING },
  exit: { opacity: 0, scale: 0.97, transition: { duration: DURATION.fast } },
};

export const slideInRight: Variants = {
  hidden: { opacity: 0, x: 24 },
  visible: { opacity: 1, x: 0, transition: SPRING },
  exit: { opacity: 0, x: 24, transition: { duration: DURATION.fast } },
};

export const staggerContainer: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: STAGGER_DELAY } },
};

export const REDUCE_MOTION_STORAGE_KEY = "hoard.reduceMotion";
