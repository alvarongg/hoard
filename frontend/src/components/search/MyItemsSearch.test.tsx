import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, useLocation } from "react-router-dom";
import { MyItemsSearch } from "./MyItemsSearch";
import { collectionSearchApi } from "../../services/collectionSearchApi";
import { searchFixture } from "../../test/dashboardFixture";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: { defaultValue?: string }) => o?.defaultValue ?? key,
    i18n: { language: "en" },
  }),
}));

vi.mock("../../services/collectionSearchApi", () => ({
  collectionSearchApi: { search: vi.fn(), addToCollection: vi.fn() },
}));

vi.mock("../../hooks/useCollections", () => ({
  useCollections: () => ({
    data: [
      { id: "c1", name: "Game Boy" },
      { id: "c2", name: "NES" },
    ],
  }),
}));

function Url() {
  return <output data-testid="url">{useLocation().search}</output>;
}

function renderSearch(initial = "/my-items", collectionId?: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initial]}>
        <MyItemsSearch collectionId={collectionId} />
        <Url />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("MyItemsSearch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(collectionSearchApi.search).mockResolvedValue(searchFixture());
    vi.mocked(collectionSearchApi.addToCollection).mockResolvedValue({});
  });

  it("reads the URL state into the API request", async () => {
    renderSearch("/my-items?q=tetris&platform=GB&year_min=1980&sort=value");
    await screen.findByText("Tetris");
    const params = vi.mocked(collectionSearchApi.search).mock.calls[0]![0];
    expect(params.get("q")).toBe("tetris");
    expect(params.getAll("platform")).toEqual(["GB"]);
    expect(params.get("year_min")).toBe("1980");
    expect(params.get("sort")).toBe("value");
  });

  it("writes a ticked facet to the URL and queries again", async () => {
    const user = userEvent.setup();
    renderSearch();
    await screen.findByText("Tetris");
    await user.click(await screen.findByRole("checkbox", { name: /NTSC-U/ }));
    await waitFor(() => expect(screen.getByTestId("url").textContent).toContain("region=NTSC-U"));
    await waitFor(() => {
      const calls = vi.mocked(collectionSearchApi.search).mock.calls;
      const last = calls[calls.length - 1]![0];
      expect(last.getAll("region")).toEqual(["NTSC-U"]);
    });
  });

  it("scopes the request to the collection it is embedded in and hides that facet", async () => {
    renderSearch("/collections/c1", "c1");
    await screen.findByText("Tetris");
    const params = vi.mocked(collectionSearchApi.search).mock.calls[0]![0];
    expect(params.getAll("collection")).toEqual(["c1"]);
    expect(screen.queryByText("mySearch.facet.collection")).not.toBeInTheDocument();
  });

  it("adds a copy to another collection", async () => {
    const user = userEvent.setup();
    renderSearch();
    await screen.findByText("Tetris");
    await user.selectOptions(screen.getByLabelText("mySearch.addToLabel"), "c2");
    await user.click(screen.getByRole("button", { name: "mySearch.addConfirm" }));
    await waitFor(() => expect(collectionSearchApi.addToCollection).toHaveBeenCalledWith("i1", "c2"));
  });

  it("lets the add-to select keep its placeholder width and wrap the button below", async () => {
    renderSearch();
    await screen.findByText("Tetris");
    const select = screen.getByLabelText("mySearch.addToLabel");
    expect(select.className).toContain("min-w-[13rem]");
    expect(select.parentElement?.className).toContain("flex-wrap");
  });

  it("lays the range inputs out in an auto-fit grid so a date never overflows the panel", async () => {
    renderSearch();
    await screen.findByText("Tetris");
    const to = screen.getByLabelText("mySearch.acquiredTo");
    const grid = to.closest("fieldset");
    expect(grid?.className).toContain("grid-cols-[repeat(auto-fit,minmax(min(11rem,100%),1fr))]");
    expect(to.className).toContain("min-w-0");
  });

  it("shows value, paid and change of each hit", async () => {
    renderSearch();
    await screen.findByText("Tetris");
    expect(screen.getByText("+80.0 %")).toBeInTheDocument();
    expect(screen.getByText("$90.00")).toBeInTheDocument();
  });

  it("shows the category path and the offline cover of each hit", async () => {
    const result = searchFixture();
    const hit = result.items[0];
    if (!hit) throw new Error("fixture without hits");
    result.items = [{
      ...hit,
      coverImageUrl: "/uploads/catalog/ab/ab.webp",
      coverFallbackUrl: "https://raw.example/Tetris%20%28World%29.png",
      origin: {
        category: "Videojuegos", subCategory: "Game Boy", catalogId: "cat", catalogName: "Game Boy",
        platform: "GB", region: "NTSC-U", language: null, year: 1989,
      },
    }];
    vi.mocked(collectionSearchApi.search).mockResolvedValue(result);
    renderSearch();
    await screen.findByText("Tetris");
    expect(screen.getByRole("group", { name: "itemOrigin.label" })).toHaveTextContent(
      "Videojuegos › Game Boy",
    );
    expect(screen.getByRole("img", { name: "Tetris" })).toHaveAttribute(
      "src", "/uploads/catalog/ab/ab.webp",
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderSearch();
    await screen.findByText("Tetris");
    expect(await axe(container)).toHaveNoViolations();
  });
});
