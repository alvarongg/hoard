import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ItemLocationSection } from "./ItemLocationSection";
import type { LocationNode } from "../../types/location";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const node = (id: string, name: string, children: LocationNode[] = []): LocationNode => ({
  id, parentId: null, name, kind: null, notes: null, sortOrder: 0, itemCount: 0, totalItemCount: 0, children,
});
const TREE = [node("a", "Casa", [node("b", "Caja 2")])];

const moveMutate = vi.fn();
const createMutate = vi.fn();
vi.mock("../../hooks/useLocations", () => ({
  useLocationTree: () => ({ data: TREE }),
  useLocationMutations: () => ({
    moveItems: { mutate: moveMutate, isPending: false, isError: false },
    create: { mutate: createMutate, isPending: false, isError: false },
  }),
}));

const renderSection = (locationId: string | null) =>
  render(
    <MemoryRouter>
      <ItemLocationSection itemId="item-1" locationId={locationId} />
    </MemoryRouter>,
  );

describe("ItemLocationSection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows the full path as a link to the location panel", () => {
    renderSection("b");
    expect(screen.getByRole("link", { name: "Casa > Caja 2" })).toHaveAttribute("href", "/locations/b");
  });

  it("shows an empty state and no remove button without location", () => {
    renderSection(null);
    expect(screen.getByText("locations.itemSection.none")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "locations.itemSection.remove" })).not.toBeInTheDocument();
  });

  it("assigns the picked location", async () => {
    renderSection(null);
    await userEvent.click(screen.getByRole("button", { name: "locations.itemSection.choose" }));
    await userEvent.click(await screen.findByRole("button", { name: "Casa > Caja 2" }));
    expect(moveMutate).toHaveBeenCalledWith(
      { itemIds: ["item-1"], locationId: "b" },
      expect.anything(),
    );
  });

  it("removes the current location", async () => {
    renderSection("a");
    await userEvent.click(screen.getByRole("button", { name: "locations.itemSection.remove" }));
    expect(moveMutate).toHaveBeenCalledWith({ itemIds: ["item-1"], locationId: null }, expect.anything());
  });

  it("has no accessibility violations", async () => {
    const { container } = renderSection("a");
    expect(await axe(container)).toHaveNoViolations();
  });
});
