import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../../types/item";
import { CollectionItemEditForm } from "./CollectionItemEditForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

function makeItem(over: Partial<CollectionItem> = {}): CollectionItem {
  return {
    id: "i",
    condition: "good",
    isAuthentic: true,
    countryOfOrigin: "JP",
    region: null,
    ...over,
  } as unknown as CollectionItem;
}

describe("CollectionItemEditForm", () => {
  it("keeps the region out of the payload when it was not edited", async () => {
    const onSubmit = vi.fn();
    render(<CollectionItemEditForm item={makeItem({ region: "NTSC-U" })} onSubmit={onSubmit} onCancel={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /^NA/ })).toBeChecked();
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty("region");
  });

  it("sends the canonical region after choosing regions", async () => {
    const onSubmit = vi.fn();
    render(<CollectionItemEditForm item={makeItem()} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: /^PAL/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /^NA/ }));
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ region: "NA/PAL" }));
  });

  it("maps a legacy country name to its ISO code on save", async () => {
    const onSubmit = vi.fn();
    render(
      <CollectionItemEditForm item={makeItem({ countryOfOrigin: "Japan" })} onSubmit={onSubmit} onCancel={vi.fn()} />,
    );
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ countryOfOrigin: "JP" }));
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <CollectionItemEditForm item={makeItem()} onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
