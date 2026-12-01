import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi } from "vitest";
import { axe } from "jest-axe";
import { TrashList } from "./TrashList";
import type { TrashEntry } from "../../types/trash";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { name?: string }) => (opts?.name ? `${key} ${opts.name}` : key),
    i18n: { language: "en" },
  }),
}));

const entries: TrashEntry[] = [
  { entityType: "collection_item", entityId: "1", label: "Zelda", deletedAt: "2026-12-01T10:00:00" },
  { entityType: "wishlist_item", entityId: "2", label: "Metroid", deletedAt: "2026-12-01T09:00:00" },
];

describe("TrashList", () => {
  it("shows the empty state when nothing is trashed", () => {
    render(<TrashList entries={[]} isAdmin onRestore={vi.fn()} onPurge={vi.fn()} />);
    expect(screen.getByText("trash.emptyTitle")).toBeInTheDocument();
  });

  it("lists every trashed item with its type", () => {
    render(<TrashList entries={entries} isAdmin={false} onRestore={vi.fn()} onPurge={vi.fn()} />);
    expect(screen.getByText("Zelda")).toBeInTheDocument();
    expect(screen.getByText("trash.types.wishlist_item")).toBeInTheDocument();
  });

  it("calls onRestore with the clicked entry", async () => {
    const onRestore = vi.fn();
    render(<TrashList entries={entries} isAdmin={false} onRestore={onRestore} onPurge={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "trash.restoreLabel Metroid" }));
    expect(onRestore).toHaveBeenCalledWith(entries[1]);
  });

  it("hides delete-forever from regular users", () => {
    render(<TrashList entries={entries} isAdmin={false} onRestore={vi.fn()} onPurge={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /trash.purgeLabel/ })).not.toBeInTheDocument();
  });

  it("lets an admin delete an entry for good", async () => {
    const onPurge = vi.fn();
    render(<TrashList entries={entries} isAdmin onRestore={vi.fn()} onPurge={onPurge} />);
    await userEvent.click(screen.getByRole("button", { name: "trash.purgeLabel Zelda" }));
    expect(onPurge).toHaveBeenCalledWith(entries[0]);
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <TrashList entries={entries} isAdmin onRestore={vi.fn()} onPurge={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
