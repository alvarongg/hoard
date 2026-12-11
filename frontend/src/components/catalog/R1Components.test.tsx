import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { GlobalPriceCard } from "../priceHistory/GlobalPriceCard";
import { CatalogItemPartsEditor } from "./CatalogItemPartsEditor";
import { ItemSources } from "./ItemSources";
import { PartTypesCard } from "./PartTypesCard";
import { SourcesList } from "./SourcesList";
import type { CatalogItem } from "../../types/item";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const extra = opts
        ? Object.entries(opts)
            .filter(([k, v]) => k !== "defaultValue" && (typeof v === "string" || typeof v === "number"))
            .map(([, v]) => v)
        : [];
      return extra.length ? `${key}:${extra.join("|")}` : key;
    },
    i18n: { language: "es" },
  }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const baseGlobal = {
  catalog_item_id: "i1",
  link: { site: "pricecharting", url: "https://www.pricecharting.com/game/gameboy/tetris", verified: false },
  search_url: "https://www.pricecharting.com/search-products?type=prices&q=tetris",
  in_wishlist: true,
  watch_id: "w1",
  watch_enabled: true,
  state: "pending",
  error: null,
  last_checked_at: null,
  latest: null,
  history: [],
};

describe("SourcesList / ItemSources", () => {
  it("opens every source in a new tab without leaking the opener", () => {
    const item = {
      sources: [{ name: "Wikipedia", url: "https://en.wikipedia.org/wiki/X", kind: "data" }],
      images: [
        { url: "u", type: "box_front", manual: false, localUrl: null, source: "Commons", license: "CC BY", pageUrl: "https://commons.wikimedia.org/wiki/File:X.jpg" },
      ],
      externalLinks: [{ site: "pricecharting", url: "https://www.pricecharting.com/game/x/y", verified: true }],
    } as unknown as CatalogItem;
    render(<ItemSources item={item} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(3);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("renders nothing without sources and has no a11y violations with them", async () => {
    const { container, rerender } = render(<SourcesList title="Fuentes" sources={[]} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<SourcesList title="Fuentes" sources={[{ name: "DAT", url: "https://x.test/d", kind: "data" }]} note="n" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("GlobalPriceCard", () => {
  it("shows 'pending' when the item is in a wishlist and not read yet", async () => {
    server.use(http.get(`${API_URL}/catalog-items/i1/global-price`, () => HttpResponse.json(baseGlobal)));
    wrap(<GlobalPriceCard catalogItemId="i1" />);
    expect(await screen.findByText("globalPrice.states.pending")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "globalPrice.openLink" })).toHaveAttribute("target", "_blank");
  });

  it("shows only the link when the item is not in any wishlist", async () => {
    server.use(
      http.get(`${API_URL}/catalog-items/i1/global-price`, () =>
        HttpResponse.json({ ...baseGlobal, in_wishlist: false, state: "none", watch_id: null }),
      ),
    );
    wrap(<GlobalPriceCard catalogItemId="i1" />);
    expect(await screen.findByText("globalPrice.notTracked")).toBeInTheDocument();
    expect(screen.queryByTestId("global-price-state")).not.toBeInTheDocument();
  });

  it("shows the browser-verification and error states with their reason", async () => {
    server.use(
      http.get(`${API_URL}/catalog-items/i1/global-price`, () =>
        HttpResponse.json({ ...baseGlobal, state: "verifying", error: "requiere verificación del navegador" }),
      ),
    );
    const { unmount } = wrap(<GlobalPriceCard catalogItemId="i1" />);
    expect(await screen.findByText("globalPrice.states.verifying")).toBeInTheDocument();
    unmount();
    server.use(
      http.get(`${API_URL}/catalog-items/i1/global-price`, () =>
        HttpResponse.json({ ...baseGlobal, state: "error", error: "selector no encontrado" }),
      ),
    );
    wrap(<GlobalPriceCard catalogItemId="i1" />);
    expect(await screen.findByText(/globalPrice.states.error:selector no encontrado/)).toBeInTheDocument();
  });

  it("lists the last value per condition and has no a11y violations", async () => {
    server.use(
      http.get(`${API_URL}/catalog-items/i1/global-price`, () =>
        HttpResponse.json({
          ...baseGlobal,
          state: "ok",
          latest: {
            observed_at: "2026-12-01T10:00:00",
            prices: { loose: 12.34, cib: 30, box_only: 5, graded: null },
            usd_to_ars: 1000,
          },
          history: [
            { date: "2026-11-30", condition: "cib", price: 28 },
            { date: "2026-12-01", condition: "cib", price: 30 },
          ],
        }),
      ),
    );
    const { container } = wrap(<GlobalPriceCard catalogItemId="i1" />);
    const table = await screen.findByRole("table", { name: "globalPrice.title" });
    const rows = within(table).getAllByRole("row").map((r) => r.textContent ?? "");
    expect(rows.some((r) => r.includes("globalPrice.conditions.cib"))).toBe(true);
    expect(rows.some((r) => r.includes("globalPrice.conditions.loose"))).toBe(true);
    expect(rows.some((r) => r.includes("globalPrice.conditions.boxOnly"))).toBe(true);
    expect(rows.some((r) => r.includes("globalPrice.conditions.graded"))).toBe(false);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a tooltip with value, date, currency, condition and source on each chart point", async () => {
    server.use(
      http.get(`${API_URL}/catalog-items/i1/global-price`, () =>
        HttpResponse.json({
          ...baseGlobal,
          state: "ok",
          latest: { observed_at: "2026-12-01T10:00:00", prices: { cib: 30 }, usd_to_ars: 1000 },
          history: [
            { date: "2026-11-30", condition: "cib", price: 28 },
            { date: "2026-12-01", condition: "cib", price: 30 },
          ],
        }),
      ),
    );
    const { container } = wrap(<GlobalPriceCard catalogItemId="i1" />);
    await screen.findByRole("img", { name: "globalPrice.chartTitle" });
    const points = container.querySelectorAll("svg circle");
    expect(points).toHaveLength(2);
    await userEvent.hover(points[1]!.parentElement as Element);
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("01/12/2026");
    expect(tip).toHaveTextContent("globalPrice.conditions.cib");
    expect(tip).toHaveTextContent("PriceCharting");
    expect(tip).toHaveTextContent("USD");
  });
});

const types = [
  { id: "t1", key: "cartridge", name_es: "Cartucho", name_en: "Cartridge", role: "primary", sort_order: 1, is_builtin: true },
  { id: "t2", key: "box", name_es: "Caja", name_en: "Box", role: "packaging", sort_order: 2, is_builtin: true },
  { id: "t3", key: "manual", name_es: "Manual", name_en: "Manual", role: "documentation", sort_order: 3, is_builtin: true },
  { id: "t4", key: "warranty_card", name_es: "Garantía", name_en: "Warranty card", role: "documentation", sort_order: 4, is_builtin: true },
];

describe("CatalogItemPartsEditor", () => {
  function setup() {
    let saved: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API_URL}/part-types`, () => HttpResponse.json(types)),
      http.get(`${API_URL}/catalog-items/i1/components`, () =>
        HttpResponse.json({
          source: "kind_default",
          components: [
            { key: "cartridge", name_es: "Cartucho", name_en: "Cartridge", role: "primary", default: true },
            { key: "box", name_es: "Caja", name_en: "Box", role: "packaging", default: true },
          ],
        }),
      ),
      http.put(`${API_URL}/catalog-items/i1/components`, async ({ request }) => {
        saved = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ source: "item", components: (saved.components as unknown[]) });
      }),
    );
    return { saved: () => saved };
  }

  it("adds a library part, toggles 'included normally' and saves the override", async () => {
    const s = setup();
    const user = userEvent.setup();
    wrap(<CatalogItemPartsEditor itemId="i1" catalogId="c1" />);
    await screen.findByTestId("part-row-box");
    await user.selectOptions(screen.getByLabelText("partsEditor.addFromLibrary"), "warranty_card");
    await user.click(screen.getByRole("button", { name: "partsEditor.add" }));
    expect(await screen.findByTestId("part-row-warranty_card")).toBeInTheDocument();
    await user.click(screen.getByLabelText("partsEditor.defaultOf:parts.names.warranty_card"));
    await user.click(screen.getByRole("button", { name: "partsEditor.save" }));
    await waitFor(() => expect(s.saved()).not.toBeNull());
    const comps = s.saved()?.components as { key: string; role: string; default: boolean }[];
    expect(comps.map((c) => c.key)).toEqual(["cartridge", "box", "warranty_card"]);
    expect(comps.find((c) => c.key === "warranty_card")?.default).toBe(false);
    expect(comps.filter((c) => c.role === "primary")).toHaveLength(1);
  });

  it("reorders with the keyboard-accessible buttons and removes a part", async () => {
    const s = setup();
    const user = userEvent.setup();
    wrap(<CatalogItemPartsEditor itemId="i1" catalogId="c1" />);
    await screen.findByTestId("part-row-box");
    await user.click(screen.getByLabelText("partsEditor.moveUp:parts.names.box"));
    await user.click(screen.getByLabelText("partsEditor.primaryOf:parts.names.box"));
    await user.click(screen.getByRole("button", { name: "partsEditor.save" }));
    await waitFor(() => expect(s.saved()).not.toBeNull());
    const comps = s.saved()?.components as { key: string; role: string }[];
    expect(comps.map((c) => c.key)).toEqual(["box", "cartridge"]);
    expect(comps.find((c) => c.key === "box")?.role).toBe("primary");
    expect(comps.find((c) => c.key === "cartridge")?.role).not.toBe("primary");
  });

  it("has no accessibility violations", async () => {
    setup();
    const { container } = wrap(<CatalogItemPartsEditor itemId="i1" catalogId="c1" />);
    await screen.findByTestId("part-row-box");
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PartTypesCard", () => {
  it("lists the library, protects built-ins and creates a custom type", async () => {
    let created: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API_URL}/part-types`, () => HttpResponse.json(types)),
      http.post(`${API_URL}/part-types`, async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "t9", key: "mapa", name_es: "Mapa", role: "accessory", sort_order: 9, is_builtin: false }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { container } = wrap(<PartTypesCard />);
    expect(await screen.findByText("parts.names.box")).toBeInTheDocument();
    expect(screen.queryByLabelText(/partTypes.deleteOf/)).not.toBeInTheDocument(); // built-ins: no delete
    await user.type(screen.getByLabelText("partTypes.name"), "Mapa");
    await user.click(screen.getByRole("button", { name: "partTypes.add" }));
    await waitFor(() => expect(created).toEqual({ name_es: "Mapa", role: "accessory" }));
    expect(await axe(container)).toHaveNoViolations();
  });
});
