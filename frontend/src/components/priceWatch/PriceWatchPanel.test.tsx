import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { PriceWatchPanel } from "./PriceWatchPanel";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const watch = {
  id: "w1",
  wishlist_item_id: "i1",
  url: "https://articulo.mercadolibre.com.ar/MLA-1",
  domain: "articulo.mercadolibre.com.ar",
  selectors: {},
  interval_minutes: 360,
  enabled: true,
  currency_hint: "ARS",
  last_checked_at: "2026-11-30T12:00:00",
  last_status: "ok",
  last_error: null,
  last_name: "Zelda II",
  last_price: "45000.00",
  last_currency: "ARS",
  last_in_stock: true,
  created_at: "2026-11-01T00:00:00",
  item_title: "Zelda II",
  due: false,
  scan_state: "ok",
  next_check_at: "2026-11-30T18:00:00",
  check_requested_at: null,
  source: null,
};

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

let extensionStatus: { last_seen_at: string | null; age_minutes: number | null; cycle_minutes: number } = {
  last_seen_at: null,
  age_minutes: null,
  cycle_minutes: 5,
};

function mockApi(watches: unknown[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/analysis"))
        return json({ points: 3, verdict: "fx_driven_up", pct_usd: 0.5, pct_ars: 30 });
      if (url.includes("/extension-status")) return json(extensionStatus);
      if (url.includes("/daily"))
        return json([
          { day: "2026-11-29", status: "first", price: "45000.00", currency: "ARS", reads_count: 1 },
          { day: "2026-11-30", status: "no_reading", price: null, currency: null, reads_count: 0 },
        ]);
      if (url.includes("/observations"))
        return json([
          { id: "o1", watch_id: "w1", observed_at: "2026-11-30T12:00:00", ok: false, error: "selector no encontrado" },
        ]);
      if (url.includes("/price-watches/") && url.endsWith("/check")) return json(watches[0]);
      if (url.includes("/price-watches")) return json(watches);
      return json([]);
    }),
  );
  return calls;
}

function renderPanel() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <PriceWatchPanel wishlistItemId="i1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("PriceWatchPanel", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("explains how to start when there are no watches", async () => {
    mockApi([]);
    const { container } = renderPanel();
    expect(await screen.findByText(/priceWatch.empty/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "priceWatch.setupExtension" })).toHaveAttribute(
      "href",
      "/settings/extension",
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("lists a watch with its marketplace tag, last price and stock", async () => {
    mockApi([watch]);
    const { container } = renderPanel();
    expect(await screen.findByText("Mercado Libre")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "articulo.mercadolibre.com.ar" })).toHaveAttribute(
      "href",
      watch.url,
    );
    expect(screen.getByText("priceWatch.inStock")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows the real-vs-dollar verdict when opening the history", async () => {
    mockApi([watch]);
    renderPanel();
    await userEvent.click(await screen.findByRole("button", { name: "priceWatch.showHistory" }));
    expect(await screen.findByText("priceWatch.verdict.fx_driven_up")).toBeInTheDocument();
  });

  it("asks the extension to check now", async () => {
    const calls = mockApi([watch]);
    renderPanel();
    await userEvent.click(await screen.findByRole("button", { name: "priceWatch.checkNow" }));
    await waitFor(() =>
      expect(calls.some((c) => c.startsWith("POST") && c.endsWith("/price-watches/w1/check"))).toBe(true),
    );
  });

  it("shows scan state, the error reason and the extension that never connected", async () => {
    extensionStatus = { last_seen_at: null, age_minutes: null, cycle_minutes: 5 };
    mockApi([{ ...watch, scan_state: "error", last_status: "error", last_error: "sin permiso para https://x/*" }]);
    const { container } = renderPanel();
    expect(await screen.findByText("priceWatch.state.error")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("priceWatch.errorReason");
    expect(screen.getByText("priceWatch.extensionNever")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("warns when the extension has not been seen for a long time", async () => {
    extensionStatus = { last_seen_at: "2026-11-30T00:00:00", age_minutes: 600, cycle_minutes: 5 };
    mockApi([watch]);
    renderPanel();
    expect(await screen.findByText("priceWatch.extensionStale")).toBeInTheDocument();
  });

  it("confirms a requested scan and lists the daily history with no-reading days", async () => {
    extensionStatus = { last_seen_at: "2026-11-30T00:00:00", age_minutes: 2, cycle_minutes: 5 };
    mockApi([watch]);
    renderPanel();
    await userEvent.click(await screen.findByRole("button", { name: "priceWatch.checkNow" }));
    expect(await screen.findByText("priceWatch.checkRequested")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.showHistory" }));
    expect(await screen.findByText("priceWatch.daily.statuses.no_reading")).toBeInTheDocument();
    expect(screen.getByText("priceWatch.daily.statuses.first")).toBeInTheDocument();
    expect(screen.getByText("priceWatch.activity.title")).toBeInTheDocument();
  });

  it("shows the detected stock status with its quantity and the reason", async () => {
    mockApi([{ ...watch, last_stock_status: "low", last_stock_quantity: 2, last_stock_source: "text", last_stock_reason: "only 2 left", label: "Tienda X" }]);
    renderPanel();
    expect(await screen.findByText("priceWatch.stock.withQuantity")).toBeInTheDocument();
    expect(screen.getByText("priceWatch.stock.detected")).toBeInTheDocument();
    expect(screen.getByText("Tienda X")).toBeInTheDocument();
    expect(screen.queryByText("priceWatch.inStock")).not.toBeInTheDocument();
  });

  it("opens the edit dialog for a watch", async () => {
    HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
    mockApi([watch]);
    renderPanel();
    await userEvent.click(await screen.findByRole("button", { name: "priceWatch.edit.button" }));
    expect(await screen.findByRole("heading", { name: "priceWatch.edit.title" })).toBeInTheDocument();
  });
});
