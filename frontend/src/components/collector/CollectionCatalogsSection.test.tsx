import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { CollectionCatalogsSection } from "./CollectionCatalogsSection";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const catalog = (id: string, subCategoryId: string, name: string) => ({
  id,
  sub_category_id: subCategoryId,
  name,
  is_active: true,
});

function serve(collectionType: string) {
  server.use(
    http.get(`${API_URL}/collections/col-1`, () =>
      HttpResponse.json({
        id: "col-1",
        name: "Famicom",
        collection_type: collectionType,
        restricted_to_sub_category_id: collectionType === "single_category" ? "fds" : null,
        sub_category_ids: collectionType === "single_category" ? ["fds"] : [],
      }),
    ),
    http.get(`${API_URL}/collections/col-1/catalogs`, () => HttpResponse.json([])),
    http.get(`${API_URL}/catalogs`, () =>
      HttpResponse.json([catalog("c-fds", "fds", "FDS games"), catalog("c-snes", "snes", "SNES games")]),
    ),
  );
}

function renderSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <CollectionCatalogsSection collectionId="col-1" />
    </QueryClientProvider>,
  );
}

const picker = () => screen.getByLabelText("collector.collectionCatalogs.associate");

describe("CollectionCatalogsSection", () => {
  beforeEach(() => serve("single_category"));

  it("offers every unlinked catalog to a single-category collection too", async () => {
    renderSection();
    await waitFor(() =>
      expect(within(picker()).getByRole("option", { name: "FDS games" })).toBeInTheDocument(),
    );
    expect(within(picker()).getByRole("option", { name: "SNES games" })).toBeInTheDocument();
  });

  it("offers every catalog to a mixed collection", async () => {
    serve("mixed");
    renderSection();
    await waitFor(() =>
      expect(within(picker()).getByRole("option", { name: "SNES games" })).toBeInTheDocument(),
    );
  });

  it("shows the backend rejection in words", async () => {
    server.use(
      http.post(`${API_URL}/collections/col-1/catalogs`, () =>
        HttpResponse.json(
          {
            detail:
              "Este ítem es de otra categoría (Libros). Esta colección es de una sola " +
              "categoría (Videojuegos). Cambiá el tipo de la colección a multi-categoría.",
          },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    const { container } = renderSection();
    await waitFor(() =>
      expect(within(picker()).getByRole("option", { name: "FDS games" })).toBeInTheDocument(),
    );
    await user.selectOptions(picker(), "c-fds");
    await user.click(screen.getByRole("button", { name: "collector.collectionCatalogs.add" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "errors.api.itemOtherCategory",
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
