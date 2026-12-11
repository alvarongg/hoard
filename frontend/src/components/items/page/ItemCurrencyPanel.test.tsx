import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { CollectionItem } from "../../../types/item";
import { ItemCurrencyPanel } from "./ItemCurrencyPanel";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts ? `${key} ${Object.values(opts).join(" ")}` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../../hooks/useFx", () => ({
  useFx: () => ({ latestRate: 1000, settings: { baseCurrency: "USD" } }),
}));

const ITEM = {
  id: "i1",
  purchasePrice: 95000,
  purchaseCurrency: "ARS",
  currentValueCurrency: "USD",
} as CollectionItem;

describe("ItemCurrencyPanel", () => {
  it("keeps save disabled until a currency changes", () => {
    render(<ItemCurrencyPanel item={ITEM} onSave={vi.fn()} isSaving={false} />);
    expect(screen.getByRole("button", { name: "common.save" })).toBeDisabled();
  });

  it("relabels the purchase currency without touching the price", async () => {
    const onSave = vi.fn();
    render(<ItemCurrencyPanel item={ITEM} onSave={onSave} isSaving={false} />);
    await userEvent.selectOptions(screen.getByLabelText("currencyChange.purchase"), "USD");
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSave).toHaveBeenCalledWith(
      { purchaseCurrency: "USD", currentValueCurrency: "USD" },
      expect.any(Function),
    );
  });

  it("sends the converted price when conversion is ticked", async () => {
    const onSave = vi.fn();
    render(<ItemCurrencyPanel item={ITEM} onSave={onSave} isSaving={false} />);
    await userEvent.selectOptions(screen.getByLabelText("currencyChange.purchase"), "USD");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "common.save" }));
    expect(onSave).toHaveBeenCalledWith(
      { purchaseCurrency: "USD", currentValueCurrency: "USD", purchasePrice: 95 },
      expect.any(Function),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<ItemCurrencyPanel item={ITEM} onSave={vi.fn()} isSaving={false} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
