import { useMutation } from "@tanstack/react-query";

import { lookupApi } from "../services/lookupApi";
import type { LookupMatch, LookupResponse } from "../types/lookup";

/** Resolves a scanned code against the local catalog. */
export function useLookupCode() {
  return useMutation<LookupResponse, Error, string>({
    mutationFn: (code) => lookupApi.byCode(code),
  });
}

/** Resolves OCR text against the local catalog. */
export function useLookupTitle() {
  return useMutation<LookupMatch[], Error, string>({
    mutationFn: (text) => lookupApi.byTitle(text),
  });
}
