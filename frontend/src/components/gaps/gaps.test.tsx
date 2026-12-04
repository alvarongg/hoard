import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { CatalogCompletenessCard } from "./CatalogCompletenessCard";
import { MissingItemsList } from "./MissingItemsList";
import { gapsApi } from "../../services/gapsApi";
import { wishlistApi } from "../../services/wishlistApi";
import type { GapsCatalog, MissingPage } from "../../types/gaps";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) =>
      o ? `${key}${JSON.stringify(o)}` : key,
  }),
}));
vi.mock("../../services/gapsApi", () => ({ gapsApi: { overview: vi.fn(), missing: vi.fn() } }));
vi.mock("../../services/wishlistApi", () => ({ wishlistApi: { create: vi.fn() } }));

const catalog: GapsCatalog = {
  catalogId: "c1", name: "NES", kind: "game", platform: "NES", total: 3, owned: 1,
  missing: 2, percent: 33.3, estimatedCostUsd: 42.5, pricedMissing: 2, wishlisted: 0,
};

const page: MissingPage = {
  total: 2, skip: 0, limit: 48, estimatedCostUsd: 42.5,
  items: [
    { id: "i1", title: "Metroid", region: null, releaseYear: 1986, coverUrl: null,
      priceUsd: 30, inWishlist: false, wishlistItemId: null, priority: null },
    { id: "i2", title: "Kid Icarus", region: null, releaseYear: 1986, coverUrl: null,
      priceUsd: null, inWishlist: true, wishlistItemId: "w1", priority: 4 },
  ],
};

function renderList() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <MissingItemsList collectionId="col" catalogId="c1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CatalogCompletenessCard", () => {
  it("shows a progressbar with the rounded percentage and selects on click", async () => {
    const onSelect = vi.fn();
    render(<ul><CatalogCompletenessCard catalog={catalog} selected={false} onSelect={onSelect} /></ul>);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
    await userEvent.click(screen.getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith("c1");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ul><CatalogCompletenessCard catalog={catalog} selected onSelect={vi.fn()} /></ul>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("MissingItemsList", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(gapsApi.missing).mockResolvedValue(page);
    vi.mocked(wishlistApi.create).mockResolvedValue({} as never);
  });

  it("lists missing items and flags the ones already wished", async () => {
    renderList();
    expect(await screen.findByText("Metroid")).toBeInTheDocument();
    expect(screen.getByText(/gaps.inWishlist/)).toBeInTheDocument();
    expect(screen.getByText("gaps.noPrice")).toBeInTheDocument();
  });

  it("keeps a single shrinkable grid column on narrow screens", async () => {
    renderList();
    await screen.findByText("Metroid");
    const grid = screen.getAllByRole("list")[0]!;
    expect(grid.className).toContain("grid-cols-[minmax(0,1fr)]");
    expect(screen.getAllByRole("listitem")[0]!.className).toContain("min-w-0");
  });

  it("adds a missing item to the wishlist of the collection", async () => {
    renderList();
    await userEvent.click(await screen.findByRole("button", { name: /gaps.addToWishlistLabel/ }));
    await waitFor(() =>
      expect(wishlistApi.create).toHaveBeenCalledWith({ collectionId: "col", catalogItemId: "i1" }),
    );
  });

  it("requests the chosen sort from the API", async () => {
    renderList();
    await screen.findByText("Metroid");
    await userEvent.selectOptions(screen.getByLabelText("catalogUx.sort.label"), "price_desc");
    await waitFor(() =>
      expect(vi.mocked(gapsApi.missing).mock.calls.slice(-1)[0]?.[2]).toMatchObject({ sort: "price_desc" }),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderList();
    await screen.findByText("Metroid");
    expect(await axe(container)).toHaveNoViolations();
  });
});
