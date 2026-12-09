import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { GotItDialog } from "./GotItDialog";
import type { WishlistItem } from "../../types/wishlist";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../collector/AddToCollectionForm", () => ({
  AddToCollectionForm: ({ onSubmit }: { onSubmit: (r: unknown) => void }) => (
    <button type="button" onClick={() => onSubmit({ collectionId: "c1", data: {}, removeFromWishlist: false })}>
      add-form-submit
    </button>
  ),
}));

const item = {
  id: "w1",
  collectionId: "c1",
  catalogItemId: "ci1",
  collections: [{ id: "c1", name: "NES" }],
} as unknown as WishlistItem;

function json(body: unknown): Response {
  return { ok: true, status: 200, statusText: "OK", json: async () => body } as Response;
}

function setup(copies: unknown[] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => json({ catalog_item_id: "ci1", in_collection: copies, elsewhere: [], has_duplicates: copies.length > 0 })),
  );
  const handlers = { onClose: vi.fn(), onAddNow: vi.fn(), onLinkExisting: vi.fn(), onMarkOnly: vi.fn() };
  const view = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <GotItDialog item={item} isOpen {...handlers} />
    </QueryClientProvider>,
  );
  return { ...handlers, ...view };
}

describe("GotItDialog", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = function open(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("offers the three outcomes as radio buttons with help text", () => {
    setup();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: /options.add.label/ })).toBeChecked();
    expect(screen.getByText("wishlist.gotIt.options.only.help")).toBeInTheDocument();
  });

  it("(A) adds the item to the collection", async () => {
    const { onAddNow } = setup();
    await userEvent.click(screen.getByRole("button", { name: "add-form-submit" }));
    expect(onAddNow).toHaveBeenCalledTimes(1);
  });

  it("(B) links an existing copy", async () => {
    const copy = { id: "k1", collection_id: "c1", collection_ids: ["c1"], collection_names: ["NES"], condition: "good", is_complete: true };
    const { onLinkExisting } = setup([copy]);
    await userEvent.click(screen.getByRole("radio", { name: /options.link.label/ }));
    await userEvent.selectOptions(await screen.findByLabelText("wishlist.gotIt.pickCopy"), "k1");
    await userEvent.click(screen.getByRole("button", { name: "wishlist.gotIt.confirmLink" }));
    expect(onLinkExisting).toHaveBeenCalledWith("k1");
  });

  it("(B) explains when there are no copies and blocks confirming", async () => {
    setup([]);
    await userEvent.click(screen.getByRole("radio", { name: /options.link.label/ }));
    expect(await screen.findByText("wishlist.gotIt.noCopies")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "wishlist.gotIt.confirmLink" })).toBeDisabled();
  });

  it("(C) only marks as acquired and warns it will not be in the collection", async () => {
    const { onMarkOnly } = setup();
    await userEvent.click(screen.getByRole("radio", { name: /options.only.label/ }));
    expect(screen.getByRole("note")).toHaveTextContent("wishlist.gotIt.onlyWarning");
    await userEvent.click(screen.getByRole("button", { name: "wishlist.gotIt.confirmOnly" }));
    expect(onMarkOnly).toHaveBeenCalledTimes(1);
  });

  it("has no accessibility violations", async () => {
    const { baseElement } = setup();
    expect(await axe(baseElement)).toHaveNoViolations();
  });
});
