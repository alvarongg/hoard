import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { PriceImportWizard } from "./PriceImportWizard";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts ? `${key} ${JSON.stringify(opts)}` : key,
  }),
}));

const report = (committed: boolean) => ({
  columns: ["ean", "price"],
  total: 2,
  ok: 1,
  duplicates: 0,
  errors: 1,
  created: committed ? 1 : 0,
  updated: 0,
  committed,
  truncated: false,
  rows: [
    { row: 3, status: "error", error: "no catalog item for ean '1'", catalog_item_id: null, title: null, matched_by: null, price: null, currency: null },
    { row: 2, status: "ok", error: null, catalog_item_id: "i1", title: "Tetris", matched_by: "ean", price: "12.50", currency: "USD" },
  ],
});

function renderWizard() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <PriceImportWizard />
    </QueryClientProvider>,
  );
}

function stubFetch() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      const committed = url.endsWith("/commit");
      return { ok: true, status: 200, statusText: "OK", json: async () => report(committed) } as Response;
    }),
  );
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

async function pickFile(text: string) {
  const file = new File([text], "prices.csv", { type: "text/csv" });
  await userEvent.upload(screen.getByLabelText("priceImport.file"), file);
}

describe("PriceImportWizard", () => {
  it("guesses the column mapping and enables preview only when complete", async () => {
    renderWizard();
    expect(screen.queryByRole("button", { name: "priceImport.preview" })?.hasAttribute("disabled")).toBe(true);
    await pickFile("ean,price\n1,2\n");
    expect(await screen.findByLabelText("priceImport.fields.price")).toHaveValue("price");
    expect(screen.getByLabelText("priceImport.fields.ean")).toHaveValue("ean");
    expect(screen.getByRole("button", { name: "priceImport.preview" })).toBeEnabled();
  });

  it("asks for a matching column when the file only has a price", async () => {
    renderWizard();
    await pickFile("price\n2\n");
    expect(await screen.findByText("priceImport.mappingHelp")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "priceImport.preview" })).toBeDisabled();
  });

  it("shows the per-row report after preview and commits only after it", async () => {
    const calls = stubFetch();
    renderWizard();
    await pickFile("ean,price\n1,2\n");
    await userEvent.click(await screen.findByRole("button", { name: "priceImport.preview" }));
    expect(await screen.findByText("Tetris")).toBeInTheDocument();
    expect(screen.getByText("no catalog item for ean '1'")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "priceImport.commit" }));
    await waitFor(() => expect(calls[calls.length - 1]).toContain("/price-import/commit"));
    expect(calls[0]).toContain("/price-import/preview");
    expect(await screen.findByText(/priceImport.committed/)).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    stubFetch();
    const { container } = renderWizard();
    await pickFile("ean,price\n1,2\n");
    await userEvent.click(await screen.findByRole("button", { name: "priceImport.preview" }));
    await screen.findByText("Tetris");
    expect(await axe(container)).toHaveNoViolations();
  });
});
