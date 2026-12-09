import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WishlistDetailPage } from "./WishlistDetailPage";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("../components/priceWatch/PriceWatchPanel", () => ({ PriceWatchPanel: () => null }));
vi.mock("../components/priceHistory/GlobalPriceCard", () => ({ GlobalPriceCard: () => null }));
vi.mock("../components/priceHistory/PriceChartingUrlEditor", () => ({
  PriceChartingUrlEditor: () => <p>pc-url-editor</p>,
}));
vi.mock("../components/wishlist/PriceAggregatesPanel", () => ({ PriceAggregatesPanel: () => null }));

const base = {
  id: "w1",
  collection_id: "c1",
  catalog_item_id: "ci1",
  catalog_title: "Zelda II",
  collection_ids: ["c1"],
  collections: [{ id: "c1", name: "NES" }],
  desired_condition: "good",
  desired_condition_min: null,
  must_be_complete: true,
  desired_completeness_description: null,
  max_price: "50.00",
  currency: "USD",
  specific_variant_required: false,
  variant_description: null,
  priority: 2,
  urgency: "high",
  notes: "boxed",
  search_notes: null,
  tags: ["nes", "zelda"],
  is_active: true,
  is_acquired: false,
  acquired_date: null,
  acquired_collection_item_id: null,
  created_at: "2026-12-01T00:00:00",
  updated_at: "2026-12-01T00:00:00",
  price_aggregates: null,
};

function json(body: unknown, status = 200): Response {
  return { ok: status < 400, status, statusText: "x", json: async () => body } as Response;
}

function mockApi(item: Record<string, unknown>, putStatus = 200) {
  const calls: { method: string; url: string; body?: string }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url, body: init?.body as string | undefined });
      if (method === "PUT" && url.endsWith("/wishlist/w1"))
        return putStatus === 200 ? json({ ...item }) : json({ detail: "urgency must be one of" }, putStatus);
      if (method === "POST" && url.endsWith("/reopen")) return json({ ...item, is_acquired: false });
      if (url.endsWith("/wishlist/w1")) return json(item);
      return json([]);
    }),
  );
  return calls;
}

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/wishlist/w1"]}>
        <Routes>
          <Route path="/wishlist/:id" element={<WishlistDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("WishlistDetailPage", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function open(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("has a single main action 'I got it' and no duplicate 'mark acquired' button", async () => {
    mockApi(base);
    renderPage();
    expect(await screen.findByRole("button", { name: "collector.wishlist.gotIt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "wishlist.acquire.button" })).not.toBeInTheDocument();
  });

  it("pads the page by the measured height of the fixed action bar", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 72 } as DOMRect);
    mockApi(base);
    renderPage();
    const bar = await screen.findByRole("group", { name: "wishlist.detail.actions" });
    const page = bar.closest("[style]") as HTMLElement | null;
    expect(page?.style.getPropertyValue("--r26b-bar-h")).toBe("72px");
    vi.mocked(HTMLElement.prototype.getBoundingClientRect).mockRestore();
  });

  it("opens the edit form prefilled with the search and saves with PUT", async () => {
    const calls = mockApi(base);
    renderPage();
    const [editTop] = await screen.findAllByRole("button", { name: "wishlist.detail.editSearch" });
    await userEvent.click(editTop as HTMLElement);
    expect(await screen.findByLabelText("wishlist.form.maxPrice")).toHaveValue(50);
    expect(screen.getByLabelText("wishlist.form.tags")).toHaveValue("nes, zelda");
    expect(screen.getByLabelText("wishlist.form.notes")).toHaveValue("boxed");
    await userEvent.clear(screen.getByLabelText("wishlist.form.maxPrice"));
    await userEvent.type(screen.getByLabelText("wishlist.form.maxPrice"), "80");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    const put = calls.find((c) => c.method === "PUT");
    expect(put?.body).toContain("\"max_price\":80");
    expect(put?.body).toContain("\"tags\":[\"nes\",\"zelda\"]");
  });

  it("shows a readable validation error when saving fails", async () => {
    mockApi(base, 422);
    renderPage();
    const [editTop] = await screen.findAllByRole("button", { name: "wishlist.detail.editSearch" });
    await userEvent.click(editTop as HTMLElement);
    await userEvent.click(await screen.findByRole("button", { name: "common.save" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("when acquired shows the link to the item and reopens after confirming", async () => {
    const acquired = { ...base, is_acquired: true, acquired_date: "2026-12-02", acquired_collection_item_id: "k1" };
    const calls = mockApi(acquired);
    vi.stubGlobal("confirm", vi.fn(() => true));
    window.confirm = vi.fn(() => true);
    renderPage();
    const link = await screen.findByRole("link", { name: "wishlist.acquiredNotice.viewItem" });
    expect(link).toHaveAttribute("href", "/collections/c1/items/k1");
    await userEvent.click(screen.getByRole("button", { name: "wishlist.reopen.button" }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith("/wishlist/w1/reopen"))).toBe(true));
  });

  it("does not reopen when the confirmation is declined", async () => {
    const calls = mockApi({ ...base, is_acquired: true });
    window.confirm = vi.fn(() => false);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "wishlist.reopen.button" }));
    expect(calls.some((c) => c.url.endsWith("/reopen"))).toBe(false);
  });

  it("has no accessibility violations", async () => {
    mockApi(base);
    const { container } = renderPage();
    await screen.findByRole("button", { name: "collector.wishlist.gotIt" });
    expect(await axe(container)).toHaveNoViolations();
  });
});
