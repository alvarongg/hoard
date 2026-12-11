import { useCallback } from "react";
import { lookupApi } from "../services/lookupApi";
import type { LookupValueField } from "../types/lookup";

/** Stable `fetchOptions` for ComboBox: the values already stored for `field`. */
export function useExistingValues(field: LookupValueField): () => Promise<string[]> {
  return useCallback(
    async () => (await lookupApi.values(field)).map((entry) => entry.value),
    [field],
  );
}
