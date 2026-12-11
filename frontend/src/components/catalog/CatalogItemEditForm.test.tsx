import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogItem } from "../../types/item";
import { CatalogItemEditForm } from "./CatalogItemEditForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) =>
      opts && "name" in opts ? `${key}:${String(opts.name)}` : key,
    i18n: { language: "en" },
  }),
}));

const values = vi.fn();
vi.mock("../../services/lookupApi", () => ({
  lookupApi: { values: (...args: unknown[]) => values(...args) },
}));

function makeItem(over: Partial<CatalogItem> = {}): CatalogItem {
  return {
    id: "1",
    catalogId: "c",
    title: "Zelda",
    description: null,
    manufacturer: null,
    publisher: "Nintendo",
    developer: null,
    variation: null,
    variationDetails: null,
    region: "NA/PAL",
    language: "En,Fr",
    country: "JP",
    externalLinks: [],
    ...over,
  } as unknown as CatalogItem;
}

describe("CatalogItemEditForm", () => {
  beforeEach(() => {
    values.mockReset();
    values.mockResolvedValue([{ value: "Capcom", count: 3 }]);
  });

  it("does not send region, language or country when untouched", async () => {
    const onSubmit = vi.fn();
    render(
      <CatalogItemEditForm
        item={makeItem({ region: "NTSC", language: "English" })}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    const sent = onSubmit.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(sent).not.toHaveProperty("region");
    expect(sent).not.toHaveProperty("language");
    expect(sent).not.toHaveProperty("country");
  });

  it("sends the canonical region, catalog-format language and ISO country when edited", async () => {
    const onSubmit = vi.fn();
    render(<CatalogItemEditForm item={makeItem()} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /^JP/ }));
    await userEvent.selectOptions(screen.getByLabelText("catalogItemEdit.language"), "de");
    await userEvent.selectOptions(screen.getByLabelText("catalogItemEdit.country"), "ES");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ region: "JP/NA/PAL", language: "En,Fr,De", country: "ES" }),
    );
  });

  it("offers the existing publishers from the lookup endpoint", async () => {
    render(<CatalogItemEditForm item={makeItem()} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    await waitFor(() =>
      expect(screen.getAllByRole("option", { name: "Capcom" }).length).toBeGreaterThan(0),
    );
    expect(values).toHaveBeenCalledWith("publisher");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <CatalogItemEditForm item={makeItem()} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    await waitFor(() => expect(values).toHaveBeenCalled());
    expect(await axe(container)).toHaveNoViolations();
  });
});
