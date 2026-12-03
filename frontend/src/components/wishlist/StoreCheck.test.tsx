import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { StoreCheck } from "./StoreCheck";
import { collectionSearchApi } from "../../services/collectionSearchApi";
import type { WishlistItem } from "../../types/wishlist";
import type { SearchHit, SearchResult } from "../../types/dashboard";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) =>
      o ? `${key}${Object.values(o).filter((v) => typeof v === "string" || typeof v === "number").join("|")}` : key,
  }),
}));

const wishlistItems: WishlistItem[] = [
  {
    id: "w1",
    catalogTitle: "Zelda Wish",
    origin: { platform: "Switch", region: "PAL" },
    lowestSighting: { price: 20, currency: "USD" },
  } as WishlistItem,
];
vi.mock("../../hooks/useWishlist", () => ({
  useWishlist: () => ({ data: wishlistItems, isLoading: false }),
}));

const ownedHit = {
  id: "h1",
  collectionId: "c1",
  title: "Mario Owned",
  condition: "mint",
  collections: [{ id: "c1", name: "Switch games" }],
} as SearchHit;

function renderCheck() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StoreCheck />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function result(items: SearchHit[]): SearchResult {
  return { items, total: items.length, page: 1, pageSize: 24, pages: 1, sort: "recent", facets: {} } as unknown as SearchResult;
}

describe("StoreCheck", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("shows the hint and no verdict before two characters", async () => {
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "z");
    expect(screen.getByText("storeCheck.hint")).toBeInTheDocument();
    expect(screen.queryByText(/storeCheck.verdict/)).not.toBeInTheDocument();
  });

  it("answers owned with the collection when a copy exists", async () => {
    vi.spyOn(collectionSearchApi, "search").mockResolvedValue(result([ownedHit]));
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "mario");
    expect(await screen.findByText("storeCheck.verdict.owned")).toBeInTheDocument();
    expect(screen.getByText(/Switch games/)).toBeInTheDocument();
  });

  it("answers wanted with the lowest sighted price", async () => {
    vi.spyOn(collectionSearchApi, "search").mockResolvedValue(result([]));
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "zelda");
    expect(await screen.findByText("storeCheck.verdict.wanted")).toBeInTheDocument();
    expect(screen.getByText(/20/)).toBeInTheDocument();
  });

  it("matches the wishlist by region", async () => {
    vi.spyOn(collectionSearchApi, "search").mockResolvedValue(result([]));
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "pal");
    expect(await screen.findByText("storeCheck.verdict.wanted")).toBeInTheDocument();
  });

  it("answers none when nothing matches", async () => {
    vi.spyOn(collectionSearchApi, "search").mockResolvedValue(result([]));
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "nothing here");
    expect(await screen.findByText("storeCheck.verdict.none")).toBeInTheDocument();
  });

  it("never claims none when the owned search fails", async () => {
    vi.spyOn(collectionSearchApi, "search").mockRejectedValue(new Error("offline"));
    renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "nothing here");
    expect(await screen.findByText("storeCheck.verdict.unknown")).toBeInTheDocument();
    expect(screen.queryByText("storeCheck.verdict.none")).not.toBeInTheDocument();
  });

  it("clears the field with the clear button and links to the scanner", async () => {
    renderCheck();
    const input = screen.getByRole("searchbox");
    await userEvent.type(input, "ab");
    await userEvent.click(screen.getByRole("button", { name: "storeCheck.clear" }));
    expect(input).toHaveValue("");
    expect(screen.getByRole("link", { name: "storeCheck.scan" })).toHaveAttribute("href", "/scan");
  });

  it("has no accessibility violations", async () => {
    vi.spyOn(collectionSearchApi, "search").mockResolvedValue(result([ownedHit]));
    const { container } = renderCheck();
    await userEvent.type(screen.getByRole("searchbox"), "mario");
    await screen.findByText("storeCheck.verdict.owned");
    expect(await axe(container)).toHaveNoViolations();
  });
});
