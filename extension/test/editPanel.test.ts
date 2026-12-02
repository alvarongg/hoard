import { describe, expect, it, vi } from "vitest";
import { buildEditPanel, describeTest } from "@/popup/editPanel";
import { makeWatch } from "./helpers";

describe("describeTest", () => {
  it("muestra qué leyó y cómo lo interpreta la app, con la raíz del stock", () => {
    const lines = describeTest({
      ok: true, nameText: "Zelda", priceText: "$ 10", stockText: "text=Only 2 left", structuredPrice: "",
      preview: { price: 10, currency: "ARS", currency_source: "hint", detected_currency: null, stock: { status: "low", quantity: 2, source: "text", reason: "only 2 left" } },
    });
    expect(lines).toContain("Precio leído: $ 10");
    expect(lines).toContain("La app lo interpreta como: 10 ARS (moneda: hint)");
    expect(lines).toContain('Stock: low (2) · text: "only 2 left"');
  });
  it("avisa cuando no hay precio", () => {
    expect(describeTest({ ok: false, error: "x", nameText: "", priceText: "", stockText: "", structuredPrice: "" })).toContain("Precio leído: (nada)");
  });
});

describe("buildEditPanel", () => {
  const deps = () => ({ send: vi.fn(async () => ({ ok: true })) as never, say: vi.fn(), refresh: vi.fn(async () => undefined) });

  it("guarda solo los cambios y pide releer", async () => {
    const d = deps();
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    const fields = document.querySelectorAll<HTMLSelectElement | HTMLInputElement>("select");
    const currency = fields[1] as HTMLSelectElement;
    currency.value = "USD";
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Guardar")!.click();
    await Promise.resolve();
    expect(d.send).toHaveBeenCalledWith({ type: "updateWatch", id: "w1", patch: { currency_override: "USD" } });
    await new Promise((r) => setTimeout(r, 0));
  });

  it("no envía nada y avisa si no hay cambios", () => {
    const d = deps();
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Guardar")!.click();
    expect(d.send).not.toHaveBeenCalled();
    expect(d.say).toHaveBeenCalledWith("No hay cambios para guardar.", true);
  });

  it("los botones de elegir elemento piden el campo correcto", () => {
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    const d = deps();
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Elegir stock")!.click();
    expect(d.send).toHaveBeenCalledWith({ type: "beginEditPick", id: "w1", field: "stock" });
  });

  it("probar en la página pide la lectura al service worker", async () => {
    const d = deps();
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Probar en la página")!.click();
    expect(d.send).toHaveBeenCalledWith({ type: "testWatch", id: "w1" });
    await new Promise((r) => setTimeout(r, 0));
  });

  it("pide el permiso del sitio antes de abrir el panel y no sigue si se rechaza", async () => {
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    const d = { ...deps(), ensurePermission: vi.fn(async () => false) };
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Elegir precio")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(d.ensurePermission).toHaveBeenCalledWith("https://a.com/*");
    expect(d.send).not.toHaveBeenCalled();
    expect(d.say).toHaveBeenCalled();
  });

  it("'Recapturar en la página' abre el panel sin campo preseleccionado", async () => {
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    const d = deps();
    document.body.replaceChildren(buildEditPanel(makeWatch("w1"), d));
    Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Recapturar en la página")!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(d.send).toHaveBeenCalledWith({ type: "beginEditPick", id: "w1" });
  });
});
