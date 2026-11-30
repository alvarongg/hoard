import { render, screen, within } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { CatalogDetailPage } from "./CatalogDetailPage";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const translations: Record<string, string> = {
        "catalogs.detail": "Catalog Detail",
        "catalogs.items": "Catalog Items",
        "navigation.catalogs": "Catalogs",
        "items.empty": "No items yet",
        "errors.loadFailed": "Failed to load data",
        "errors.notFound": "Resource not found",
        "common.retry": "Retry",
        "ui.loading": "Loading",
        "ui.emptyTitle": "Nothing here yet",
        "ui.emptyDescription": "Get started",
      };
      return translations[key] ?? key;
    },
  }),
}));

function renderWithRoute(catalogId: string, search = "") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/catalogs/${catalogId}${search}`]}>
        <Routes>
          <Route
            path="/catalogs/:id"
            element={<CatalogDetailPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CatalogDetailPage", () => {
  it("renders catalog name after loading", async () => {
    renderWithRoute("catalog-1");
    expect(
      await screen.findByRole("heading", { name: "N64 Games Catalog" }),
    ).toBeInTheDocument();
  });

  it("renders catalog description", async () => {
    renderWithRoute("catalog-1");
    expect(await screen.findByText("All N64 games")).toBeInTheDocument();
  });

  it("renders catalog items section heading", async () => {
    renderWithRoute("catalog-1");
    expect(
      await screen.findByText("Catalog Items"),
    ).toBeInTheDocument();
  });

  it("renders catalog item titles", async () => {
    renderWithRoute("catalog-1");
    expect(
      await screen.findByText("The Legend of Zelda: Ocarina of Time"),
    ).toBeInTheDocument();
  });

  it("renders a breadcrumb back to the catalogs", async () => {
    renderWithRoute("catalog-1");
    await screen.findByRole("heading", { name: "N64 Games Catalog" });
    const nav = screen.getByRole("navigation", { name: "catalogUx.breadcrumb" });
    expect(within(nav).getByRole("link", { name: "Catalogs" })).toHaveAttribute("href", "/catalogs");
    expect(within(nav).getByText("N64 Games Catalog")).toHaveAttribute("aria-current", "page");
  });

  it("uses the in-catalog filters (platform, variation, genre, year)", async () => {
    renderWithRoute("catalog-1");
    await screen.findByText("The Legend of Zelda: Ocarina of Time");
    for (const f of ["platform", "region", "variation", "genre"]) {
      expect(screen.getByTestId(`facet-${f}`)).toBeInTheDocument();
    }
    expect(screen.getByLabelText(/catalogUx.filters.unlicensed/)).toBeInTheDocument();
    expect(screen.queryByTestId("facet-kind")).not.toBeInTheDocument();
  });

  it("reads the page from the URL (pagination state lives in the query string)", async () => {
    renderWithRoute("catalog-1", "?page=2");
    await screen.findByRole("heading", { name: "N64 Games Catalog" });
    expect(await screen.findByText("catalogUx.resultsCount")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderWithRoute("catalog-1");
    await screen.findByRole("heading", { name: "N64 Games Catalog" });
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
