// Arma el `stock_text` etiquetado que interpreta el backend (api/services/stock_parse.py).
// La extensión NO interpreta el stock: solo reúne las señales de la página y dice de dónde salió cada una.
import type { StockParts } from "@/types";

export const STOCK_TEXT_MAX = 300;
const PART_MAX = { sel: 100, ld: 40, inv: 12, meta: 40, attr: 12, text: 70, dom: 16 } as const;

const clip = (s: string, n: number): string => s.replace(/\s+/g, " ").trim().slice(0, n);

/**
 * `sel=` elemento marcado · `ld=` JSON-LD · `inv=` inventoryLevel · `meta=` og/product availability ·
 * `attr=` data-stock · `text=` frase de la página · `dom=` estado del botón de compra (solo si no hay otra señal).
 */
export function buildStockText(parts: StockParts | undefined | null, opts: { useLd?: boolean } = {}): string {
  if (!parts) return "";
  const useLd = opts.useLd ?? true;
  const out: string[] = [];
  const add = (tag: keyof typeof PART_MAX, value: string | undefined): void => {
    const v = clip(value ?? "", PART_MAX[tag]);
    if (v) out.push(`${tag}=${v}`);
  };
  add("sel", parts.sel);
  if (useLd) add("ld", parts.ld);
  add("inv", parts.inv);
  add("meta", parts.meta);
  add("attr", parts.attr);
  for (const t of (parts.text ?? []).slice(0, 2)) add("text", t);
  if (!out.length) add("dom", parts.dom);
  return out.join(" | ").slice(0, STOCK_TEXT_MAX);
}
