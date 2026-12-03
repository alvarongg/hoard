import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../types/item";
import { CollectionItemPage } from "./CollectionItemPage";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

const ITEM = {
  id: "i1",
  collectionId: "c1",
  catalogItemId: "ci1",
  catalogTitle: "Zelda",
  condition: "good",
  collectionIds: ["c1"],
} as unknown as CollectionItem;

// Stable references: the page syncs its form state in effects keyed on these objects.
const mutation = { mutate: vi.fn(), isPending: false };
const ITEM_QUERY = { data: ITEM, isLoading: false, error: null, refetch: vi.fn() };
const PARTS_QUERY = { data: { parts: [], summary: null }, isLoading: false };
const ITEM_HOOK = {
  item: ITEM_QUERY,
  parts: PARTS_QUERY,
  update: mutation,
  updateParts: mutation,
  addToCollection: mutation,
  removeFromCollection: mutation,
  remove: mutation,
};
vi.mock("../hooks/useCollectionItems", () => ({ useCollectionItem: () => ITEM_HOOK }));
vi.mock("../hooks/useCollection", () => ({ useCollection: () => ({ data: { name: "N64" } }) }));
vi.mock("../hooks/useCollections", () => ({ useCollections: () => ({ data: [] }) }));
vi.mock("../hooks/useFieldSchemas", () => ({ useFieldSchemas: () => ({ data: [] }) }));
vi.mock("../hooks/useLoans", () => ({
  useItemLoans: () => ({ data: [{ id: "l1", status: "active" }] }),
}));
vi.mock("../hooks/useCollectorWorkflow", () => ({
  useMaintenance: () => ({ data: [{ id: "m1", isDone: false }, { id: "m2", isDone: true }] }),
}));
vi.mock("../components/items/page/ItemHeader", () => ({
  ItemHeader: () => <h1>header</h1>,
}));
vi.mock("../components/items/page/GeneralTab", () => ({ GeneralTab: () => <p>general body</p> }));
vi.mock("../components/items/page/PricesTab", () => ({ PricesTab: () => <p>prices body</p> }));
vi.mock("../components/items/page/HistoryTab", () => ({ HistoryTab: () => <p>history body</p> }));
vi.mock("../components/maintenance/MaintenancePanel", () => ({
  MaintenancePanel: () => <p>maintenance body</p>,
}));
vi.mock("../components/loans/LoanPanel", () => ({ LoanPanel: () => <p>loan body</p> }));

function renderPage(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/collections/:collectionId/items/:itemId" element={<CollectionItemPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

const BASE = "/collections/c1/items/i1";

describe("CollectionItemPage", () => {
  it("opens on the general tab", () => {
    renderPage(BASE);
    expect(screen.getByText("general body")).toBeInTheDocument();
  });

  it.each([
    ["mantenimiento", "maintenance body"],
    ["prestamo", "loan body"],
    ["precios", "prices body"],
    ["historial", "history body"],
  ])("opens ?tab=%s directly", (tab, body) => {
    renderPage(`${BASE}?tab=${tab}`);
    expect(screen.getByText(body)).toBeInTheDocument();
  });

  it("shows pending maintenance tasks and active loans as badges", () => {
    renderPage(BASE);
    expect(screen.getAllByLabelText("itemTabs.count:1")).toHaveLength(2);
  });

  it("switches tab on click", async () => {
    renderPage(BASE);
    await userEvent.click(screen.getByRole("tab", { name: /itemTabs.prices/ }));
    expect(screen.getByText("prices body")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderPage(BASE);
    expect(await axe(container)).toHaveNoViolations();
  });
});
