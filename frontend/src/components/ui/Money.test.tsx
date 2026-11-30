import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FxProvider } from "../../hooks/useFx";
import { Money } from "./Money";

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

function mockFx(display: "usd" | "ars" | "both") {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      if (url.includes("/fx/latest")) {
        return json({
          settings: { rate_type: "blue", side: "sell", display },
          rates: { blue: { buy: 1000, sell: 1100, date: "2026-03-01" } },
        });
      }
      return json([
        { date: "2026-01-01", buy: 900, sell: 1000 },
        { date: "2026-03-01", buy: 1000, sell: 1100 },
      ]);
    }),
  );
}

/** Locale-independent: keep digits only. */
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

function renderMoney(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FxProvider>{ui}</FxProvider>
    </QueryClientProvider>,
  );
}

describe("Money", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("shows the original amount first, then the conversion at the price date", async () => {
    mockFx("both");
    renderMoney(<Money amount={10} currency="USD" date="2026-01-15" />);
    const approx = await screen.findByText(/≈/);
    expect(digits(approx.textContent)).toContain("10000"); // 10 USD * 1000 (Jan rate)
    expect(screen.getByText("$10.00")).toBeInTheDocument();
  });

  it("converts pesos to dollars with the rate of that day", async () => {
    mockFx("both");
    renderMoney(<Money amount={11000} currency="ARS" date="2026-03-10" />);
    const approx = await screen.findByText(/≈/);
    expect(digits(approx.textContent)).toContain("1000"); // $10.00 (ARS 11,000 / 1100)
  });

  it("honours the display mode (ars only)", async () => {
    mockFx("ars");
    renderMoney(<Money amount={10} currency="USD" date="2026-03-10" />);
    const main = await screen.findByText(
      (_, el) => el?.tagName === "SPAN" && !el.children.length && digits(el.textContent) === "11000",
    );
    expect(main).toBeInTheDocument();
    expect(screen.queryByText(/≈/)).not.toBeInTheDocument();
  });

  it("renders just the original amount without exchange data and nothing for empty values", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => undefined)));
    const { container, rerender } = renderMoney(<Money amount={5} currency="EUR" />);
    expect(container).toHaveTextContent("5.00");
    expect(container.textContent).not.toContain("≈");
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <FxProvider>
          <Money amount={null} currency="USD" />
        </FxProvider>
      </QueryClientProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
