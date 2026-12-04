import type { ReactNode } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";

interface ReadOnlyFieldsetProps {
  children: ReactNode;
}

/**
 * Disables every control inside it for read-only (viewer) accounts, however deeply nested.
 * It adds no layout box (display: contents), so it can wrap any panel safely.
 */
export function ReadOnlyFieldset({ children }: ReadOnlyFieldsetProps) {
  const canWrite = useCanWrite();
  return (
    <fieldset disabled={!canWrite} className="contents border-0 p-0 m-0 min-w-0">
      {children}
    </fieldset>
  );
}
