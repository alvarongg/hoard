import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CopiesComparison as Comparison } from "../../types/itemCopies";
import { CopiesComparison } from "./CopiesComparison";

const mocks = vi.hoisted(() => ({ compare: vi.fn(), update: vi.fn(), updateParts: vi.fn() }));
vi.mock("../../services/itemCopiesApi", () => ({ itemCopiesApi: { compare: mocks.compare } }));
vi.mock("../../services/collectionItemsApi", () => ({
  collectionItemsApi: { update: mocks.update, updateParts: mocks.updateParts },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.defaultValue !== undefined ? String(opts.defaultValue) :
      opts?.copy !== undefined ? `${key}|${String(opts.part ?? "")}|${String(opts.copy)}` : opts?.n !== undefined ? `Copy ${String(opts.n)}` : key,
    i18n: { language: "en" },
  }),
}));

const part = (key: string, isPresent: boolean, condition: "good" | "poor" | null) => ({
  key,
  isPresent,
  condition,
  conditionNotes: null,
});

const data: Comparison = {
  catalogItemId: "cat",
  collectionId: "c1",
  count: 2,
  parts: [
    { key: "cartridge", nameEs: "Cartucho", nameEn: "Cartridge", role: "primary" },
    { key: "box", nameEs: "Caja", nameEn: "Box", role: "packaging" },
  ],
  copies: [
    { id: "a", index: 1, condition: "good", isComplete: true, partsSummary: null, parts: [part("cartridge", true, "good"), part("box", true, "good")] },
    { id: "b", index: 2, condition: "good", isComplete: false, partsSummary: null, parts: [part("cartridge", true, "good"), part("box", false, null)] },
  ],
  differences: ["box"],
};

function setup(value: Comparison = data) {
  mocks.compare.mockResolvedValue(value);
  mocks.update.mockResolvedValue({});
  mocks.updateParts.mockResolvedValue({});
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <CopiesComparison itemId="a" collectionId="c1" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CopiesComparison", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders nothing for a single copy", async () => {
    const { container } = setup({ ...data, count: 1, copies: data.copies.slice(0, 1), differences: [] });
    await waitFor(() => expect(mocks.compare).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("marks only the rows that differ and links the other copy", async () => {
    setup();
    const rows = await screen.findAllByRole("row");
    const boxRow = rows.find((r) => within(r).queryByText("Caja"))!;
    const cartridgeRow = rows.find((r) => within(r).queryByText("Cartucho"))!;
    expect(within(boxRow).getByText("copies.differs")).toBeInTheDocument();
    expect(within(cartridgeRow).queryByText("copies.differs")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Copy 2" })).toHaveAttribute("href", "/collections/c1/items/b");
  });

  it("edits the overall condition of one copy", async () => {
    setup();
    const select = await screen.findByRole("combobox", { name: "copies.conditionOf||Copy 2" });
    await userEvent.selectOptions(select, "mint");
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith("b", { condition: "mint" }));
  });

  it("edits one part of one copy, including marking it missing", async () => {
    setup();
    const box = await screen.findByRole("combobox", { name: "copies.partOf|Caja|Copy 2" });
    await userEvent.selectOptions(box, "poor");
    await waitFor(() =>
      expect(mocks.updateParts).toHaveBeenCalledWith("b", [
        { key: "box", isPresent: true, condition: "poor" },
      ]),
    );
    const boxA = screen.getByRole("combobox", { name: "copies.partOf|Caja|Copy 1" });
    await userEvent.selectOptions(boxA, "");
    await waitFor(() =>
      expect(mocks.updateParts).toHaveBeenCalledWith("a", [{ key: "box", isPresent: false }]),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = setup();
    await screen.findByRole("table");
    expect(await axe(container)).toHaveNoViolations();
  });
});
