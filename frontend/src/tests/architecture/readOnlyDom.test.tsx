/**
 * DOM-level read-only guard. Renders the main pages as a mocked viewer and fails when any
 * enabled <button>, <a role="button"> or submit input is not on an explicit allowlist
 * (navigation, filters, open/close, view/theme/language switches, sign-out). Unlike the
 * source scan in readOnlyButtons.test.ts it does not depend on how a button is named.
 */
import { render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { http, HttpResponse } from "msw";
import { server } from "../../test/mocks/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { AnnouncementProvider } from "../../hooks/useAnnouncement";
import { ThemeProvider } from "../../theme/ThemeProvider";
import { FxProvider } from "../../hooks/useFx";
import { CollectionsPage } from "../../pages/CollectionsPage";
import { CollectionDetailPage } from "../../pages/CollectionDetailPage";
import { SuppliersPage } from "../../pages/SuppliersPage";
import { WishlistPage } from "../../pages/WishlistPage";
import { WishlistDetailPage } from "../../pages/WishlistDetailPage";
import { AccessoriesPage } from "../../pages/AccessoriesPage";
import { SettingsPage } from "../../pages/SettingsPage";
import { CatalogsPage } from "../../pages/CatalogsPage";
import { CatalogManagementPage } from "../../pages/CatalogManagementPage";
import { LocationsPage } from "../../pages/LocationsPage";
import { MaintenancePage } from "../../pages/MaintenancePage";
import { LoansPage } from "../../pages/LoansPage";
import { TrashPage } from "../../pages/TrashPage";
import { CollectionItemPage } from "../../pages/CollectionItemPage";

vi.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({
    status: "authenticated",
    user: { id: "u", username: "viewer", role: "viewer", isActive: true },
    logout: vi.fn(),
    refresh: vi.fn(),
  }),
}));

const EN = JSON.parse(
  readFileSync(join(__dirname, "..", "..", "..", "public", "locales", "en", "translation.json"), "utf8"),
);
await i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  resources: { en: { translation: EN } },
  interpolation: { escapeValue: false },
});

if (!window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}
if (!("ResizeObserver" in window)) {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, "ResizeObserver", { value: ResizeObserverStub });
  Object.defineProperty(globalThis, "ResizeObserver", { value: ResizeObserverStub });
}

const API = "http://localhost:8000/api";
const NOW = "2024-01-01T00:00:00Z";
const CONSUMABLE = {
  id: "cons-1", name: "AA batteries", category: "batteries", unit: "pcs", quantity: 2,
  min_stock: 4, consumes_on_use: true, expires_on: null, expiry_warn_days: 30,
  expiry_status: "none", days_to_expiry: null, location_id: null, location_path: null,
  notes: null, has_photo: false, is_low: true, is_out: false, created_at: NOW, updated_at: NOW,
};
const HIT = {
  id: "item-1", collection_id: "col-1", collections: [{ id: "col-1", name: "My N64 Collection" }],
  title: "Super Mario 64", edition: null, catalog_id: "catalog-1", catalog_item_id: "cat-item-1",
  catalog_name: "N64", kind: null, platform: "N64", region: null, country: null, year: 1996,
  condition: "excellent", parts_code: null, authenticity: "original", to_complete: false,
  to_improve: false, source: null, tags: [], acquired_at: null, purchase_price: 45,
  purchase_currency: "USD", paid_usd: 45, value_usd: 60, value_source: "paid", change_pct: null,
};
const ITEM = {
  id: "item-1", collection_id: "col-1", catalog_item_id: "cat-item-1", condition: "excellent",
  is_complete: true, notes: null, purchase_price: 45, purchase_currency: "USD", purchase_date: null,
  acquisition_type: "purchase", storage_location: null, supplier_id: null, is_authentic: true,
  authenticity_notes: null, country_of_origin: null, condition_notes: null, custom_fields: null,
  catalog_title: "Super Mario 64", catalog_name: "N64", created_at: NOW, updated_at: NOW,
};
/** Realistic rows so cards, lists and item tabs render their action buttons. */
const DATA_HANDLERS = [
  http.get(`${API}/consumables`, () => HttpResponse.json([CONSUMABLE])),
  http.get(`${API}/consumables/summary`, () =>
    HttpResponse.json({ total: 1, low_count: 1, out_count: 0, expired_count: 0, expiring_count: 0, low: [CONSUMABLE] })),
  http.get(`${API}/consumables/categories`, () =>
    HttpResponse.json({ categories: ["batteries"], counts: { batteries: 1 } })),
  http.get(`${API}/trash`, () =>
    HttpResponse.json([{ entity_type: "collection_item", entity_id: "item-1", label: "Super Mario 64", deleted_at: NOW }])),
  http.get(`${API}/trash/settings`, () => HttpResponse.json({ retention_days: 30 })),
  http.get(`${API}/my-items/search`, () =>
    HttpResponse.json({ items: [HIT], total: 1, page: 1, page_size: 24, pages: 1, sort: "recent", facets: {} })),
  http.get(`${API}/items/:id`, () => HttpResponse.json(ITEM)),
  http.get(`${API}/locations`, () => HttpResponse.json([])),
  http.get(`${API}/wishlist/:id/sightings`, () => HttpResponse.json([])),
];

