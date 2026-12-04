// Panel de captura: elegir ítem, elegir imágenes (lista y clic en la página) y enviar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAPTURE_HOST_ID, CaptureOverlay } from "@/content/captureOverlay";

const TARGETS = [{ id: "w1", title: "Zelda II", pending_images: 2 }, { id: "w2", title: "Metroid", pending_images: 0 }];

// El panel vive en un Shadow DOM cerrado: se captura el shadowRoot al crearlo.
let shadow: ShadowRoot | null = null;
const realAttach = Element.prototype.attachShadow;

beforeEach(() => {
  vi.useFakeTimers();
  shadow = null;
  Element.prototype.attachShadow = function (init: ShadowRootInit) {
    return (shadow = realAttach.call(this, { ...init, mode: "open" }));
  };
  document.documentElement.innerHTML = `<head></head><body>
    <img id="a" src="https://shop.example/a.jpg" width="400" height="300" alt="Frente">
    <img id="b" src="https://shop.example/b.jpg" width="500" height="500" alt="Dorso"></body>`;
});
afterEach(() => {
  Element.prototype.attachShadow = realAttach;
  document.getElementById(CAPTURE_HOST_ID)?.remove();
  vi.useRealTimers();
});

function makeSend(uploadResult: object = { ok: true, via: "background", bytes: 10 }) {
  const calls: { type: string; [k: string]: unknown }[] = [];
  const send = vi.fn(async (m: { type: string }) => {
    calls.push(m as never);
    if (m.type === "imageCollections") return { ok: true, data: [{ id: "c1", name: "NES" }] };
    if (m.type === "imageTargets") return { ok: true, data: TARGETS };
    return uploadResult;
  });
  return { send: send as unknown as <T>(m: object) => Promise<T>, calls };
}

const flush = async () => {
  await vi.advanceTimersByTimeAsync(300);
};
const q = <T extends Element>(sel: string): T => shadow!.querySelector(sel) as T;
const buttons = () => [...shadow!.querySelectorAll("button")];
const byText = (t: string | RegExp) => buttons().find((b) => (typeof t === "string" ? b.textContent === t : t.test(b.textContent ?? "")));

async function open(opts: { preselect?: string[]; hasPermission?: boolean } = {}, m = makeSend()) {
  const overlay = new CaptureOverlay({ send: m.send, doc: document, pageUrl: "https://shop.example/p" }, { hasPermission: true, ...opts });
  await flush();
  return { overlay, ...m };
}

describe("CaptureOverlay", () => {
  it("lista los ítems de la wishlist con su contador de pendientes y filtra por colección", async () => {
    const { calls } = await open();
    expect(byText(/Zelda II · 2 sin clasificar/)).toBeTruthy();
    expect(byText("Metroid")).toBeTruthy();
    const sel = q<HTMLSelectElement>("#col");
    expect([...sel.options].map((o) => o.text)).toEqual(["Todas las colecciones", "NES"]);
    sel.value = "c1";
    sel.dispatchEvent(new Event("change"));
    await flush();
    expect(calls.filter((c) => c.type === "imageTargets").at(-1)).toMatchObject({ collectionId: "c1" });
  });

  it("la búsqueda se envía con debounce", async () => {
    const { calls } = await open();
    const input = q<HTMLInputElement>("#q");
    input.value = "zel";
    input.dispatchEvent(new Event("input"));
    await flush();
    expect(calls.filter((c) => c.type === "imageTargets").at(-1)).toMatchObject({ q: "zel" });
  });

  it("elige ítem, marca imágenes y las sube una por una", async () => {
    const { calls } = await open();
    byText(/Zelda II/)!.click();
    expect(shadow!.querySelector("h1")?.textContent).toBe("Destino: Zelda II");
    const checks = () => [...shadow!.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].filter((c) => c.id !== "pick");
    expect(checks()).toHaveLength(2);
    checks()[0]!.focus();
    checks()[0]!.click();
    expect(shadow!.activeElement?.getAttribute("data-key")).toBe(checks()[0]!.getAttribute("data-key")); // el foco sobrevive al re-render
    checks()[1]!.click();
    expect(byText("Enviar (2)")).toBeTruthy();
    byText("Enviar (2)")!.click();
    await flush();
    const uploads = calls.filter((c) => c.type === "uploadImage");
    expect(uploads).toHaveLength(2);
    expect(uploads[0]).toMatchObject({ itemId: "w1", pageUrl: "https://shop.example/p" });
    expect(q("[role=status]").textContent).toContain("2 enviadas");
    expect(byText("Enviar (0)")).toBeTruthy();
  });

  it("muestra el motivo cuando una imagen falla", async () => {
    await open({ preselect: ["https://shop.example/a.jpg"] }, makeSend({ ok: false, kind: "fetch_failed", error: "El sitio respondió 403." }));
    byText(/Metroid/)!.click();
    byText("Enviar (1)")!.click();
    await flush();
    expect(q("[role=status]").textContent).toContain("1 con error");
    expect(q("[role=status]").textContent).toContain("403");
    expect(byText("Enviar (1)")).toBeTruthy(); // la selección se conserva para reintentar
  });

  it("incluye la imagen del menú contextual aunque no esté en la lista", async () => {
    await open({ preselect: ["https://cdn.example/only-ctx.jpg"] });
    byText(/Zelda II/)!.click();
    expect(byText("Enviar (1)")).toBeTruthy();
    expect(shadow!.querySelectorAll("li img")[0]?.getAttribute("src")).toBe("https://cdn.example/only-ctx.jpg");
  });

  it("modo clic en la página: alterna la selección sin activar la web", async () => {
    await open();
    byText(/Zelda II/)!.click();
    const pick = q<HTMLInputElement>("#pick");
    pick.checked = true;
    pick.dispatchEvent(new Event("change"));
    const ev = new MouseEvent("click", { bubbles: true, cancelable: true });
    document.getElementById("b")!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(byText("Enviar (1)")).toBeTruthy();
    document.getElementById("b")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(byText("Enviar (0)")).toBeTruthy();
  });

  it("avisa si falta el permiso de sitios", async () => {
    await open({ hasPermission: false });
    expect(shadow!.textContent).toContain("Falta el permiso de sitios");
  });

  it("Escape cierra el panel", async () => {
    await open();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(document.getElementById(CAPTURE_HOST_ID)).toBeNull();
  });

  it("el panel es un diálogo con nombre accesible y botones con texto", async () => {
    await open();
    expect(q("[role=dialog]").getAttribute("aria-label")).toBe("Enviar imagen a HOARD");
    expect(buttons().every((b) => (b.textContent ?? "").trim().length > 0)).toBe(true);
  });
});
