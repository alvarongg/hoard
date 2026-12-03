import { useAuth } from "./useAuth";

/** False for read-only (viewer) accounts. Without a user (isolated renders) writing is allowed. */
export function useCanWrite(): boolean {
  const { user } = useAuth();
  return user?.role !== "viewer";
}
