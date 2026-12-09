import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AssignItemsPanel } from "./AssignItemsPanel";
import type { LocationItem } from "../../types/location";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.path ? `${key}:${opts.path}` : opts?.title ? `${key}:${opts.title}` : opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));

const ROWS: LocationItem[] = [
  { id: "1", title: "Zelda", collectionId: "c1", collectionName: "N64", condition: "good", locationId: null, locationPath: null },
  { id: "2", title: "Mario", collectionId: "c1", collectionName: "N64", condition: "good", locationId: "x", locationPath: "Casa > Caja 1" },
];
const moveMutate = vi.fn();
const assignableSpy = vi.fn();
vi.mock("../../hooks/useLocations", () => ({
  useAssignableItems: (params: unknown) => {
    assignableSpy(params);
    return { data: ROWS, isLoading: false, isError: false };
  },
  useLocationMutations: () => ({ moveItems: { mutate: moveMutate, isPending: false, isError: false } }),
}));
vi.mock("../../hooks/useCollections", () => ({
  useCollections: () => ({ data: [{ id: "c1", name: "N64" }] }),
}));

describe("AssignItemsPanel", () => {
  beforeEach(() => vi.clearAllMocks());

  it("warns which items will be moved from another location", async () => {
    render(<AssignItemsPanel locationId="loc" locationName="Caja 2" onDone={vi.fn()} />);
    expect(screen.getByText("locations.assign.willMove:Casa > Caja 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: "locations.select:Mario" }));
    expect(screen.getByRole("status")).toHaveTextContent("locations.assign.moveWarning:1");
  });

  it("assigns the selected items in one batch", async () => {
    const onDone = vi.fn();
    moveMutate.mockImplementation((_vars, opts) => opts.onSuccess());
    render(<AssignItemsPanel locationId="loc" locationName="Caja 2" onDone={onDone} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "locations.select:Zelda" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "locations.select:Mario" }));
    await userEvent.click(screen.getByRole("button", { name: "locations.assign.submit:2" }));
    expect(moveMutate).toHaveBeenCalledWith({ itemIds: ["1", "2"], locationId: "loc" }, expect.anything());
    expect(onDone).toHaveBeenCalled();
  });

  it("disables submit with no selection and filters by collection", async () => {
    render(<AssignItemsPanel locationId="loc" locationName="Caja 2" onDone={vi.fn()} />);
    expect(screen.getByRole("button", { name: "locations.assign.submit:0" })).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("locations.assign.collection"), "c1");
    expect(assignableSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ collectionId: "c1", excludeLocationId: "loc" }),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<AssignItemsPanel locationId="loc" locationName="Caja 2" onDone={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
