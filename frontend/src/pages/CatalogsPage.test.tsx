import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { CatalogsPage } from "./CatalogsPage";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => {
      const translations: Record<string, string> = {
        "catalogs.title": "Catalogs",
        "catalogs.empty": "No catalogs yet",
        "catalogs.search": "Search items...",
        "common.search": "Search",
        "common.noResults": "No results found",
        "errors.loadFailed": "Failed to load data",
        "common.retry": "Retry",
        "ui.loading": "Loading",
        "ui.emptyTitle": "Nothing here yet",
        "ui.emptyDescription": "Get started",
        "collections.itemCount": `${opts?.count ?? 0} items`,
      };
      return translations[key] ?? key;
    },
  }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CatalogsPage", () => {
  it("renders page heading", () => {
    renderWithProviders(<CatalogsPage />);
    expect(
      screen.getByRole("heading", { name: "Catalogs" }),
    ).toBeInTheDocument();
  });

  it("renders search input", async () => {
    renderWithProviders(<CatalogsPage />);
    expect(await screen.findByLabelText("Search")).toBeInTheDocument();
  });

  it("renders catalog list after loading", async () => {
    renderWithProviders(<CatalogsPage />);
    expect(
      await screen.findByText("N64 Games Catalog"),
    ).toBeInTheDocument();
  });

  it("lists items from all catalogs as a photo grid", async () => {
    renderWithProviders(<CatalogsPage />);
    expect(
      await screen.findByText("The Legend of Zelda: Ocarina of Time"),
    ).toBeInTheDocument();
    expect(screen.getByText("Super Mario 64")).toBeInTheDocument();
    const img = screen.getAllByRole("img")[0];
    expect(img).toHaveAttribute("src", "/uploads/catalog/ab/abcd.webp");
  });

  it("filters results by the search text across catalogs", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CatalogsPage />);
    await screen.findByText("Super Mario 64");
    await user.type(screen.getByLabelText("Search"), "mario");
    await waitFor(() =>
      expect(
        screen.queryByText("The Legend of Zelda: Ocarina of Time"),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Super Mario 64")).toBeInTheDocument();
  });

  it("shows facet filters with counts, including kind and year", async () => {
    renderWithProviders(<CatalogsPage />);
    const kind = await screen.findByTestId("facet-kind");
    expect(within(kind).getByLabelText(/catalogUx.kinds.videogame/)).toBeInTheDocument();
    expect(within(kind).getByText("2")).toBeInTheDocument();
    expect(screen.getByTestId("facet-brand")).toBeInTheDocument();
    expect(screen.getByLabelText("catalogUx.filters.yearFrom")).toBeInTheDocument();
  });

  it("shows region and country together until a single kind is chosen", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CatalogsPage />);
    await screen.findByTestId("facet-region");
    expect(screen.getByTestId("facet-country")).toBeInTheDocument();
    await user.click(screen.getByLabelText(/catalogUx.kinds.videogame/));
    await waitFor(() => expect(screen.queryByTestId("facet-country")).not.toBeInTheDocument());
    expect(screen.getByTestId("facet-region")).toBeInTheDocument();
    expect(screen.getByTestId("facet-platform")).toBeInTheDocument();
  });

  it("links every result to the item page", async () => {
    renderWithProviders(<CatalogsPage />);
    const link = (await screen.findByText("Super Mario 64")).closest("a");
    expect(link).toHaveAttribute("href", "/catalogs/catalog-1/items/cat-item-2");
  });

  it("lists the catalogs as shortcuts with their item count", async () => {
    renderWithProviders(<CatalogsPage />);
    expect(await screen.findByRole("link", { name: "N64 Games Catalog" })).toHaveTextContent(
      "296",
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderWithProviders(<CatalogsPage />);
    await screen.findByText("Super Mario 64");
    const results = await axe(container);
    expect(results).toHaveNoViolations();
  });
});
