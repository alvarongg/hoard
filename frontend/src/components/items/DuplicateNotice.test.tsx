import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DuplicateCheck } from "../../types/itemCopies";
import { DuplicateNotice } from "./DuplicateNotice";

const mocks = vi.hoisted(() => ({ check: vi.fn(), share: vi.fn() }));
vi.mock("../../services/itemCopiesApi", () => ({ itemCopiesApi: { duplicateCheck: mocks.check } }));
vi.mock("../../services/collectionItemsApi", () => ({
  collectionItemsApi: { addToCollection: mocks.share },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

const copy = {
  id: "x1",
  collectionId: "other",
  collectionIds: ["other"],
  collectionNames: ["Other"],
  condition: "good",
  isComplete: true,
  partsSummary: null,
} as const;

function setup(result: DuplicateCheck, onShared = vi.fn()) {
  mocks.check.mockResolvedValue(result);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <DuplicateNotice collectionId="c1" catalogItemId="cat" onShared={onShared} />
    </QueryClientProvider>,
  );
  return { ...view, onShared };
}

describe("DuplicateNotice", () => {
  beforeEach(() => vi.clearAllMocks());

  it("renders nothing when the item is not owned yet", async () => {
    setup({ catalogItemId: "cat", inCollection: [], elsewhere: [], hasDuplicates: false });
    await waitFor(() => expect(mocks.check).toHaveBeenCalledWith("c1", "cat"));
    expect(screen.queryByText("copies.duplicateTitle")).not.toBeInTheDocument();
  });

  it("offers the existing copy from another collection and reports the shared item", async () => {
    mocks.share.mockResolvedValue({ id: "x1" });
    const { onShared } = setup({
      catalogItemId: "cat",
      inCollection: [],
      elsewhere: [copy as never],
      hasDuplicates: true,
    });
    await userEvent.click(await screen.findByRole("button", { name: "copies.useExisting" }));
    await waitFor(() => expect(onShared).toHaveBeenCalledWith({ id: "x1" }));
    expect(mocks.share).toHaveBeenCalledWith("x1", "c1");
  });

  it("mentions copies already in this collection and has no a11y violations", async () => {
    const { container } = setup({
      catalogItemId: "cat",
      inCollection: [copy as never],
      elsewhere: [],
      hasDuplicates: true,
    });
    expect(await screen.findByText("copies.alreadyHere")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "copies.useExisting" })).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
