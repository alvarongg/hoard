import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/mocks/server";
import { AddItemDialog } from "./AddItemDialog";

expect.extend(toHaveNoViolations);

const API_URL = "http://localhost:8000/api";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "title" in opts
        ? `${key}:${String(opts.title)}`
        : opts && "part" in opts
          ? `${key}:${String(opts.part)}`
          : key,
    i18n: { language: "es" },
  }),
}));

function renderDialog() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  const utils = render(
    <QueryClientProvider client={client}>
      <AddItemDialog collectionId="col-1" isOpen onClose={onClose} />
    </QueryClientProvider>,
  );
  return { ...utils, onClose };
}

const components = {
  source: "kind_default",
  components: [
    { key: "cartridge", name_es: "Cartucho", name_en: "Cartridge", role: "primary", default: true },
    { key: "box", name_es: "Caja", name_en: "Box", role: "packaging", default: true },
    { key: "manual", name_es: "Manual", name_en: "Manual", role: "documentation", default: false },
  ],
};

describe("AddItemDialog", () => {
  beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn();
    HTMLDialogElement.prototype.close = vi.fn();
    server.use(
      http.get(`${API_URL}/catalog-items/:id/components`, () => HttpResponse.json(components)),
      http.get(`${API_URL}/suppliers`, () => HttpResponse.json([])),
    );
  });

  it("searches the collection's catalogs scoped by collection_id", async () => {
    let seen = "";
    server.use(
      http.get(`${API_URL}/catalog-search/items`, ({ request }) => {
        seen = request.url;
        return HttpResponse.json({ items: [], total: 0, skip: 0, limit: 48 });
      }),
    );
    renderDialog();
    await waitFor(() => expect(seen).toContain("collection_id=col-1"));
  });

  it("simple mode: short form without per-part conditions, then creates the item", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${API_URL}/collections/col-1/items`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "new", collection_id: "col-1" }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);

    expect(screen.getByLabelText("items.condition")).toBeInTheDocument();
    expect(screen.getByLabelText("parts.source.label")).toBeInTheDocument();
    expect(screen.getByLabelText("parts.authenticity.label")).toBeInTheDocument();
    // the parts list is behind a collapsed "Elegir partes" expander in simple mode
    const picker = await screen.findByTestId("parts-picker");
    expect(picker).not.toHaveAttribute("open");
    expect(screen.getByText("parts.choose")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("parts.authenticity.label"), "repro");
    await user.type(screen.getByLabelText("items.price"), "25");
    await user.click(screen.getByRole("button", { name: "addItem.submit", hidden: true }));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body.authenticity).toBe("repro");
    expect(body.purchase_price).toBe(25);
    expect(body).not.toHaveProperty("parts");
  });

  it("simple mode: one click opens the parts, each with its own state", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${API_URL}/collections/col-1/items`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "new", collection_id: "col-1" }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);
    await user.click(await screen.findByText("parts.choose"));
    expect(screen.getByTestId("parts-picker")).toHaveAttribute("open");
    // prefilled from the defaults: cartridge + box present, manual not
    expect(screen.getByLabelText("parts.names.box")).toBeChecked();
    expect(screen.getByLabelText("parts.names.manual")).not.toBeChecked();

    await user.click(screen.getByLabelText("parts.names.box")); // box absent
    await user.click(screen.getByLabelText("parts.names.manual")); // manual present
    await user.selectOptions(screen.getByLabelText("parts.conditionOf:parts.names.manual"), "fair");
    await user.click(screen.getByRole("button", { name: "addItem.submit", hidden: true }));

    await waitFor(() => expect(body.parts).toBeDefined());
    const parts = body.parts as { key: string; is_present: boolean; condition?: string }[];
    expect(parts.find((p) => p.key === "box")?.is_present).toBe(false);
    expect(parts.find((p) => p.key === "manual")).toMatchObject({ is_present: true, condition: "fair" });
    expect(parts.find((p) => p.key === "cartridge")).toMatchObject({ is_present: true, condition: "good" });
  });

  it("advanced mode: every template part with presence and condition", async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${API_URL}/collections/col-1/items`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ id: "new", collection_id: "col-1" }, { status: 201 });
      }),
    );
    const user = userEvent.setup();
    renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);
    await user.click(screen.getByLabelText("addItem.advanced"));

    expect(await screen.findByText("parts.title")).toBeInTheDocument();
    const manual = await screen.findByLabelText("parts.names.manual");
    await user.click(manual);
    await user.selectOptions(screen.getByLabelText("parts.conditionOf:parts.names.manual"), "good");
    await user.click(screen.getByRole("button", { name: "addItem.submit", hidden: true }));

    await waitFor(() => expect(body.parts).toBeDefined());
    const parts = body.parts as { key: string; is_present: boolean; condition?: string }[];
    expect(parts.find((p) => p.key === "cartridge")?.is_present).toBe(true);
    expect(parts.find((p) => p.key === "manual")?.is_present).toBe(true);
  });

  it("shows a translated message when the item is outside the collection's sub-categories (422)", async () => {
    server.use(
      http.post(`${API_URL}/collections/col-1/items`, () =>
        HttpResponse.json(
          { detail: "El item no pertenece a la sub-categoría de esta colección" },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    const { onClose } = renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);
    await user.click(screen.getByRole("button", { name: "addItem.submit", hidden: true }));

    expect(await screen.findByRole("alert", { hidden: true })).toHaveTextContent(
      "errors.api.itemOutsideSubCategories",
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it("lists the invalid fields of a request-validation 422", async () => {
    server.use(
      http.post(`${API_URL}/collections/col-1/items`, () =>
        HttpResponse.json(
          { detail: [{ loc: ["body", "country_of_origin"], msg: "too short", type: "x" }] },
          { status: 422 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);
    await user.click(screen.getByRole("button", { name: "addItem.submit", hidden: true }));

    expect(await screen.findByRole("alert", { hidden: true })).toHaveTextContent(
      "errors.api.validationFields",
    );
  });

  it("has no accessibility violations in the form step", async () => {
    const user = userEvent.setup();
    const { container } = renderDialog();
    await user.click((await screen.findAllByRole("button", { name: /addItem.pick:/, hidden: true }))[0] as HTMLElement);
    await screen.findByLabelText("items.condition");
    expect(await axe(container)).toHaveNoViolations();
  });
});
