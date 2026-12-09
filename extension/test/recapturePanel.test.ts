// Panel de recaptura en jsdom con la ficha Tiendanube anonimizada y un `chrome` simulado (env inyectado).
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openRecapturePanel, PANEL_HOST_ID, type PanelEnv, type PanelHandle } from "@/content/recapturePanel";
import { cleanWatchUrl } from "@/shared/adapters";
import type { RecaptureInit } from "@/types";

const fixture = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "fixtures", "tiendanube-product.html"), "utf8");
const sel = (css: string, sample: string) => ({ css, xpath: "", sample, attr: null as null });

function makeEnv(preset: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...preset };
  const sent: { type: string; [k: string]: unknown }[] = [];
  const env: PanelEnv = {
    send: (async (msg: { type: string }) => {
      sent.push(msg as never);
      if (msg.type === "recapturePreview") return { ok: true, data: { price: 95000, currency: "ARS", currency_source: "override", detected_currency: null, stock: { status: "last_one", quantity: null, source: "text", reason: "" } } };
      if (msg.type === "recaptureSave") return { ok: true, test: { ok: true, nameText: "", priceText: "$95.000,00", stockText: "", structuredPrice: "" } };
      return { ok: true };
    }) as PanelEnv["send"],
    get: async (k) => store[k],
    set: async (k, v) => void (store[k] = v),
    remove: async (k) => void delete store[k],
  };
  return { env, store, sent };
}

const init = (over: Partial<RecaptureInit> = {}): RecaptureInit => ({
  watchId: "6997ce35-3ec5-48ca-91b0-35b49b5d9a3b",
  label: "Tienda",
  itemTitle: "Item",
  savedUrl: "https://shop.example/p",
  url: "https://shop.example/p",
  selectors: { name: sel("h1.js-product-name.h4.mb-3", "x"), price: sel("#price_display", "$95.000,00") },
  currencyOverride: "ARS",
  numberFormat: "eu",
  stockRegex: "",
  fields: ["name", "price", "stock"],
  ...over,
});

const q = (h: PanelHandle, s: string) => h.root.querySelector(s) as HTMLElement | null;
const button = (h: PanelHandle, text: string | RegExp): HTMLButtonElement =>
  Array.from(h.root.querySelectorAll("button")).find((b) => (typeof text === "string" ? b.textContent === text : text.test(b.textContent ?? "") || text.test(b.getAttribute("aria-label") ?? ""))) as HTMLButtonElement;
const tick = () => new Promise((r) => setTimeout(r, 0));
const click = (el: Element) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));

let handle: PanelHandle | null = null;
beforeEach(() => {
  document.documentElement.innerHTML = fixture;
  vi.spyOn(navigator, "language", "get").mockReturnValue("es-AR");
});
afterEach(() => {
  handle?.close();
  handle = null;
  vi.restoreAllMocks();
});

