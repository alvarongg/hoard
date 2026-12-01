import { useReducedMotion } from "framer-motion";
import { useMotionPreference } from "../components/motion/MotionProvider";

/** True when animation is allowed: neither the OS nor the "Reduce animations" toggle asks for less. */
export function useMotionAllowed(): boolean {
  const osReduce = useReducedMotion();
  const { reduceMotion } = useMotionPreference();
  return !(osReduce || reduceMotion);
}
