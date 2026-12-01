import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { MotionConfig } from "framer-motion";
import { REDUCE_MOTION_STORAGE_KEY } from "../../lib/motion";

interface MotionPreference {
  /** User forced "Reduce animations" in Settings (on top of the OS preference). */
  reduceMotion: boolean;
  setReduceMotion: (value: boolean) => void;
}

const MotionPreferenceContext = createContext<MotionPreference>({
  reduceMotion: false,
  setReduceMotion: () => undefined,
});

function readStored(): boolean {
  try {
    return localStorage.getItem(REDUCE_MOTION_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** MotionConfig honouring the OS setting ("user") unless the app toggle forces it ("always"). */
export function MotionProvider({ children }: { children: ReactNode }) {
  const [reduceMotion, setState] = useState<boolean>(readStored);

  const setReduceMotion = useCallback((value: boolean) => {
    setState(value);
    try {
      localStorage.setItem(REDUCE_MOTION_STORAGE_KEY, value ? "1" : "0");
    } catch {
      // storage unavailable: keep in-memory state only
    }
  }, []);

  useEffect(() => {
    document.documentElement.toggleAttribute(
      "data-reduce-motion",
      reduceMotion,
    );
  }, [reduceMotion]);

  const value = useMemo(
    () => ({ reduceMotion, setReduceMotion }),
    [reduceMotion, setReduceMotion],
  );

  return (
    <MotionPreferenceContext.Provider value={value}>
      <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
        {children}
      </MotionConfig>
    </MotionPreferenceContext.Provider>
  );
}

export function useMotionPreference(): MotionPreference {
  return useContext(MotionPreferenceContext);
}
