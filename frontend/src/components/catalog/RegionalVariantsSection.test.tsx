import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { RegionalVariantsSection } from "./RegionalVariantsSection";
import { catalogSearchApi } from "../../services/catalogSearchApi";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

vi.mock("../../services/catalogSearchApi", () => ({
  catalogSearchApi: { regionalVariants: vi.fn() },
}));

const variant = (id: string, region: string, language: string | null, current = false) => ({
  id, isCurrent: current, title: "Zelda", region, country: null, language,
  releaseDate: null, barcode: null, sku: null, publisher: null,
  coverImageUrl: null, pricechartingUrl: null,
});

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RegionalVariantsSection itemId="a" catalogId="c1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("RegionalVariantsSection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists each variant as a link to its own item and compares differing fields", async () => {
    vi.mocked(catalogSearchApi.regionalVariants).mockResolvedValue({
      variants: [variant("a", "NA", null, true), variant("b", "JP", "Ja")],
      differingFields: ["region", "language"],
    });
    renderSection();
    const link = await screen.findByRole("link", { name: "JP · Ja" });
    expect(link).toHaveAttribute("href", "/catalogs/c1/items/b");
    expect(screen.getByRole("link", { name: "NA" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("columnheader", { name: "catalogUx.regional.fields.language" }))
      .toBeInTheDocument();
  });

  it("renders nothing for a single variant", async () => {
    vi.mocked(catalogSearchApi.regionalVariants).mockResolvedValue({
      variants: [variant("a", "NA", null, true)], differingFields: [],
    });
    const { container } = renderSection();
    await vi.waitFor(() => expect(catalogSearchApi.regionalVariants).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    vi.mocked(catalogSearchApi.regionalVariants).mockResolvedValue({
      variants: [variant("a", "NA", null, true), variant("b", "JP", "Ja")],
      differingFields: ["region"],
    });
    const { container } = renderSection();
    await screen.findByRole("table");
    expect(await axe(container)).toHaveNoViolations();
  });
});
