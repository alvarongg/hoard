interface HighlightedProps {
  text: string;
  /** [start, end) ranges to emphasise (offsets of ``text``). */
  ranges?: number[][];
}

/** Text with the matching ranges wrapped in <mark>. */
export function Highlighted({ text, ranges }: HighlightedProps) {
  if (!ranges || ranges.length === 0) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  for (const [start = 0, end = 0] of ranges) {
    if (start < cursor || end > text.length) continue;
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(
      <mark key={start} className="rounded bg-accent/20 px-0.5 text-inherit">
        {text.slice(start, end)}
      </mark>,
    );
    cursor = end;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}
