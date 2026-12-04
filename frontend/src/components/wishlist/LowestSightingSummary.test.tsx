import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { LowestSightingSummary, PRICECHARTING_FAVICON } from "./LowestSightingSummary";
import type { WishlistItem } from "../../types/wishlist";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}|${Object.entries(params).map(([k, v]) => `${k}=${String(v)}`).join(",")}` : key,
  }),
}));

const base = { id: "w1", catalogItemId: "c1" } as WishlistItem;

const sighting = {
  price: 42,
  currency: "USD",
  priceUsd: 42,
  currencyAssumed: false,
  condition: "used",
  completeness: "loose",
  stock: "in_stock",
  stockQuantity: null,
  watchId: "wt1",
  store: "Tienda B",
  domain: "tienda-b.example",
  url: "https://tienda-b.example/x",
  readAt: "2026-12-03T10:00:00",
  comparison: { pct: -12, verdict: "below" as const },
};

function renderSummary(item: WishlistItem, compact = false) {
  return render(
    <MemoryRouter>
      <LowestSightingSummary item={item} compact={compact} />
    </MemoryRouter>,
  );
}

describe("LowestSightingSummary", () => {
  it("shows the lowest price with its state, store and a link to the item", () => {
    renderSummary({ ...base, lowestSighting: sighting });
    expect(screen.getByText("wishlist.lowest.title")).toBeInTheDocument();
    expect(screen.getByText(/priceWatch.condition.conditions.used/)).toBeInTheDocument();
    expect(screen.getByText(/Tienda B/)).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /wishlist.lowest.viewWatch/ });
    expect(link).toHaveAttribute("href", "/wishlist/w1");
  });

  it("states the PriceCharting percentage in text, not only by color", () => {
    renderSummary({ ...base, lowestSighting: sighting });
    expect(screen.getByRole("status")).toHaveTextContent("wishlist.lowest.vsPriceCharting|pct=12.0");
  });

  it("omits store and date lines in compact mode", () => {
    renderSummary({ ...base, lowestSighting: sighting }, true);
    expect(screen.queryByText(/Tienda B/)).not.toBeInTheDocument();
  });

  it("marks a sighting that is out of stock everywhere", () => {
    renderSummary({ ...base, lowestSighting: { ...sighting, stock: "out_of_stock" } });
    expect(screen.getByText("wishlist.lowest.allOut")).toBeInTheDocument();
  });

  it("asks for the state when the watch has none", () => {
    renderSummary({
      ...base,
      lowestSighting: { ...sighting, condition: null, completeness: null, comparison: null },
    });
    expect(screen.getByText("wishlist.lowest.noState")).toBeInTheDocument();
  });

  it("shows the PriceCharting reference with the local favicon and an accessible label", () => {
    renderSummary({
      ...base,
      pricechartingReference: { price: 35, currency: "USD", condition: "cib", readAt: "2026-12-03", url: null },
    });
    const img = screen.getByRole("img", { name: "wishlist.lowest.pcIconAlt" });
    expect(img).toHaveAttribute("src", PRICECHARTING_FAVICON);
    expect(PRICECHARTING_FAVICON.startsWith("/")).toBe(true);
    expect(screen.getByRole("group", { name: /wishlist.lowest.pcOnlyAria/ })).toBeInTheDocument();
  });

  it("prefers the shop sighting over the reference", () => {
    renderSummary({
      ...base,
      lowestSighting: sighting,
      pricechartingReference: { price: 35, currency: "USD", condition: "cib", readAt: null, url: null },
    });
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });

  it("renders nothing without sighting or reference", () => {
    const { container } = renderSummary(base);
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderSummary({ ...base, lowestSighting: sighting });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no accessibility violations for the reference", async () => {
    const { container } = renderSummary({
      ...base,
      pricechartingReference: { price: 35, currency: "USD", condition: "cib", readAt: null, url: null },
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});
