import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { groupHits } from "../../lib/groupHits";
import type { SearchHit } from "../../types/dashboard";
import { HitCopies } from "./HitCopies";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts?.n !== undefined ? `Copy ${String(opts.n)}` : opts?.count !== undefined ? `${key}:${String(opts.count)}` : key,
    i18n: { language: "en" },
  }),
}));

const hit = (id: string, createdAt: string, catalogItemId = "cat"): SearchHit =>
  ({ id, collectionId: "c1", catalogItemId, createdAt, condition: "good" }) as unknown as SearchHit;

describe("groupHits", () => {
  it("groups copies of one edition ordered by created_at then id", () => {
    const groups = groupHits([hit("b", "2024-01-01"), hit("z", "2024-01-02", "other"), hit("a", "2024-01-01")]);
    expect(groups.map((g) => g.map((h) => h.id))).toEqual([["a", "b"], ["z"]]);
  });

  it("keeps hits without catalogItemId separate", () => {
    const bare = { ...hit("x", "2024-01-01"), catalogItemId: undefined } as SearchHit;
    expect(groupHits([bare, { ...bare, id: "y" }])).toHaveLength(2);
  });
});

describe("HitCopies", () => {
  const copies = [hit("a", "2024-01-01"), hit("b", "2024-01-02")];

  it("shows the x2 badge and expands the copy list", async () => {
    render(
      <MemoryRouter>
        <HitCopies copies={copies} />
      </MemoryRouter>,
    );
    expect(screen.getByText("×2")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Copy 1" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /copies.show/ }));
    expect(screen.getByRole("link", { name: "Copy 2" })).toHaveAttribute("href", "/collections/c1/items/b");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <MemoryRouter>
        <HitCopies copies={copies} />
      </MemoryRouter>,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
