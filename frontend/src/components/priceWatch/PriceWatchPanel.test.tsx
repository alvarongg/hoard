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
};

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

function mockApi(watches: unknown[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/analysis"))
        return json({ points: 3, verdict: "fx_driven_up", pct_usd: 0.5, pct_ars: 30 });
      if (url.includes("/observations")) return json([]);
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
});
