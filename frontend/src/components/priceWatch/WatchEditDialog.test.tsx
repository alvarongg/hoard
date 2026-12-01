import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WatchEditDialog } from "./WatchEditDialog";
import { buildPatch, formFromWatch, invalidatesReadings, regexError } from "./watchEditForm";
import type { PriceWatch } from "../../types/priceWatch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => (o && "defaultValue" in o ? key : o ? `${key}|${JSON.stringify(o)}` : key),
  }),
}));

const watch: PriceWatch = {
  id: "w1", wishlistItemId: "i1", url: "https://shop.example.com/zelda", domain: "shop.example.com",
  selectors: { price: { css: "#p", xpath: "", sample: "$ 1", attr: null }, name: { css: "h1" } },
  intervalMinutes: 360, enabled: true, currencyHint: "ARS", lastCheckedAt: null, lastStatus: null, lastError: null,
  lastName: null, lastPrice: null, lastCurrency: null, lastInStock: null, createdAt: "2026-12-01T00:00:00",
  itemTitle: "Zelda", due: false, scanState: "ok", nextCheckAt: null, checkRequestedAt: null, source: null,
  currencyOverride: null, numberFormat: "auto", label: null, configVersion: 1,
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});
afterEach(() => vi.unstubAllGlobals());

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

function renderDialog(onSave = vi.fn(async () => undefined), onClose = vi.fn()) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.includes("config-history")) return json([{ version: 1, config: {}, changed_fields: ["url"], created_at: "2026-12-01T00:00:00" }]);
    if (url.includes("/preview"))
      return json({ price: 1299.9, currency: "EUR", currency_source: "detected", detected_currency: "EUR", stock: { status: "low", quantity: 2, source: "text", reason: "only 2 left", in_stock: true } });
    return json({});
  }));
  const utils = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <WatchEditDialog watch={watch} isOpen saving={false} onClose={onClose} onSave={onSave} />
    </QueryClientProvider>,
  );
  return { ...utils, onSave, onClose };
}

describe("buildPatch", () => {
  it("sends only what changed and flags readings as invalidated", () => {
    const form = { ...formFromWatch(watch), currencyOverride: "EUR", numberFormat: "eu" as const };
    const built = buildPatch(watch, form);
    expect(built).toEqual({ ok: true, patch: { currencyOverride: "EUR", numberFormat: "eu" } });
    if (built.ok) expect(invalidatesReadings(built.patch)).toBe(true);
  });

  it("changing only the interval keeps old readings", () => {
    const built = buildPatch(watch, { ...formFromWatch(watch), intervalMinutes: "60" });
    expect(built).toEqual({ ok: true, patch: { intervalMinutes: 60 } });
    if (built.ok) expect(invalidatesReadings(built.patch)).toBe(false);
  });

  it("builds selectors including the stock pattern and drops emptied fields", () => {
    const form = formFromWatch(watch);
    form.fields.price.css = ".new";
    form.fields.name = { css: "", xpath: "" };
    form.regex = "Restan (?P<qty>\\d+)";
    form.regexGroup = "qty";
    const built = buildPatch(watch, form);
    expect(built.ok && built.patch.selectors).toEqual({
      price: { css: ".new", xpath: "", sample: "$ 1", attr: null },
      stockPattern: { regex: "Restan (?P<qty>\\d+)", group: "qty" },
    });
  });

  it.each([
    [{ url: "ftp://x" }, "priceWatch.edit.errors.url"],
    [{ intervalMinutes: "5" }, "priceWatch.edit.errors.interval"],
    [{ regex: "(oops" }, "priceWatch.edit.errors.regex"],
  ])("rejects %j", (over, errorKey) => {
    expect(buildPatch(watch, { ...formFromWatch(watch), ...over })).toEqual({ ok: false, errorKey });
  });

  it("reports nothing to save when untouched", () => {
    expect(buildPatch(watch, formFromWatch(watch))).toEqual({ ok: false, errorKey: "priceWatch.edit.errors.noChanges" });
  });

  it("validates regular expressions", () => {
    expect(regexError("")).toBe(false);
    expect(regexError("a(b")).toBe(true);
    expect(regexError("x".repeat(201))).toBe(true);
  });
});

describe("WatchEditDialog", () => {
  it("saves the edited currency and number format", async () => {
    const { onSave, onClose } = renderDialog();
    await userEvent.selectOptions(screen.getByLabelText("priceWatch.edit.currency"), "EUR");
    await userEvent.selectOptions(screen.getByLabelText("priceWatch.edit.numberFormat"), "eu");
    expect(screen.getByRole("note")).toHaveTextContent("priceWatch.edit.rereadNote");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ currencyOverride: "EUR", numberFormat: "eu" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows an error and does not save when nothing changed", async () => {
    const { onSave } = renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("priceWatch.edit.errors.noChanges");
    expect(onSave).not.toHaveBeenCalled();
  });

  it("tests how a price and stock text would be read", async () => {
    renderDialog();
    await userEvent.type(screen.getByLabelText("priceWatch.edit.test.priceText"), "1.299,90 €");
    await userEvent.type(screen.getByLabelText("priceWatch.edit.test.stockText"), "Only 2 left");
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.edit.test.run" }));
    expect(await screen.findByText(/priceWatch\.edit\.test\.price\|/)).toBeInTheDocument();
    expect(screen.getByText(/priceWatch.stock.detected/)).toHaveTextContent("only 2 left");
  });

  it("lists the configuration history", async () => {
    renderDialog();
    expect(await screen.findByText(/priceWatch.edit.history.entry/)).toBeInTheDocument();
  });

  it("has no accessibility violations and closes with Cancel", async () => {
    const { container, onClose } = renderDialog();
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.click(screen.getByRole("button", { name: "common.cancel" }));
    expect(onClose).toHaveBeenCalled();
  });
});
