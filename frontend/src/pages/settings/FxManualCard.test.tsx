import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { FxManualCard } from "./FxManualCard";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

function json(body: unknown, status = 200): Response {
  return { ok: status < 400, status, statusText: "x", json: async () => body } as Response;
}

function stub(offline: boolean, rates: unknown[]) {
  const calls: { method: string; url: string; body?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url, body: init?.body as string | undefined });
      if (url.includes("/fx/latest"))
        return json({
          settings: { rate_type: "blue", side: "sell", display: "both", base_currency: "USD", online_provider: "off" },
          rates: {},
          currencies: ["ARS", "EUR", "USD"],
          offline,
        });
      if (url.includes("/fx/manual") && (init?.method ?? "GET") === "GET") return json(rates);
      return json({ id: "n", rate_date: "2026-12-01", base: "EUR", quote: "USD", rate: "1.1", source: null }, 201);
    }),
  );
  return calls;
}

function renderCard(isAdmin = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <FxManualCard isAdmin={isAdmin} />
    </QueryClientProvider>,
  );
}

afterEach(() => vi.unstubAllGlobals());

const RATE = { id: "r1", rate_date: "2026-11-30", base: "EUR", quote: "USD", rate: "1.08000000", source: "bank" };

describe("FxManualCard", () => {
  it("lists manual rates and posts a new one in snake_case", async () => {
    const calls = stub(false, [RATE]);
    renderCard();
    expect(await screen.findByText("1 EUR = 1.08 USD")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("fxManual.rate"), "1.1");
    await userEvent.click(screen.getByRole("button", { name: "fxManual.add" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const post = calls.find((c) => c.method === "POST");
    expect(JSON.parse(post?.body ?? "{}")).toMatchObject({ base: "EUR", quote: "USD", rate: "1.1" });
  });

  it("rejects a missing rate without calling the API", async () => {
    const calls = stub(false, []);
    renderCard();
    await screen.findByText("fxManual.empty");
    await userEvent.click(screen.getByRole("button", { name: "fxManual.add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("fxManual.invalid");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("offers ISO currencies as dropdowns for the pair and posts the chosen codes", async () => {
    const calls = stub(false, []);
    renderCard();
    await screen.findByText("fxManual.empty");
    expect(screen.getByLabelText("fxManual.base").tagName).toBe("SELECT");
    await userEvent.selectOptions(screen.getByLabelText("fxManual.base"), "GBP");
    await userEvent.selectOptions(screen.getByLabelText("fxManual.quote"), "BRL");
    await userEvent.type(screen.getByLabelText("fxManual.rate"), "6.5");
    await userEvent.click(screen.getByRole("button", { name: "fxManual.add" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    const post = calls.find((c) => c.method === "POST");
    expect(JSON.parse(post?.body ?? "{}")).toMatchObject({ base: "GBP", quote: "BRL" });
  });

  it("disables the online provider and explains why when the server is offline", async () => {
    stub(true, []);
    renderCard();
    const select = await screen.findByLabelText("fxManual.provider");
    expect(select).toBeDisabled();
    expect(screen.getByText("fxManual.offlineMode")).toBeInTheDocument();
  });

  it("hides the add form for non-admin users", async () => {
    stub(false, [RATE]);
    renderCard(false);
    await screen.findByText("1 EUR = 1.08 USD");
    expect(screen.queryByRole("button", { name: "fxManual.add" })).toBeNull();
  });

  it("has no accessibility violations", async () => {
    stub(false, [RATE]);
    const { container } = renderCard();
    await screen.findByText("1 EUR = 1.08 USD");
    expect(await axe(container)).toHaveNoViolations();
  });
});
