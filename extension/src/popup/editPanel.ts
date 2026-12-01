// Panel "Editar" de un watch en el popup: URL, nombre, intervalo, moneda, separadores, regex de stock,
// elegir elemento en la página y probar la lectura. Solo arma DOM; la lógica vive en shared/watchEdit.
import { buildPatch, CURRENCY_CHOICES, NUMBER_FORMAT_CHOICES, type EditForm } from "@/shared/watchEdit";
import type { TestReadResult } from "@/background/testRead";
import type { FieldName, NumberFormat, Watch } from "@/types";

export interface EditDeps {
  send<T>(msg: object): Promise<T>;
  say(text: string, isError?: boolean): void;
  refresh(): Promise<void>;
}

const INTERVALS: [number, string][] = [[15, "Cada 15 min"], [60, "Cada hora"], [180, "Cada 3 h"], [360, "Cada 6 h"], [720, "Cada 12 h"], [1440, "Cada día"]];
const FIELDS: [FieldName, string][] = [["name", "nombre"], ["price", "precio"], ["stock", "stock"]];

function labelled<T extends HTMLElement>(text: string, control: T): HTMLLabelElement {
  const l = document.createElement("label");
  l.className = "edit-field";
  l.append(document.createTextNode(text), control);
  return l;
}

function input(value: string, type = "text"): HTMLInputElement {
  const i = document.createElement("input");
  i.type = type;
  i.value = value;
  return i;
}

function select<T extends string | number>(options: [T, string][], value: T): HTMLSelectElement {
  const s = document.createElement("select");
  for (const [v, label] of options) s.append(new Option(label, String(v)));
  s.value = String(value);
  return s;
}

function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = text;
  if (primary) b.className = "primary";
  b.addEventListener("click", onClick);
  return b;
}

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

export function buildEditPanel(watch: Watch, deps: EditDeps): HTMLElement {
  const box = document.createElement("div");
  box.className = "edit-panel";
  const url = input(watch.url, "url");
  const label = input(watch.label ?? "");
  const interval = select(INTERVALS, watch.interval_minutes);
  if (!INTERVALS.some(([v]) => v === watch.interval_minutes)) interval.append(new Option(`${watch.interval_minutes} min`, String(watch.interval_minutes)));
  interval.value = String(watch.interval_minutes);
  const currency = select(CURRENCY_CHOICES.map((c) => [c, c || "Moneda: detectar solo"] as [string, string]), watch.currency_override ?? "");
  const format = select(NUMBER_FORMAT_CHOICES, watch.number_format ?? "auto");
  const stockRegex = input(watch.selectors.stock_pattern?.regex ?? "");
  stockRegex.placeholder = "Ej: Restan (?<qty>\\d+) pzs";
  const selectorsJson = document.createElement("textarea");
  selectorsJson.rows = 4;
  selectorsJson.value = JSON.stringify(watch.selectors, null, 1);
  const result = document.createElement("div");
  result.className = "muted";
  result.setAttribute("role", "status");
  result.setAttribute("aria-live", "polite");

  const read = (): EditForm => ({
    url: url.value,
    label: label.value,
    interval: Number(interval.value),
    currency: currency.value,
    numberFormat: format.value as NumberFormat,
    stockRegex: stockRegex.value,
    selectorsJson: selectorsJson.value === JSON.stringify(watch.selectors, null, 1) ? "" : selectorsJson.value,
  });
  const save = async (): Promise<void> => {
    const built = buildPatch(watch, read());
    if (!built.ok) return deps.say(built.error, true);
    const r = await deps.send<{ ok: boolean; error?: string }>({ type: "updateWatch", id: watch.id, patch: built.patch });
    deps.say(r.ok ? "Guardado. Se vuelve a leer ahora." : (r.error ?? "No se pudo guardar."), !r.ok);
    if (r.ok) await deps.refresh();
  };
  const test = async (): Promise<void> => {
    result.textContent = "Probando en la pestaña abierta…";
    const r = await deps.send<TestReadResult | { ok: false; error: string }>({ type: "testWatch", id: watch.id });
    result.replaceChildren(...describeTest(r).map((line) => Object.assign(document.createElement("div"), { textContent: line })));
    if (!r.ok && "error" in r && r.error) result.append(Object.assign(document.createElement("div"), { className: "err", textContent: r.error }));
  };
  const pick = async (field: FieldName): Promise<void> => {
    const r = await deps.send<{ ok: boolean; error?: string }>({ type: "beginEditPick", id: watch.id, field });
    if (!r.ok) return deps.say(r.error ?? "No se pudo iniciar la selección.", true);
    window.close();
  };

  const pickRow = document.createElement("div");
  pickRow.className = "row";
  for (const [field, name] of FIELDS) pickRow.append(button(`Elegir ${name}`, () => void pick(field)));
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Selectores (CSS / XPath / texto de muestra)";
  details.append(summary, selectorsJson);
  const actions = document.createElement("div");
  actions.className = "row";
  actions.append(button("Guardar", () => void save(), true), button("Probar en la página", () => void test()));
  box.append(
    labelled("URL", url), labelled("Nombre", label), labelled("Frecuencia", interval),
    labelled("Moneda de los precios", currency), labelled("Separadores", format),
    labelled("Regex de stock (opcional)", stockRegex), pickRow, details, actions, result,
  );
  return box;
}