/** Accessible names (any of the 5 locales) of controls viewers may use. */
const ALLOWED_NAME =
  /^(cancel|cancelar|annuler|abbrechen|close|cerrar|fermer|schlie|fechar|view|ver|voir|ansehen|open|abrir|ouvrir|öffnen|back|volver|retour|zurück|voltar|clear|limpiar|effacer|reset filters|filter|filtr|search|buscar|rechercher|suche|pesquis|sort|ordenar|trier|sortier|ordenar|grid|list|lista|liste|tabla|table|tabelle|cards|tarjetas|cartes|karten|cartões|theme|tema|thème|design|language|idioma|langue|sprache|english|espa|fran|deutsch|portugu|log ?out|cerrar sesión|déconnex|abmeld|sair|sign out|show|mostrar|afficher|anzeigen|hide|ocultar|masquer|ausblenden|ocultar|next|siguiente|suivant|weiter|próxim|previous|anterior|précédent|zurück|more|más|plus|mehr|mais|expand|collapse|today|hoy|aujourd|heute|hoje|export|exportar|exporter|dismiss|descartar|ignorer|verwerfen|dispensar|skip|stock history|retry|reintentar|réessayer|erneut|tentar|manage|light|dark|auto|collections)/i;

/** Extra per-page allowances: the viewer own account form. */
const PAGE_EXTRA: Record<string, RegExp> = { "settings/account": /^(change password|cambiar contraseña|changer le mot de passe|passwort ändern|alterar senha|save|guardar|enregistrer|speichern|salvar)$/i };

function pageUnderTest(path: string, element: React.ReactElement, route = path) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: route, element }], { initialEntries: [path] });
  return render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <AnnouncementProvider>
          <FxProvider>
            <RouterProvider router={router} />
          </FxProvider>
        </AnnouncementProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

function nameOf(el: Element): string {
  const label = el.getAttribute("aria-label") ?? el.getAttribute("title");
  return (label ?? el.textContent ?? "").trim();
}

function enabledWriteCandidates(root: HTMLElement, extra?: RegExp): string[] {
  const selector = 'button, a[role="button"], input[type="submit"]';
  return Array.from(root.querySelectorAll(selector))
    .filter((el) => !el.matches(":disabled") && el.getAttribute("aria-disabled") !== "true")
    .filter((el) => !el.hasAttribute("aria-expanded") && !el.hasAttribute("aria-selected"))
    .filter((el) => !el.hasAttribute("aria-pressed") && el.getAttribute("role") !== "tab")
    .map(nameOf)
    .filter((name) => !ALLOWED_NAME.test(name) && !extra?.test(name));
}

const SETTINGS_TABS = ["general", "account", "catalogs", "data", "extension", "fx"];

const CASES: Array<[string, string, React.ReactElement, string?]> = [
  ["collections", "/collections", <CollectionsPage key="c" />],
  ["collection detail", "/collections/col-1", <CollectionDetailPage key="cd" />, "/collections/:id"],
  ["suppliers", "/suppliers", <SuppliersPage key="s" />],
  ["wishlist", "/wishlist", <WishlistPage key="w" />],
  ["wishlist detail", "/wishlist/wish-1", <WishlistDetailPage key="wd" />, "/wishlist/:id"],
  ["accessories", "/accessories", <AccessoriesPage key="a" />],
  ["catalogs", "/catalogs", <CatalogsPage key="ca" />],
  ["catalog management", "/catalogs/manage", <CatalogManagementPage key="cm" />],
  ["locations", "/locations", <LocationsPage key="l" />],
  ["maintenance", "/maintenance", <MaintenancePage key="m" />],
  ["loans", "/loans", <LoansPage key="lo" />],
  ["trash", "/trash", <TrashPage key="t" />],
  [
    "item page",
    "/collections/col-1/items/item-1",
    <CollectionItemPage key="ip" />,
    "/collections/:collectionId/items/:itemId",
  ],
  ...SETTINGS_TABS.map(
    (tab): [string, string, React.ReactElement, string] => [
      `settings/${tab}`,
      `/settings/${tab}`,
      <SettingsPage key={tab} />,
      "/settings/:tab",
    ],
  ),
];

describe("read-only DOM guard (viewer)", () => {
  beforeEach(() => server.use(...DATA_HANDLERS));
  afterEach(() => vi.clearAllMocks());

  it.each(CASES)("%s leaves no enabled write control", async (name, path, element, route) => {
    const { container } = pageUnderTest(path, element, route);
    await waitFor(() => expect(container.textContent?.length ?? 0).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(container.textContent).not.toMatch(/Unexpected Application Error/);
    expect(enabledWriteCandidates(container, PAGE_EXTRA[name])).toEqual([]);
  });
});
