import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import type { WishlistItem } from "../../types/wishlist";
import { OwnershipNotice } from "../wishlist/OwnershipNotice";
import { ItemPhotoManager } from "./ItemPhotoManager";
import { PartsEditor } from "./PartsEditor";
import { PurchaseSourceSelect } from "./PurchaseSourceSelect";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && ("part" in opts || "edition" in opts || "name" in opts)
        ? `${key}:${String(opts.part ?? opts.edition ?? opts.name)}`
        : key,
    i18n: { language: "es" },
  }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe("PartsEditor", () => {
  const template = [
    { key: "cartridge", nameEs: "Cartucho", role: "primary" },
    { key: "box", nameEs: "Caja", role: "packaging" },
  ];

  it("toggles presence and only enables the condition of present parts", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    wrap(<PartsEditor template={template} value={[{ key: "cartridge", isPresent: true }]} onChange={onChange} />);
    expect(screen.getByLabelText("parts.conditionOf:parts.names.box")).toBeDisabled();
    expect(screen.getByLabelText("parts.conditionOf:parts.names.cartridge")).toBeEnabled();
    await user.click(screen.getByLabelText("parts.names.box"));
    expect(onChange).toHaveBeenLastCalledWith([
      { key: "cartridge", isPresent: true },
      { key: "box", isPresent: true, condition: undefined },
    ]);
  });

  it("has no accessibility violations", async () => {
    const { container } = wrap(<PartsEditor template={template} value={[]} onChange={() => {}} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("OwnershipNotice", () => {
  const wish = (over: Partial<WishlistItem>) =>
    ({ id: "w1", isAcquired: false, ...over }) as WishlistItem;

  it("offers one click to add the owned copy", async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    wrap(<OwnershipNotice item={wish({ ownership: { state: "owned", collectionItemId: "c1", inCollection: false } })} onAddCopy={onAdd} />);
    await user.click(screen.getByRole("button", { name: "wishlist.ownership.addCopy" }));
    expect(onAdd).toHaveBeenCalledWith("w1", "c1");
  });

  it("shows Adquirido when the copy is already in the collection", () => {
    wrap(<OwnershipNotice item={wish({ isAcquired: true, ownership: { state: "owned", collectionItemId: "c1", inCollection: true } })} />);
    expect(screen.getByText("wishlist.ownership.acquired")).toBeInTheDocument();
  });

  it("only notices another edition without an add action", () => {
    wrap(<OwnershipNotice item={wish({ ownership: { state: "edition", editionLabel: "NA" } })} onAddCopy={vi.fn()} />);
    expect(screen.getByText("wishlist.ownership.edition:NA")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("renders nothing without ownership", () => {
    const { container } = wrap(<OwnershipNotice item={wish({ ownership: { state: "none" } })} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ItemPhotoManager", () => {
  const image = (id: string, key: string | null, primary = false) => ({
    id,
    collection_item_id: "i1",
    file_path: `i1/${id}.png`,
    file_name: `${id}.png`,
    component_key: key,
    is_primary: primary,
    sort_order: 0,
    uploaded_at: "2026-01-01T00:00:00Z",
  });

  it("groups photos by part and tags a photo via PATCH", async () => {
    let patched: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API_URL}/items/i1/images`, () =>
        HttpResponse.json([image("a", "box", true), image("b", null)]),
      ),
      http.patch(`${API_URL}/images/:id`, async ({ request }) => {
        patched = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(image("b", "manual"));
      }),
    );
    const user = userEvent.setup();
    wrap(<ItemPhotoManager itemId="i1" partKeys={["box", "manual"]} />);
    expect(await screen.findByRole("heading", { name: "parts.names.box" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "photos.general" })).toBeInTheDocument();
    expect(screen.getByText("photos.primary")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("photos.tagOf:b.png"), "manual");
    await waitFor(() => expect(patched).toEqual({ component_key: "manual" }));
  });

  it("uploads several files, each tagged with the chosen part, from file or camera", async () => {
    const urls: string[] = [];
    server.use(
      http.get(`${API_URL}/items/i1/images`, () => HttpResponse.json([])),
      http.post(`${API_URL}/items/i1/images`, ({ request }) => {
        urls.push(request.url);
        return HttpResponse.json(image("n", "box"), { status: 201 });
      }),
    );
    const user = userEvent.setup();
    wrap(<ItemPhotoManager itemId="i1" partKeys={["box"]} />);
    await screen.findByText("photos.empty");
    await user.selectOptions(screen.getByLabelText("photos.uploadTag"), "box");
    const input = screen.getByLabelText("photos.upload");
    expect(input).toHaveAttribute("capture", "environment");
    expect(input).toHaveAttribute("multiple");
    await user.upload(input, [
      new File(["1"], "1.png", { type: "image/png" }),
      new File(["2"], "2.png", { type: "image/png" }),
    ]);
    await waitFor(() => expect(urls).toHaveLength(2));
    expect(urls.every((u) => u.includes("component_key=box"))).toBe(true);
  });

  it("has no accessibility violations", async () => {
    server.use(http.get(`${API_URL}/items/i1/images`, () => HttpResponse.json([image("a", "box", true)])));
    const { container } = wrap(<ItemPhotoManager itemId="i1" partKeys={["box"]} />);
    await screen.findByRole("heading", { name: "parts.names.box" });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PurchaseSourceSelect", () => {
  it("lists fixed marketplaces, shows the tag colour and selects the source", async () => {
    server.use(
      http.get(`${API_URL}/suppliers`, () =>
        HttpResponse.json([{ id: "s1", name: "Mi tienda", type: "online", is_active: true }]),
      ),
    );
    const onChange = vi.fn();
    const user = userEvent.setup();
    wrap(<PurchaseSourceSelect value={{ purchaseSource: "ebay" }} onChange={onChange} />);
    expect(document.querySelector('[data-marketplace="ebay"]')).not.toBeNull();
    const select = screen.getByLabelText("parts.source.label");
    await screen.findByRole("option", { name: "Mi tienda" });
    expect(screen.getByRole("option", { name: "Mercado Libre" })).toBeInTheDocument();
    await user.selectOptions(select, "supplier:s1");
    expect(onChange).toHaveBeenCalledWith({ supplierId: "s1" });
  });

  it("quick-adds a supplier inline and selects it", async () => {
    server.use(
      http.get(`${API_URL}/suppliers`, () => HttpResponse.json([])),
      http.post(`${API_URL}/suppliers`, () =>
        HttpResponse.json({ id: "s9", name: "Nuevo", type: "online", is_active: true }, { status: 201 }),
      ),
    );
    const onChange = vi.fn();
    const user = userEvent.setup();
    wrap(<PurchaseSourceSelect value={{}} onChange={onChange} />);
    await user.click(screen.getByRole("button", { name: "parts.source.quickAdd" }));
    await user.type(screen.getByLabelText("parts.source.newSupplier"), "Nuevo");
    await user.click(screen.getByRole("button", { name: "common.save" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith({ supplierId: "s9" }));
  });
});
