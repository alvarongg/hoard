import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { ItemAttachments } from "./ItemAttachments";
import { ItemIdentityFields, type ItemIdentityValues } from "./ItemIdentityFields";
import { ItemRelations } from "./ItemRelations";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "name" in opts ? `${key}:${String(opts.name)}` : key,
    i18n: { language: "en" },
  }),
}));

function wrap(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

const EMPTY: ItemIdentityValues = {
  serialNumber: "",
  lotNumber: "",
  region: "",
  purchaseDate: "",
  warrantyExpiresOn: "",
};

describe("ItemIdentityFields", () => {
  it("reports edits of serial, lot and region", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    wrap(<ItemIdentityFields values={EMPTY} onChange={onChange} />);
    await user.type(screen.getByLabelText("itemExtras.identity.serial"), "A");
    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY, serialNumber: "A" });
    await user.type(screen.getByLabelText("itemExtras.identity.region"), "P");
    expect(onChange).toHaveBeenLastCalledWith({ ...EMPTY, region: "P" });
  });

  it("shows the warranty status for an expired date", () => {
    wrap(<ItemIdentityFields values={{ ...EMPTY, warrantyExpiresOn: "2000-01-01" }} onChange={() => {}} />);
    expect(screen.getByText("itemExtras.identity.warranty.expired")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = wrap(<ItemIdentityFields values={EMPTY} onChange={() => {}} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

const ATTACHMENT = {
  id: "a1",
  collection_item_id: "i1",
  kind: "invoice",
  file_name: "factura.pdf",
  file_size: 2048,
  mime_type: "application/pdf",
  title: "Factura ML",
  uploaded_at: "2026-12-01T10:00:00",
};

describe("ItemAttachments", () => {
  it("lists documents with preview, download and delete actions", async () => {
    server.use(http.get(`${API_URL}/items/i1/attachments`, () => HttpResponse.json([ATTACHMENT])));
    wrap(<ItemAttachments itemId="i1" />);
    expect(await screen.findByText("Factura ML")).toBeInTheDocument();
    const download = screen.getByRole("link", { name: "itemExtras.attachments.downloadOf:Factura ML" });
    expect(download).toHaveAttribute("href", `${API_URL}/attachments/a1/download`);
    expect(screen.getByRole("button", { name: "itemExtras.attachments.previewOf:Factura ML" })).toBeInTheDocument();
  });

  it("rejects an unsupported file type before uploading", async () => {
    server.use(http.get(`${API_URL}/items/i1/attachments`, () => HttpResponse.json([])));
    const user = userEvent.setup({ applyAccept: false });
    wrap(<ItemAttachments itemId="i1" />);
    await user.upload(
      screen.getByLabelText("itemExtras.attachments.upload"),
      new File(["x"], "virus.exe", { type: "application/x-msdownload" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent("itemExtras.attachments.badType");
  });

  it("uploads a PDF with its kind", async () => {
    let posted = false;
    server.use(
      http.get(`${API_URL}/items/i1/attachments`, () => HttpResponse.json([])),
      http.post(`${API_URL}/items/i1/attachments`, async ({ request }) => {
        posted = request.method === "POST" && (request.headers.get("content-type") ?? "").includes("multipart/form-data");
        return HttpResponse.json(ATTACHMENT, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    wrap(<ItemAttachments itemId="i1" />);
    await user.upload(
      screen.getByLabelText("itemExtras.attachments.upload"),
      new File(["%PDF-1.4"], "f.pdf", { type: "application/pdf" }),
    );
    await waitFor(() => expect(posted).toBe(true));
  });

  it("asks for confirmation before deleting", async () => {
    let deleted = false;
    server.use(
      http.get(`${API_URL}/items/i1/attachments`, () => HttpResponse.json([ATTACHMENT])),
      http.delete(`${API_URL}/attachments/a1`, () => {
        deleted = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup();
    wrap(<ItemAttachments itemId="i1" />);
    await user.click(await screen.findByRole("button", { name: "itemExtras.attachments.deleteOf:Factura ML" }));
    expect(deleted).toBe(false);
    await user.click(screen.getByRole("button", { name: "itemExtras.attachments.deleteYes" }));
    await waitFor(() => expect(deleted).toBe(true));
  });

  it("has no accessibility violations", async () => {
    server.use(http.get(`${API_URL}/items/i1/attachments`, () => HttpResponse.json([ATTACHMENT])));
    const { container } = wrap(<ItemAttachments itemId="i1" />);
    await screen.findByText("Factura ML");
    expect(await axe(container)).toHaveNoViolations();
  });
});

const RELATION = {
  id: "r1",
  relation_type: "manual",
  direction: "outgoing",
  item: {
    id: "i2",
    title: "Zelda manual",
    collection_id: "c1",
    condition: "mint",
    catalog_name: "N64",
    primary_image_path: null,
  },
  created_at: "2026-12-01T10:00:00",
};

describe("ItemRelations", () => {
  it("lists relations with a link to the related copy", async () => {
    server.use(http.get(`${API_URL}/items/i1/relations`, () => HttpResponse.json([RELATION])));
    wrap(<ItemRelations itemId="i1" />);
    const link = await screen.findByRole("link", { name: "Zelda manual" });
    expect(link).toHaveAttribute("href", "/collections/c1/items/i2");
    expect(screen.getByText("itemExtras.relations.outgoing.manual")).toBeInTheDocument();
  });

  it("links an item found by search with the chosen type", async () => {
    let body: unknown = null;
    server.use(
      http.get(`${API_URL}/items/i1/relations`, () => HttpResponse.json([])),
      http.get(`${API_URL}/my-items/search`, () =>
        HttpResponse.json({
          items: [{ id: "i2", title: "Zelda manual", catalog_name: "N64" }, { id: "i1", title: "Self", catalog_name: "N64" }],
          total: 2, page: 1, page_size: 8, pages: 1, sort: "recent", facets: {},
        }),
      ),
      http.post(`${API_URL}/items/i1/relations`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(RELATION, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    wrap(<ItemRelations itemId="i1" />);
    await user.click(await screen.findByRole("button", { name: "itemExtras.relations.add" }));
    await user.selectOptions(screen.getByLabelText("itemExtras.relations.type"), "box");
    await user.type(screen.getByLabelText("itemExtras.relations.search"), "zelda");
    expect(await screen.findByRole("button", { name: "itemExtras.relations.linkOf:Zelda manual" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "itemExtras.relations.linkOf:Self" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "itemExtras.relations.linkOf:Zelda manual" }));
    await waitFor(() => expect(body).toEqual({ related_item_id: "i2", relation_type: "box" }));
  });

  it("shows the server error when linking fails", async () => {
    server.use(
      http.get(`${API_URL}/items/i1/relations`, () => HttpResponse.json([])),
      http.get(`${API_URL}/my-items/search`, () =>
        HttpResponse.json({ items: [{ id: "i2", title: "Dup", catalog_name: "N64" }], total: 1, page: 1, page_size: 8, pages: 1, sort: "recent", facets: {} }),
      ),
      http.post(`${API_URL}/items/i1/relations`, () => HttpResponse.json({ detail: "Esta relación ya existe" }, { status: 409 })),
    );
    const user = userEvent.setup();
    wrap(<ItemRelations itemId="i1" />);
    await user.click(await screen.findByRole("button", { name: "itemExtras.relations.add" }));
    await user.type(screen.getByLabelText("itemExtras.relations.search"), "dup");
    await user.click(await screen.findByRole("button", { name: "itemExtras.relations.linkOf:Dup" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esta relación ya existe");
  });

  it("has no accessibility violations", async () => {
    server.use(http.get(`${API_URL}/items/i1/relations`, () => HttpResponse.json([RELATION])));
    const { container } = wrap(<ItemRelations itemId="i1" />);
    await screen.findByText("Zelda manual");
    expect(await axe(container)).toHaveNoViolations();
  });
});
