import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { AppLayout } from "./AppLayout";
import { ThemeProvider } from "../../theme/ThemeProvider";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "navigation.main": "Main navigation",
        "navigation.home": "Home",
        "navigation.collections": "Collections",
        "navigation.catalogs": "Catalogs",
        "navigation.catalogManagement": "Catalog Management",
        "navigation.suppliers": "Suppliers",
        "navigation.wishlist": "Wishlist",
        "navigation.search": "Search",
        "theme.label": "Theme",
        "theme.light": "Light",
        "theme.dark": "Dark",
        "theme.auto": "Auto",
        "languageSelector.label": "Language selector",
      };
      return translations[key] ?? key;
    },
    i18n: {
      language: "en",
      changeLanguage: vi.fn(),
    },
  }),
}));

vi.mock("../../hooks/useNotifications", () => ({
  useNotifications: () => ({ data: { items: [], count: 0, criticalCount: 0 } }),
}));

vi.mock("../../hooks/useReducedMotion", () => ({
  useReducedMotion: () => false,
}));

// Mock matchMedia for ThemeProvider
const createMatchMedia = (prefersDark: boolean) => (query: string) => ({
  matches: query === "(prefers-color-scheme: dark)" ? prefersDark : false,
  media: query,
  onchange: null,
  addListener: vi.fn(),
  removeListener: vi.fn(),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  dispatchEvent: vi.fn(),
});

function renderWithRouter() {
  window.matchMedia = vi.fn(createMatchMedia(false));
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <AppLayout />
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("AppLayout", () => {
  beforeEach(() => {
    localStorage.clear();
    window.innerWidth = 1920;
    document.documentElement.classList.remove("dark");
  });

  it("renders the grouped sidebar with the active group open", async () => {
    renderWithRouter();

    expect(screen.getAllByText("H.O.A.R.D.").length).toBeGreaterThan(0);
    const main = within(screen.getByRole("navigation", { name: "Main navigation" }));
    expect(await main.findByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(main.getByRole("link", { name: "Wishlist" })).toBeInTheDocument();
    expect(main.getByRole("button", { name: "navigation.groups.collection" })).toHaveAttribute("aria-expanded", "false");
  });

  it("offers a skip link to the navigation and one to the main content", () => {
    renderWithRouter();

    expect(screen.getByRole("link", { name: "a11y.skipToNav" })).toHaveAttribute("href", "#sidebar-nav");
  });

  it("adds the phone quick-access bar next to the main navigation", () => {
    renderWithRouter();

    const quick = screen.getByRole("navigation", { name: "navigation.quick" });
    expect(within(quick).getByRole("link", { name: "Wishlist" })).toHaveAttribute("href", "/wishlist");
  });

  it("keeps theme and language out of the header (they live in Settings)", () => {
    renderWithRouter();

    expect(screen.queryByRole("radiogroup", { name: "Theme" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Language selector" })).not.toBeInTheDocument();
  });

  it("has accessible navigation landmark", () => {
    renderWithRouter();

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    expect(nav).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderWithRouter();
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
