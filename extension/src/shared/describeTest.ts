// Texto legible de una prueba de lectura (compartido por el popup y el panel de recaptura).
import type { TestReadResult } from "@/background/testRead";

/** Texto legible de una prueba de lectura (qué leyó y cómo lo interpreta la app). */
export function describeTest(r: TestReadResult | { ok: false; error: string }): string[] {
  const t = r as TestReadResult;
  const lines: string[] = [];
  if (t.nameText) lines.push(`Nombre: ${t.nameText}`);
  lines.push(`Precio leído: ${t.priceText || "(nada)"}`);
  if (t.preview) {
    const p = t.preview;
    const money = p.price === null ? "no se pudo interpretar" : `${p.price} ${p.currency ?? "?"} (moneda: ${p.currency_source ?? "sin detectar"})`;
    lines.push(`La app lo interpreta como: ${money}`);
    const st = p.stock;
    lines.push(`Stock: ${st.status}${st.quantity !== null ? ` (${st.quantity})` : ""}${st.reason ? ` · ${st.source}: "${st.reason}"` : ""}`);
  } else if (t.stockText) lines.push(`Stock leído: ${t.stockText}`);
  if (t.error) lines.push(`Aviso: ${t.error}`);
  return lines;
}
