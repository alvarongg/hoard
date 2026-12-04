import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { PriceWatchPanel } from "./PriceWatchPanel";
import { NativePrice } from "./NativePrice";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.currency ? `${key}:${String(opts.currency)}` : key),
  }),
}));

const baseWatch = {
  id: "w1",
  wishlist_item_id: "i1",
  url: "https://gorakugamestore.mitiendanube.com/p",
  domain: "gorakugamestore.mitiendanube.com",
  selectors: {},
  interval_minutes: 360,
  enabled: true,
  currency_hint: null,
  last_checked_at: "2026-12-02T12:00:00",
  last_status: "ok",
  last_price: "95000.00",
  last_currency: "ARS",
  last_currency_source: "assumed",
  currency_assumed: true,
  last_stock_status: "last_one",
  last_stock_quantity: 1,
  created_at: "2026-12-01T00:00:00",
  due: false,
  scan_state: "ok",
  next_check_at: "2026-12-02T18:00:00",
  source: null,
};

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

function mockApi(watch: unknown, analysis: unknown) {
  const calls: { method: string; url: string; body?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url, body: init?.body as string | undefined });
      if (url.includes("/analysis")) return json(analysis);
      if (url.includes("/extension-status")) return json({ last_seen_at: null, age_minutes: null, cycle_minutes: 5 });
      if (url.includes("/daily"))
        return json([
          { day: "2026-12-02", status: "unchanged", price: "95000.00", currency: "ARS", price_usd: null, price_ars: null, reads_count: 1 },
        ]);
      if (url.includes("/observations"))
        return json([
          { id: "o1", watch_id: "w1", observed_at: "2026-12-02T12:00:00", ok: true, price: "95000.00", currency: "ARS", currency_source: "assumed", price_usd: null, price_ars: null },
        ]);
      if (url.includes("/price-watches/w1") && init?.method === "PUT") return json(watch);
      if (url.includes("/price-watches")) return json([watch]);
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

describe("PriceWatchPanel with an ambiguous $ price", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows the price and an assumed-currency chip even without exchange rate", async () => {
    mockApi(baseWatch, { points: 0, verdict: "insufficient_data", reason: "no_fx_rate", currency: "ARS", readings: 8 });
    const { container } = renderPanel();
    expect(await screen.findByText("priceWatch.currency.assumedChip:ARS")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "priceWatch.currency.change" })).toBeInTheDocument();
    expect(await screen.findByText(/95[.,]000/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows the raw number and 'currency not defined' when there is no currency", async () => {
    mockApi(
      { ...baseWatch, last_currency: null, last_currency_source: null, currency_assumed: false },
      { points: 0, verdict: "insufficient_data", reason: "no_currency", currency: null, readings: 3 },
    );
    renderPanel();
    expect(await screen.findByText("priceWatch.currency.undefinedChip")).toBeInTheDocument();
    expect(screen.getByText(/priceWatch.currency.undefinedShort/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "priceWatch.currency.define" })).toBeInTheDocument();
  });

  it("explains why there is no comparison: three distinct messages", async () => {
    const cases: [unknown, string][] = [
      [{ points: 0, verdict: "insufficient_data", reason: "no_currency", currency: null, readings: 2 }, "priceWatch.reasons.noCurrency"],
      [{ points: 0, verdict: "insufficient_data", reason: "no_fx_rate", currency: "ARS", readings: 2 }, "priceWatch.reasons.noFxRate:ARS"],
      [{ points: 0, verdict: "insufficient_data", reason: "few_readings", currency: "ARS", readings: 1 }, "priceWatch.reasons.fewReadings"],
    ];
    for (const [analysis, text] of cases) {
      mockApi(baseWatch, analysis);
      const { unmount } = renderPanel();
      await userEvent.click(await screen.findByRole("button", { name: "priceWatch.showHistory" }));
      expect(await screen.findByText(text)).toBeInTheDocument();
      unmount();
      vi.unstubAllGlobals();
    }
  });

  it("fixes the currency of the watch from the chip", async () => {
    const calls = mockApi(baseWatch, { points: 0, verdict: "insufficient_data", reason: "no_fx_rate", currency: "ARS", readings: 2 });
    renderPanel();
    await userEvent.click(await screen.findByRole("button", { name: "priceWatch.currency.change" }));
    await userEvent.selectOptions(screen.getByLabelText("priceWatch.currency.selectLabel"), "USD");
    await waitFor(() => expect(calls.some((c) => c.method === "PUT" && c.body?.includes("\"currency_override\":\"USD\""))).toBe(true));
  });
});

describe("NativePrice", () => {
  it("shows the native price plus the equivalent when a rate exists", () => {
    render(<NativePrice amount="95000" currency="ARS" priceUsd="95" />);
    expect(screen.getByText(/95[.,]000/)).toBeInTheDocument();
    expect(screen.getByText(/≈/)).toBeInTheDocument();
  });
  it("shows a dash for a missing amount", () => {
    render(<NativePrice amount={null} currency="ARS" />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
