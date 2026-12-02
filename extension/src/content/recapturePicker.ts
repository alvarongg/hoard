// Modo "elegir elemento" del panel de recaptura: resalta bajo el cursor, un clic marca, Esc cancela.
// Solo lectura: durante la selección se bloquean los eventos de la página y nunca se hace clic en ella.
const BLOCKED_EVENTS = ["mousedown", "mouseup", "pointerdown", "pointerup", "auxclick", "dblclick", "contextmenu", "submit"];

export interface PickerOptions {
  /** ¿El evento viene del propio panel? (no se bloquea). */
  isOwn(e: Event): boolean;
  /** ¿Hay un candidato pendiente? (se deja de resaltar y de marcar). */
  hasCandidate(): boolean;
  onHover(el: Element | null): void;
  onPick(el: Element): void;
  onCancel(): void;
}

/** Instala los listeners en `win` (fase de captura). Devuelve la función que los quita. */
export function startPicker(win: Window, opts: PickerOptions): () => void {
  const swallow = (e: Event): void => {
    if (opts.isOwn(e)) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  };
  const onMove = (e: Event): void => {
    if (opts.isOwn(e) || opts.hasCandidate()) return;
    const el = e.target as Element | null;
    opts.onHover(el && el.nodeType === 1 ? el : null);
  };
  const onClick = (e: Event): void => {
    if (opts.isOwn(e)) return;
    swallow(e);
    const el = e.target as Element | null;
    if (el && !opts.hasCandidate() && el.nodeType === 1) opts.onPick(el);
  };
  const onKey = (e: Event): void => {
    if ((e as KeyboardEvent).key !== "Escape") return;
    e.preventDefault();
    opts.onCancel();
  };
  const handlers: [string, EventListener][] = [
    ["mousemove", onMove],
    ["click", onClick],
    ["keydown", onKey],
    ...BLOCKED_EVENTS.map((t): [string, EventListener] => [t, swallow]),
  ];
  handlers.forEach(([t, fn]) => win.addEventListener(t, fn, true));
  return () => handlers.forEach(([t, fn]) => win.removeEventListener(t, fn, true));
}

/** Sube un nivel (padre) sin salir del <body>. */
export function parentOf(el: Element, doc: Document): Element | null {
  const p = el.parentElement;
  return p && p !== doc.body && p !== doc.documentElement ? p : null;
}

/** Baja un nivel: el primer hijo con texto (o el primer hijo). */
export function childOf(el: Element): Element | null {
  const kids = Array.from(el.children).filter((c) => !["SCRIPT", "STYLE", "NOSCRIPT"].includes(c.tagName));
  return kids.find((c) => (c.textContent ?? "").trim()) ?? kids[0] ?? null;
}
