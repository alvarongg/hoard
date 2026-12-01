import { render, screen } from "@testing-library/react";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { VirtualShelf } from "./VirtualShelf";
import type { ShelfEntry } from "../../types/shelf";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function entries(n: number): ShelfEntry[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `id${i}`, title: `Game ${i}`, platform: null, kind: null, year: null, condition: null,
    location: i < n / 2 ? "A" : "B", coverUrl: null, photoPath: null,
    group: i < n / 2 ? "A" : "B",
  }));
}

function renderShelf(count: number, onNeedMore = vi.fn(), hasMore = false) {
  return render(
    <MemoryRouter>
      <VirtualShelf
        entries={entries(count)}
        collectionId="col"
        grouped
        mode="covers"
        tileWidth={120}
        hasMore={hasMore}
        onNeedMore={onNeedMore}
        groupCounts={{ A: count / 2, B: count / 2 }}
      />
    </MemoryRouter>,
  );
}

describe("VirtualShelf", () => {
  it("renders far fewer tiles than items for a large collection", () => {
    renderShelf(5000);
    expect(screen.getAllByRole("link").length).toBeLessThan(200);
    expect(screen.getByRole("heading", { name: /A/ })).toBeInTheDocument();
  });

  it("asks for the next page when more data exists near the viewport", () => {
    const onNeedMore = vi.fn();
    renderShelf(4, onNeedMore, true);
    expect(onNeedMore).toHaveBeenCalled();
  });

  it("is a keyboard focusable labelled region without a11y violations", async () => {
    const { container } = renderShelf(10);
    expect(screen.getByRole("region", { name: "shelf.region" })).toHaveAttribute("tabindex", "0");
    expect(await axe(container)).toHaveNoViolations();
  });
});
