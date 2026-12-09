import { useTranslation } from "react-i18next";
import type { SourceEntry } from "../../types/catalogSearch";

/** Links to external pages always open in a new tab, without leaking the opener. */
export function ExternalAnchor({
  href,
  children,
  className = "text-accent-fg hover:underline",
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
    </a>
  );
}

interface SourcesListProps {
  title: string;
  sources: SourceEntry[];
  /** Extra line under the list (e.g. attribution). */
  note?: string;
  testId?: string;
  /** Fold the block behind its title (closed by default) so it does not push content down. */
  collapsible?: boolean;
}

/** "Fuentes": where the data / images / metadata came from, with links. */
export function SourcesList({ title, sources, note, testId, collapsible = false }: SourcesListProps) {
  const { t } = useTranslation();
  if (sources.length === 0) return null;
  const body = (
    <>
      <ul className="mt-2 flex flex-col gap-1 text-sm">
        {sources.map((s, i) => (
          <li key={`${s.name}-${i}`} className="flex flex-wrap items-baseline gap-2">
            {s.url ? <ExternalAnchor href={s.url}>{s.name}</ExternalAnchor> : <span>{s.name}</span>}
            <span className="rounded bg-surface-muted px-1.5 py-0.5 text-xs text-content-muted">
              {t(`sources.kinds.${s.kind}`, { defaultValue: s.kind })}
            </span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-2 text-xs text-content-muted">{note}</p>}
    </>
  );
  if (collapsible) {
    return (
      <details aria-label={title} data-testid={testId} className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
          {title} <span className="text-sm font-normal text-content-muted">({sources.length})</span>
        </summary>
        {body}
      </details>
    );
  }
  return (
    <section aria-label={title} data-testid={testId} className="rounded-lg border border-border p-3">
      <h2 className="text-base font-semibold">{title}</h2>
      {body}
    </section>
  );
}
