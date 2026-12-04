// "Probar en la página": corre el extractor sobre una pestaña ya abierta y muestra qué valor lee
// y cómo lo interpretaría la app (precio, moneda, stock). No guarda nada.
import { buildStockText } from "@/shared/stockText";
import type { ApiResult, PageReading, PreviewResponse, Watch } from "@/types";

export interface TestReadDeps {
  /** Lee la pestaña abierta que corresponde al watch (o la abre). */
  readTab(watch: Watch): Promise<PageReading>;
  preview(body: object): Promise<ApiResult<PreviewResponse>>;
}

export interface TestReadResult {
  ok: boolean;
  error?: string;
  nameText: string;
  priceText: string;
  stockText: string;
  structuredPrice: string;
  preview?: PreviewResponse;
}

/** Textos tal como los enviaría una revisión real. */
export async function testRead(deps: TestReadDeps, watch: Watch): Promise<TestReadResult> {
  let reading: PageReading;
  try {
    reading = await deps.readTab(watch);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), nameText: "", priceText: "", stockText: "", structuredPrice: "" };
  }
  const st = reading.structured && !reading.structured.ambiguous ? reading.structured : null;
  const structuredPrice = st?.price ? `${st.currency ? `${st.currency} ` : ""}${st.price}` : "";
  const priceText = reading.priceText || structuredPrice;
  const stockText = buildStockText(reading.stockParts ?? { sel: reading.stockText }, { useLd: Boolean(st) });
  const base = { nameText: reading.nameText, priceText, stockText, structuredPrice };
  const sent = await deps.preview({
    price_text: (structuredPrice || priceText).slice(0, 200) || null,
    stock_text: stockText || null,
    currency_hint: watch.currency_hint,
    currency_override: watch.currency_override || null,
    number_format: watch.number_format ?? "auto",
    stock_pattern: watch.selectors.stock_pattern ?? null,
  });
  if (!sent.ok) return { ok: false, error: `no se pudo interpretar en el backend (${sent.error})`, ...base };
  return { ok: reading.priceFound || Boolean(stockText), ...(reading.priceFound ? {} : { error: "selector de precio no encontrado" }), ...base, preview: sent.data };
}
