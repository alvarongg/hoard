import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { PriceChartingUrlEditor } from "./PriceChartingUrlEditor";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";
const CATALOG_URL = "https://www.pricecharting.com/game/nintendo-64/the-legend-of-zelda-ocarina-of-time";
const FIXED_URL = "https://www.pricecharting.com/game/nintendo-64/zelda-ocarina-of-time";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.name ? `${key}:${String(opts.name)}` : key,
    i18n: { language: "es" },
  }),
}));

const state = (over: Record<string, unknown> = {}) => ({
  kind: "wishlist",
  target_id: "w1",
  own_url: null,
  catalog_url: CATALOG_URL,
  url: CATALOG_URL,
  origin: "catalog",
  search_url: "https://www.pricecharting.com/search-products?type=prices&q=zelda",
  page_name: null,
  name_mismatch: false,
  state: "none",
  ...over,
});

function wrap() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PriceChartingUrlEditor kind="wishlist" targetId="w1" />
    </QueryClientProvider>,
  );
}

describe("PriceChartingUrlEditor", () => {
  it("shows the inherited URL, its origin and the open and search links", async () => {
    server.use(http.get(`${API_URL}/wishlist/w1/pricecharting`, () => HttpResponse.json(state())));
    wrap();
    expect(await screen.findByLabelText("pricechartingUrl.field")).toHaveValue(CATALOG_URL);
    expect(screen.getByTestId("pcu-origin")).toHaveTextContent("pricechartingUrl.origin.catalog");
    expect(screen.getByRole("link", { name: "pricechartingUrl.open" })).toHaveAttribute("href", CATALOG_URL);
    expect(screen.getByRole("link", { name: "pricechartingUrl.search" })).toHaveAttribute(
      "href",
      expect.stringContaining("search-products"),
    );
    expect(screen.getByRole("button", { name: "pricechartingUrl.reset" })).toBeDisabled();
  });

  it("saves a pasted URL and switches the origin to manual", async () => {
    let sent: unknown = null;
    server.use(
      http.get(`${API_URL}/wishlist/w1/pricecharting`, () => HttpResponse.json(state())),
      http.put(`${API_URL}/wishlist/w1/pricecharting-url`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(
          state({ own_url: FIXED_URL, url: FIXED_URL, origin: "wishlist", state: "pending" }),
        );
      }),
    );
    wrap();
    const input = await screen.findByLabelText("pricechartingUrl.field");
    await userEvent.clear(input);
    await userEvent.type(input, FIXED_URL);
    await userEvent.click(screen.getByRole("button", { name: "pricechartingUrl.save" }));
    await waitFor(() => expect(sent).toEqual({ url: FIXED_URL }));
    await waitFor(() =>
      expect(screen.getByTestId("pcu-origin")).toHaveTextContent("pricechartingUrl.origin.wishlist"),
    );
    expect(screen.getByText("pricechartingUrl.rereadPending")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "pricechartingUrl.reset" })).toBeEnabled();
  });

  it("resets to the inherited URL by sending null", async () => {
    let sent: unknown = null;
    server.use(
      http.get(`${API_URL}/wishlist/w1/pricecharting`, () =>
        HttpResponse.json(state({ own_url: FIXED_URL, url: FIXED_URL, origin: "wishlist" })),
      ),
      http.put(`${API_URL}/wishlist/w1/pricecharting-url`, async ({ request }) => {
        sent = await request.json();
        return HttpResponse.json(state());
      }),
    );
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: "pricechartingUrl.reset" }));
    await waitFor(() => expect(sent).toEqual({ url: null }));
  });

  it("shows an error when the server rejects the URL", async () => {
    server.use(
      http.get(`${API_URL}/wishlist/w1/pricecharting`, () => HttpResponse.json(state())),
      http.put(`${API_URL}/wishlist/w1/pricecharting-url`, () =>
        HttpResponse.json({ detail: "bad" }, { status: 422 }),
      ),
    );
    wrap();
    await userEvent.click(await screen.findByRole("button", { name: "pricechartingUrl.save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("pricechartingUrl.invalid");
  });

  it("shows the page name read by the extension and warns on a mismatch", async () => {
    server.use(
      http.get(`${API_URL}/wishlist/w1/pricecharting`, () =>
        HttpResponse.json(state({ page_name: "Super Mario 64", name_mismatch: true, state: "ok" })),
      ),
    );
    wrap();
    expect(await screen.findByTestId("pcu-page-name")).toHaveTextContent("Super Mario 64");
    expect(screen.getByText("pricechartingUrl.mismatch")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    server.use(http.get(`${API_URL}/wishlist/w1/pricecharting`, () => HttpResponse.json(state())));
    const { container } = wrap();
    await screen.findByLabelText("pricechartingUrl.field");
    expect(await axe(container)).toHaveNoViolations();
  });
});