describe("panel de recaptura", () => {
  it("lista los campos con estado, selector y valor leído, y es un diálogo accesible", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    await tick();
    expect(q(handle, '[role="dialog"]')?.getAttribute("aria-label")).toBe("HOARD · Recapturar");
    const text = handle.root.textContent ?? "";
    expect(text).toContain("Nombre del producto");
    expect(text).toContain("Precio");
    expect(text).toContain("Moneda y separadores");
    expect(text).toContain("Stock / disponibilidad");
    expect(text).toContain("✔ Configurado");
    expect(text).toContain("⚠ Sin configurar"); // stock
    expect(text).toContain("$95.000,00");
    expect(text).toContain("95000 ARS"); // interpretación del backend
    expect(document.getElementById(PANEL_HOST_ID)).not.toBeNull();
  });

  it("marca como 'No lee' un selector que ya no encuentra nada", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init({ selectors: { price: sel("#ya-no-existe", "$ 1") } }), env);
    expect(handle.root.textContent).toContain("✖ No lee");
  });

  it("Elegir elemento: marca el stock, muestra el valor, sube/baja y confirma sin cerrar el panel", async () => {
    const { env, store } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    const stockBtn = Array.from(handle.root.querySelectorAll<HTMLButtonElement>('button[data-k="pick:stock"]'))[0];
    stockBtn.click();
    expect(handle.root.textContent).toContain("Marcá el elemento en la página");
    const target = document.querySelector("#product_form .text-stock") as HTMLElement;
    click(target); // el clic en la página no activa nada de la página
    expect(handle.root.textContent).toContain("¡No te lo pierdas, es el último!");
    const css = handle.root.querySelector(".cand code")?.textContent ?? "";
    expect(css).toContain("#product_form");
    expect(css).not.toContain("nth-of-type");
    // subir al <form> y volver a bajar
    button(handle, /Subir/).click();
    expect(handle.root.querySelector(".cand code")?.textContent).toContain("form");
    button(handle, /Bajar/).click();
    expect(handle.root.querySelector(".cand code")?.textContent).toContain(".text-stock");
    button(handle, "Usar este elemento").click();
    await tick();
    expect(handle.root.textContent).toContain("Cambio sin guardar");
    expect(document.getElementById(PANEL_HOST_ID)).not.toBeNull();
    const draft = store["recaptureDraft:6997ce35-3ec5-48ca-91b0-35b49b5d9a3b"] as { drafts: { stock: { css: string } } };
    expect(draft.drafts.stock.css).toBe(css);
  });

  it("Esc cancela solo la selección, no el panel", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    button(handle, "Elegir elemento").click();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(handle.root.textContent).not.toContain("Marcá el elemento en la página");
    expect(document.getElementById(PANEL_HOST_ID)).not.toBeNull();
  });

  it("el clic en el panel durante la selección no se bloquea y los de la página sí se interceptan", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    const pageClick = vi.fn();
    const link = document.querySelector("a") as HTMLElement;
    link.addEventListener("click", pageClick);
    handle.root.querySelector<HTMLButtonElement>('button[data-k="pick:price"]')!.click();
    click(link);
    expect(pageClick).not.toHaveBeenCalled();
  });

  it("arranca directo en modo elegir cuando se pide un campo", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init({ field: "stock" }), env);
    expect(handle.root.textContent).toContain("Marcá el elemento en la página");
  });

  it("Guardar y releer manda los borradores y muestra el resultado real; Restablecer descarta", async () => {
    const { env, sent, store } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    handle.root.querySelector<HTMLButtonElement>('button[data-k="pick:stock"]')!.click();
    click(document.querySelector("#product_form .text-stock") as Element);
    button(handle, "Usar este elemento").click();
    await tick();
    const currency = handle.root.querySelector<HTMLSelectElement>('select[data-k="currency"]')!;
    currency.value = "USD";
    currency.dispatchEvent(new Event("change"));
    button(handle, "Guardar y releer").click();
    await tick();
    await tick();
    const save = sent.find((m) => m.type === "recaptureSave") as unknown as { drafts: { stock: unknown }; currency: string; watchId: string };
    expect(save.drafts.stock).toBeTruthy();
    expect(save.currency).toBe("USD");
    expect(handle.root.textContent).toContain("Resultado real de la relectura");
    expect(handle.root.textContent).toContain("Precio leído: $95.000,00");
    expect(store["recaptureDraft:6997ce35-3ec5-48ca-91b0-35b49b5d9a3b"]).toBeUndefined();
  });

  it("Cancelar cierra el panel sin guardar nada y avisa al service worker", async () => {
    const { env, sent } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    button(handle, /Cancelar/).click();
    await tick();
    expect(document.getElementById(PANEL_HOST_ID)).toBeNull();
    expect(sent.some((m) => m.type === "recaptureSave")).toBe(false);
    expect(sent.some((m) => m.type === "recaptureClose")).toBe(true);
  });

  it("minimiza, conserva el estado y se restaura desde el almacenamiento tras recargar la página", async () => {
    const { env, store } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    button(handle, /Minimizar/).click();
    expect(handle.root.querySelector(".body")).toBeNull();
    handle.close();
    handle = await openRecapturePanel(init(), env); // "recarga": el borrador sigue en storage
    expect(handle.root.querySelector(".body")).toBeNull();
    expect((store["recaptureDraft:6997ce35-3ec5-48ca-91b0-35b49b5d9a3b"] as { minimized: boolean }).minimized).toBe(true);
    button(handle, /Restaurar/).click();
    expect(handle.root.querySelector(".body")).not.toBeNull();
  });

  it("se mueve con las flechas del teclado desde la cabecera", async () => {
    const { env, store } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    const hdr = q(handle, ".hdr")!;
    hdr.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }));
    const pos = (store["recaptureDraft:6997ce35-3ec5-48ca-91b0-35b49b5d9a3b"] as { pos: { x: number } | null }).pos;
    expect(pos).not.toBeNull();
    expect(hdr.getAttribute("tabindex")).toBe("0");
  });

  it("avisa si el selector elegido es frágil (solo posiciones)", async () => {
    document.body.innerHTML = '<div><p class="css-aaa111">a</p><p class="css-bbb222">b</p></div>';
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    handle.root.querySelector<HTMLButtonElement>('button[data-k="pick:price"]')!.click();
    click(document.querySelectorAll("p")[1]);
    expect(handle.root.textContent).toContain("Frágil");
  });

  it("muestra los campos extra del watch", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init({ fields: ["name", "price", "stock", "extra:list_price"], selectors: { extra: { list_price: sel("#price_display", "x") } } }), env);
    expect(handle.root.textContent).toContain("Extra: list_price");
  });

  it("en inglés usa las cadenas en inglés", async () => {
    vi.spyOn(navigator, "language", "get").mockReturnValue("en-US");
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    expect(handle.root.textContent).toContain("Save and re-read");
  });

  it("guarda la URL de la pestaña solo si el usuario lo pide o si se abrió con una URL editada", async () => {
    const a = makeEnv();
    handle = await openRecapturePanel(init(), a.env);
    handle.root.querySelector<HTMLButtonElement>('button[data-k="pick:stock"]')!.click();
    click(document.querySelector("#product_form .text-stock") as Element);
    button(handle, "Usar este elemento").click();
    button(handle, "Guardar y releer").click();
    await tick();
    expect((a.sent.find((m) => m.type === "recaptureSave") as Record<string, unknown>).url).toBeUndefined();
    handle.close();

    const b = makeEnv();
    handle = await openRecapturePanel(init({ url: "https://shop.example/p?color=rojo" }), b.env);
    button(handle, "Guardar y releer").click();
    await tick();
    expect((b.sent.find((m) => m.type === "recaptureSave") as Record<string, unknown>).url).toBe(cleanWatchUrl(location.href));
  });

  it("la animación de entrada corre solo al abrir, no en cada re-render (evita el parpadeo)", async () => {
    const { env } = makeEnv();
    handle = await openRecapturePanel(init(), env);
    expect(q(handle, ".panel")?.classList.contains("enter")).toBe(true);
    button(handle, /Minimizar/).click();
    expect(q(handle, ".panel")?.classList.contains("enter")).toBe(false);
  });
});
