import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VariantsOverview } from "./VariantsOverview";
import { catalogSearchApi } from "../../services/catalogSearchApi";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

vi.mock("../../services/catalogSearchApi", () => ({
  catalogSearchApi: { regionalVariants: vi.fn(), variants: vi.fn() },
}));

const reg = (id: string, region: string, over: Record<string, unknown> = {}) => ({
  id, isCurrent: id === "a", title: "Dino", region, country: null, language: null,
  releaseDate: null, barcode: null, sku: null, publisher: null,
  coverImageUrl: null, pricechartingUrl: null, ...over,
});
const card = (id: string, region: string, over: Record<string, unknown> = {}) => ({
  id, title: "Dino", subtitle: null, catalogId: "c1", catalogName: "PS", kind: null, brand: null,
  platform: null, region, country: null, language: null, variation: null, releaseYear: null,
  coverUrl: null, coverLocalUrl: null, imageCount: 0, ...over,
});

function setup(regional: unknown[], related: unknown[]) {
  vi.mocked(catalogSearchApi.regionalVariants).mockResolvedValue({
    variants: regional, differingFields: [],
  } as never);
  vi.mocked(catalogSearchApi.variants).mockResolvedValue(related as never);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter><VariantsOverview itemId="a" catalogId="c1" /></MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("VariantsOverview", () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts each item once across both sources and shows ×N chips", async () => {
    setup(
      [reg("a", "PAL"), reg("b", "PAL"), reg("c", "NA")],
      [card("b", "PAL"), card("c", "NA"), card("d", "NA"), card("e", "JP")],
    );
    expect(await screen.findByText(/"count":5/)).toBeInTheDocument();
    const chips = screen.getByRole("list", { name: "catalogUx.regional.title" });
    expect(within(chips).getByRole("link", { name: /PAL/ })).toHaveTextContent("×2");
    expect(within(chips).getByRole("link", { name: /NA/ })).toHaveTextContent("×2");
  });

  it("renders a comparison table with code, year and a link per group", async () => {
    setup(
      [reg("a", "PAL"), reg("b", "JP", { barcode: "4974365", releaseDate: "2000-07-20" })],
      [],
    );
    const table = await screen.findByRole("table");
    expect(within(table).getByText("4974365")).toBeInTheDocument();
    expect(within(table).getByText("2000")).toBeInTheDocument();
    expect(within(table).getAllByRole("link")).toHaveLength(1);
  });

  it("uses the cover of the first variant that has one in grouped cards", async () => {
    setup(
      [reg("a", "JP")],
      [card("p1", "PAL"), card("p2", "PAL", { coverUrl: "http://x/p2.jpg" }), card("a", "JP")],
    );
    const section = await screen.findByRole("region", { name: "catalogUx.variants.title" });
    expect(within(section).getByRole("img", { name: "Dino" })).toHaveAttribute("src", "http://x/p2.jpg");
    expect(within(section).getByText("×2")).toBeInTheDocument();
  });

  it("renders nothing when there is a single variant", async () => {
    const { container } = setup([reg("a", "PAL")], []);
    await vi.waitFor(() => expect(catalogSearchApi.regionalVariants).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = setup([reg("a", "PAL"), reg("b", "JP")], [card("b", "JP")]);
    await screen.findByRole("table");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("omits fully empty columns instead of filling them with dashes", async () => {
    setup([reg("a", "PAL"), reg("b", "JP"), reg("c", "NA")], []);
    const table = await screen.findByRole("table");
    const headers = within(table).getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).not.toContain("catalogUx.regional.fields.language");
    expect(headers).not.toContain("catalogUx.regional.fields.releaseDate");
    expect(headers).not.toContain("r26a.variants.code");
    expect(within(table).queryByText("—")).toBeNull();
  });

  it("keeps a column with data and dashes only in isolated cells", async () => {
    setup([reg("a", "PAL"), reg("b", "JP", { barcode: "4974365" })], []);
    const table = await screen.findByRole("table");
    expect(within(table).getByText("r26a.variants.code")).toBeInTheDocument();
    expect(within(table).getAllByText("—")).toHaveLength(1);
  });
});
