import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { http, HttpResponse } from "msw";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { SearchPage } from "./SearchPage";
import { server } from "../test/mocks/server";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        "search.title": "Search",
        "search.results": "Results",
        "search.placeholder": "Search the catalog",
        "search.searchHint": "Type to search",
        "search.clearSearch": "Clear search",
        "search.noResults": "No results found",
        "search.noResultsHint": "Try adjusting your filters",
        "search.enterQuery": "Enter a query to search",
        "r26b.search.start": "Start typing to search",
        "search.clearFilters": "Clear all filters",
        "ui.filtersToggle": `Filters (${opts?.count ?? 0})`,
        "search.searching": "Searching...",
        "search.pagination": "Search results pagination",
        "search.resultsLabel": "Search results",
        "search.degradedMode": "Search is running in degraded mode",
        "search.filters.title": "Filters",
        "search.filters.yearMin": "Year (from)",
        "search.filters.yearMax": "Year (to)",
        "search.filters.manufacturer": "Manufacturer",
        "search.filters.publisher": "Publisher",
        "search.filters.developer": "Developer",
        "search.filters.brand": "Brand",
        "search.resultCount": `${opts?.count ?? 0} results`,
        "search.pageStatus": `Page ${opts?.current ?? 1} of ${opts?.total ?? 1}`,
        "errors.searchFailed": "Search failed",
        "common.previous": "Previous",
        "common.next": "Next",
        "common.all": "All",
        "common.loading": "Loading...",
        "common.clearFilters": "Clear filters",
        "common.retry": "Retry",
      };
      return translations[key] ?? key;
    },
  }),
}));

/** Base URL used by the MSW handlers (matches services/api base). */
const API_URL = "http://localhost:8000/api";

function UrlProbe() {
  return <p data-testid="url">{useLocation().search}</p>;
}

function renderWithProviders(ui: React.ReactElement, url = "/search") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        {ui}
        <UrlProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("SearchPage", () => {
  beforeEach(() => {
    // Default search handler: returns two results in degraded mode.
    server.use(
      http.get(`${API_URL}/search/catalog-items`, () => {
        return HttpResponse.json({
          items: [
            {
              id: "cat-item-1",
              title: "The Legend of Zelda: Ocarina of Time",
              subtitle: "Nintendo 64",
              catalog_id: "catalog-1",
            },
            {
              id: "cat-item-2",
              title: "Super Mario 64",
              subtitle: null,
              catalog_id: "catalog-1",
            },
          ],
          total: 2,
          search_mode: "degraded",
        });
      }),
    );
  });

  it("renders the page heading", () => {
    renderWithProviders(<SearchPage />);
    expect(
      screen.getByRole("heading", { name: "Search", level: 1 }),
    ).toBeInTheDocument();
  });

  it("renders the search input", () => {
    renderWithProviders(<SearchPage />);
    expect(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
    ).toBeInTheDocument();
  });

  it("shows only the start prompt before any query is entered", () => {
    renderWithProviders(<SearchPage />);
    expect(screen.getByText("Start typing to search")).toBeInTheDocument();
    expect(screen.queryByText("Try adjusting your filters")).not.toBeInTheDocument();
    expect(screen.queryByText("No results found")).not.toBeInTheDocument();
  });

  it("shows no-results with a hint and a clear-filters action for a query without matches", async () => {
    server.use(
      http.get(`${API_URL}/search/catalog-items`, () =>
        HttpResponse.json({ items: [], total: 0, search_mode: "full_text" }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />, "/search?q=nothing&brand=Acme");
    expect((await screen.findAllByText("No results found")).length).toBeGreaterThan(0);
    expect(screen.getByText("Try adjusting your filters")).toBeInTheDocument();
    expect(screen.queryByText("Start typing to search")).not.toBeInTheDocument();
    const clear = screen.getAllByRole("button", { name: "Clear all filters" });
    const emptyStateClear = clear[clear.length - 1];
    if (!emptyStateClear) throw new Error("missing clear button");
    await user.click(emptyStateClear);
    // Filters are cleared but the search term is kept.
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent(/^\?q=nothing$/));
  });

  it("reads ?q= and filters from the URL on mount and runs the search", async () => {
    let seen = "";
    server.use(
      http.get(`${API_URL}/search/catalog-items`, ({ request }) => {
        seen = new URL(request.url).search;
        return HttpResponse.json({
          items: [{ id: "z", title: "Zelda from URL", subtitle: null, catalog_id: "c" }],
          total: 1,
          search_mode: "full_text",
        });
      }),
    );
    renderWithProviders(<SearchPage />, "/search?q=zelda&brand=Nintendo");
    expect(screen.getByRole("searchbox")).toHaveValue("zelda");
    expect(await screen.findByText("Zelda from URL")).toBeInTheDocument();
    expect(seen).toContain("zelda");
    expect(seen).toContain("Nintendo");
  });

  it("keeps the URL in sync with the query", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);
    await user.type(screen.getByRole("searchbox"), "mario");
    await waitFor(() => expect(screen.getByTestId("url")).toHaveTextContent("?q=mario"));
  });

  it("collapses the filters behind a Filters (N) toggle on small screens", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />, "/search?brand=Nintendo");
    const toggle = screen.getByRole("button", { name: "Filters (1)" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("exposes the results region with an accessible name", () => {
    renderWithProviders(<SearchPage />);
    expect(
      screen.getByRole("region", { name: "Results" }),
    ).toBeInTheDocument();
  });

  it("does not show the degraded notice when there is no text query", async () => {
    renderWithProviders(<SearchPage />);
    await screen.findByRole("region", { name: "Results" });
    expect(screen.queryByText("Search is running in degraded mode")).not.toBeInTheDocument();
  });

  it("shows the degraded search-mode notice for a text query answered in degraded mode", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);
    await user.type(screen.getByRole("searchbox"), "zelda");
    expect(
      await screen.findByText("Search is running in degraded mode"),
    ).toBeInTheDocument();
  });

  it("shows results after typing a query", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);

    await user.type(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
      "zelda",
    );

    expect(
      await screen.findByText("The Legend of Zelda: Ocarina of Time"),
    ).toBeInTheDocument();
    expect(screen.getByText("Super Mario 64")).toBeInTheDocument();
  });

  it("renders results as an accessible listbox of options", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);

    await user.type(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
      "mario",
    );

    await screen.findByText("Super Mario 64");
    const listbox = screen.getByRole("listbox", { name: "Search results" });
    expect(listbox).toBeInTheDocument();
    expect(within(listbox).getAllByRole("option")).toHaveLength(2);
  });

  it("shows an error state with a retry action when the search fails", async () => {
    server.use(
      http.get(`${API_URL}/search/catalog-items`, () => {
        return HttpResponse.json({ detail: "boom" }, { status: 500 });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);

    await user.type(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
      "zelda",
    );

    expect(await screen.findByText("Search failed")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /retry/i }),
    ).toBeInTheDocument();
  });

  it("keeps interactive controls reachable by keyboard", async () => {
    const user = userEvent.setup();
    renderWithProviders(<SearchPage />);

    await user.tab();
    expect(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
    ).toHaveFocus();
  });

  it("has no accessibility violations in the empty state", async () => {
    const { container } = renderWithProviders(<SearchPage />);
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });

  it("has no accessibility violations with results", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(<SearchPage />);

    await user.type(
      screen.getByRole("searchbox", { name: "Search the catalog" }),
      "zelda",
    );
    await screen.findByText("The Legend of Zelda: Ocarina of Time");

    await waitFor(async () => {
      const results = await axe(container);
      expect(results).toHaveNoViolations();
    });
  });
});
