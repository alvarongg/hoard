/** Routes whose sub-path only switches a tab/selection inside the same page (no re-animation). */
const SAME_PAGE_PREFIXES = ["/settings/", "/locations/", "/audits/"] as const;
const SAME_PAGE_EXCEPTIONS = [
  "/settings/catalog-import",
  "/settings/backups",
] as const;

/** Stable key for page transitions: param-only changes inside one page keep the same key. */
export function normalizeRouteKey(pathname: string): string {
  if ((SAME_PAGE_EXCEPTIONS as readonly string[]).includes(pathname))
    return pathname;
  const prefix = SAME_PAGE_PREFIXES.find((p) => pathname.startsWith(p));
  return prefix ? prefix.slice(0, -1) : pathname;
}
