import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

const mockPending = vi.fn();
const completeMutate = vi.fn();
const resolveMutate = vi.fn();
let role = "admin";

vi.mock("../hooks/useCollectorWorkflow", () => ({
  usePending: () => mockPending(),
}));
vi.mock("../hooks/usePendingCompletion", () => ({
  usePendingCompletion: () => ({ mutate: completeMutate, isPending: false, error: null }),
}));
vi.mock("../hooks/useAuth", () => ({
  useAuth: () => ({ user: { role } }),
}));

import { PendingPage } from "./PendingPage";

const catalogItemPending = {
  id: "p1",
  entityType: "catalog_item",
  entityId: "ci1",
  missingFields: ["region", "release_date"],
  status: "open",
  createdAt: "2026-01-01T00:00:00Z",
  entity: {
    exists: true,
    title: "Zelda",
    catalogId: "cat1",
    catalogName: "Famicom Games",
    subCategoryName: "Famicom",
    collectionId: "col1",
    collectionName: "Mi Famicom",
    collectionItemId: "own1",
    currentValues: { region: null, releaseDate: null },
  },
};

function setup(data: unknown[]) {
  mockPending.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    resolve: { mutate: resolveMutate, isPending: false, error: null },
  });
  return render(
    <MemoryRouter>
      <PendingPage />
    </MemoryRouter>,
  );
}

describe("PendingPage", () => {
  beforeEach(() => {
    role = "admin";
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = vi.fn();
  });

  it("shows empty state when no pending", () => {
    setup([]);
    expect(screen.getByText("pending.empty")).toBeInTheDocument();
  });

  it("names the item and links to its sheet focused on the first missing field", () => {
    setup([catalogItemPending]);
    const link = screen.getByRole("link", { name: "Zelda" });
    expect(link).toHaveAttribute("href", "/catalogs/cat1/items/ci1?focus=region");
    expect(screen.getAllByText("Mi Famicom").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "pending.openOwned" })).toHaveAttribute(
      "href",
      "/collections/col1/items/own1?tab=general",
    );
  });

  it("opens a form with only the missing fields and saves them", async () => {
    setup([catalogItemPending]);
    await userEvent.click(screen.getByRole("button", { name: "pending.complete" }));
    const region = screen.getByLabelText("pending.field.region");
    await userEvent.type(region, "PAL");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(completeMutate).toHaveBeenCalledWith(
      { pending: catalogItemPending, values: { region: "PAL", release_date: "" } },
      expect.anything(),
    );
    expect(screen.queryByLabelText("pending.field.manufacturer")).not.toBeInTheDocument();
  });

  it("asks for confirmation before marking done without data", async () => {
    setup([catalogItemPending]);
    await userEvent.click(screen.getByRole("button", { name: "pending.complete" }));
    await userEvent.click(screen.getByRole("button", { name: "pending.skip" }));
    expect(resolveMutate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "pending.skipConfirm" }));
    expect(resolveMutate).toHaveBeenCalledWith(
      { id: "p1", completedFields: ["region", "release_date"] },
      expect.anything(),
    );
  });

  it("lets a viewer open the item but not complete it", () => {
    role = "viewer";
    setup([catalogItemPending]);
    expect(screen.getByRole("button", { name: "pending.complete" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "pending.openItem" })).toBeInTheDocument();
  });

  it("filters by missing field", async () => {
    setup([
      catalogItemPending,
      { ...catalogItemPending, id: "p2", entityId: "ci2", missingFields: ["publisher"],
        entity: { ...catalogItemPending.entity, title: "Mario" } },
    ]);
    await userEvent.selectOptions(screen.getByLabelText("pending.filterField"), "publisher");
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Zelda" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: "Mario" })).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = setup([catalogItemPending]);
    expect(await axe(container)).toHaveNoViolations();
  });
});
