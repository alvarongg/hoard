import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { LookupMatch } from "../../types/lookup";
import { ScanAddPanel } from "./ScanAddPanel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (k: string, o?: Record<string, unknown>) => (o?.title ? `${k}:${o.title}` : k) }),
}));

const mutate = vi.fn();
vi.mock("../../hooks/useCollectorWorkflow", () => ({
  useCollectionCatalogs: () => ({ data: [{ id: "cat1", name: "NES Games" }] }),
  useQuickAddItem: () => ({ mutate, isPending: false, isError: false }),
}));

const match: LookupMatch = {
  catalogItemId: "ci1",
  catalogId: "cat1",
  catalogName: "NES Games",
  title: "Super Mario Bros",
  coverImageUrl: null,
  barcode: "0045496830434",
  ownedCount: 1,
};

beforeEach(() => mutate.mockReset());

describe("ScanAddPanel", () => {
  it("adds the proposed match with the scanned code", async () => {
    render(<ScanAddPanel collectionId="c1" code="0045496830434" matches={[match]} onAdded={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "scanner.addMatch:Super Mario Bros" }));
    expect(mutate).toHaveBeenCalledTimes(1);
    expect(mutate.mock.calls[0]?.[0]).toMatchObject({
      catalogId: "cat1",
      collectionItem: { catalogItemId: "ci1", condition: "good" },
      extra: { catalogItemId: "ci1", barcode: "0045496830434" },
    });
  });

  it("shows the empty state and creates a new item", async () => {
    render(<ScanAddPanel collectionId="c1" code="4006381333931" matches={[]} onAdded={vi.fn()} />);
    expect(screen.getByText("scanner.noMatches")).toBeInTheDocument();
    const create = screen.getByRole("button", { name: "scanner.createAndAdd" });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByLabelText("scanner.titleLabel"), "Zelda");
    await userEvent.selectOptions(screen.getByLabelText("scanner.catalog"), "cat1");
    await userEvent.click(create);
    expect(mutate.mock.calls[0]?.[0]).toMatchObject({
      catalogId: "cat1",
      title: "Zelda",
      extra: { barcode: "4006381333931" },
    });
  });

  it("uses the chosen condition", async () => {
    render(<ScanAddPanel collectionId="c1" code={null} matches={[match]} onAdded={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("scanner.condition"), "mint");
    await userEvent.click(screen.getByRole("button", { name: "scanner.addMatch:Super Mario Bros" }));
    expect(mutate.mock.calls[0]?.[0]?.collectionItem.condition).toBe("mint");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <ScanAddPanel collectionId="c1" code="1" matches={[match]} onAdded={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
