import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe } from "jest-axe";
import { SmartLists } from "./SmartLists";
import { emptyState } from "../../lib/collectionSearchState";
import { stateToFilter } from "../../lib/smartListFilter";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key} ${opts.name}` : key),
  }),
}));

const lists = vi.hoisted(() => ({
  data: [] as unknown[],
  create: { mutate: vi.fn(), isPending: false, isError: false },
  remove: { mutate: vi.fn() },
}));
vi.mock("../../hooks/useSmartLists", () => ({ useSmartLists: () => lists }));

const noPhotoNoPrice = () => {
  const s = emptyState();
  s.hasPhotos = "false";
  s.hasPrice = "false";
  return s;
};

describe("SmartLists", () => {
  beforeEach(() => {
    lists.data = [];
    lists.create.mutate.mockReset();
    lists.remove.mutate.mockReset();
  });

  it("explains how to create the first list", () => {
    render(<SmartLists state={emptyState()} onApply={vi.fn()} canSave={false} />);
    expect(screen.getByText("smartLists.empty")).toBeInTheDocument();
  });

  it("disables saving without an active filter", () => {
    render(<SmartLists state={emptyState()} onApply={vi.fn()} canSave={false} />);
    expect(screen.getByRole("button", { name: "smartLists.save" })).toBeDisabled();
  });

  it("saves the current filter under the typed name", async () => {
    const state = noPhotoNoPrice();
    render(<SmartLists state={state} onApply={vi.fn()} canSave />);
    await userEvent.type(screen.getByLabelText("smartLists.name"), "Sin foto ni precio");
    await userEvent.click(screen.getByRole("button", { name: "smartLists.save" }));
    expect(lists.create.mutate).toHaveBeenCalledWith(
      { name: "Sin foto ni precio", definition: stateToFilter(state) },
      expect.any(Object),
    );
  });

  it("applies a saved list to the search state", async () => {
    lists.data = [
      { id: "l1", name: "Bare", description: null, createdAt: "", definition: stateToFilter(noPhotoNoPrice()) },
    ];
    const onApply = vi.fn();
    render(<SmartLists state={emptyState()} onApply={onApply} canSave={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Bare" }));
    const applied = onApply.mock.calls[0]?.[0];
    expect(applied.hasPhotos).toBe("false");
    expect(applied.hasPrice).toBe("false");
  });

  it("deletes a list", async () => {
    lists.data = [
      { id: "l1", name: "Bare", description: null, createdAt: "", definition: stateToFilter(emptyState()) },
    ];
    render(<SmartLists state={emptyState()} onApply={vi.fn()} canSave={false} />);
    await userEvent.click(screen.getByRole("button", { name: "smartLists.delete Bare" }));
    expect(lists.remove.mutate).toHaveBeenCalledWith("l1");
  });

  it("has no accessibility violations", async () => {
    lists.data = [
      { id: "l1", name: "Bare", description: null, createdAt: "", definition: stateToFilter(emptyState()) },
    ];
    const { container } = render(<SmartLists state={emptyState()} onApply={vi.fn()} canSave />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
