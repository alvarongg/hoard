import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CatalogItemDetailPage } from "./CatalogItemDetailPage";

let role: "admin" | "user" = "admin";
vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ user: { role, username: "x" }, status: "authenticated" }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.defaultValue ? String(opts.defaultValue) : key,
  }),
}));

function ListProbe() {
  const loc = useLocation();
  return <p data-testid="list-url">{`${loc.pathname}${loc.search}`}</p>;
}

function renderItem(from?: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter
        initialEntries={[
          { pathname: "/catalogs/catalog-1/items/cat-item-1", state: from ? { from } : undefined },
        ]}
      >
        <Routes>
          <Route path="/catalogs/:catalogId/items/:itemId" element={<CatalogItemDetailPage />} />
          <Route path="/catalogs" element={<ListProbe />} />
          <Route path="/catalogs/:id" element={<ListProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CatalogItemDetailPage", () => {
  beforeEach(() => {
    role = "admin";
  });

  it("shows the breadcrumb Catálogos › catálogo › ítem", async () => {
    renderItem();
    const nav = await screen.findByRole("navigation", { name: "catalogUx.breadcrumb" });
    await within(nav).findByText("N64 Games Catalog");
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/catalogs", "/catalogs/catalog-1"]);
    expect(within(nav).getByText("The Legend of Zelda: Ocarina of Time")).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("back returns to the list URL with its search, filters and page", async () => {
    const user = userEvent.setup();
    renderItem("/catalogs?q=zelda&kind=videogame&ymin=1990&page=3");
    await screen.findByRole("heading", { name: "The Legend of Zelda: Ocarina of Time" });
    await user.click(screen.getAllByRole("button", { name: /catalogUx.backToResults/ })[0]!);
    expect(await screen.findByTestId("list-url")).toHaveTextContent(
      "/catalogs?q=zelda&kind=videogame&ymin=1990&page=3",
    );
  });

  it("back falls back to the catalog when there is no origin", async () => {
    const user = userEvent.setup();
    renderItem();
    await screen.findByRole("heading", { name: "The Legend of Zelda: Ocarina of Time" });
    await user.click(screen.getAllByRole("button", { name: /catalogUx.backToResults/ })[0]!);
    expect(await screen.findByTestId("list-url")).toHaveTextContent("/catalogs/catalog-1");
  });

  it("lists the other editions linking to each one", async () => {
    renderItem();
    const section = await screen.findByRole("region", { name: "catalogUx.variants.title" });
    const link = within(section).getByRole("link", { name: /Zelda \(PAL\)/ });
    expect(link).toHaveAttribute("href", "/catalogs/catalog-1/items/cat-item-9");
    expect(within(section).queryByText("The Legend of Zelda: Ocarina of Time")).toBeNull();
  });

  it("prefers the offline copy of the photos", async () => {
    renderItem();
    await screen.findByRole("heading", { name: "The Legend of Zelda: Ocarina of Time" });
    const main = await screen.findAllByRole("img", { name: "The Legend of Zelda: Ocarina of Time" });
    expect(main[0]).toHaveAttribute("src", "/uploads/catalog/aa/a.webp");
  });

  it("admin sees the photo editor with camera-capable multi upload", async () => {
    renderItem();
    const input = await screen.findByLabelText("catalogUx.photos.upload");
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "image/*");
    expect(input).toHaveAttribute("capture", "environment");
    expect(input).toHaveAttribute("multiple");
    expect(screen.getByRole("button", { name: "catalogItemEdit.edit" })).toBeInTheDocument();
  });

  it("non-admin gets a read-only page", async () => {
    role = "user";
    renderItem();
    await screen.findByRole("heading", { name: "The Legend of Zelda: Ocarina of Time" });
    expect(screen.queryByLabelText("catalogUx.photos.upload")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "catalogItemEdit.edit" })).not.toBeInTheDocument();
  });

  it("reorders photos: make primary sends the new order", async () => {
    const user = userEvent.setup();
    renderItem();
    const editor = await screen.findByRole("region", { name: "catalogUx.photos.manage" });
    const makePrimary = within(editor).getAllByRole("button", { name: "catalogUx.photos.makePrimary" });
    expect(makePrimary[0]).toBeDisabled();
    await user.click(makePrimary[1]!);
    await waitFor(() =>
      expect(within(editor).getByText("catalogUx.photos.saved")).toBeInTheDocument(),
    );
  });

  it("deletes a photo", async () => {
    const user = userEvent.setup();
    renderItem();
    const editor = await screen.findByRole("region", { name: "catalogUx.photos.manage" });
    await user.click(within(editor).getByRole("button", { name: "catalogUx.photos.remove 2" }));
    await waitFor(() =>
      expect(within(editor).getByText("catalogUx.photos.saved")).toBeInTheDocument(),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderItem("/catalogs");
    await screen.findByRole("region", { name: "catalogUx.variants.title" });
    expect(await axe(container)).toHaveNoViolations();
  });
});
