import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { parseSearchState, toUrlParams, type SearchState } from "../../lib/catalogSearchState";

/** Search/filter state kept in the URL so back navigation restores it. */
export function useUrlSearchState(): [SearchState, (next: SearchState) => void] {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => parseSearchState(params), [params]);
  const setState = useCallback(
    (next: SearchState) => setParams(toUrlParams(next), { replace: true }),
    [setParams],
  );
  return [state, setState];
}
