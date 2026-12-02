import type { MouseEvent } from "react";

const INTERACTIVE = "a, button, input, select, textarea, label, summary, [role='button'], [role='link']";

/**
 * Click handler that makes a whole card/row navigate, without hijacking clicks on the
 * controls inside it (links, buttons, inputs) or the end of a text selection.
 */
export function navigateOnRowClick(go: () => void) {
  return (event: MouseEvent<HTMLElement>): void => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest(INTERACTIVE)) return;
    if (window.getSelection()?.toString()) return;
    go();
  };
}
