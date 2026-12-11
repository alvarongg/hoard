import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import type { WishlistItem } from "../../types/wishlist";
import { WishlistForm } from "./WishlistForm";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) => (opts ? `${key}:${opts.value}` : key),
    i18n: { language: "en" },
  }),
}));
vi.mock("../../hooks/useFx", () => ({
  useFx: () => ({ latestRate: 1000, settings: { baseCurrency: "USD" } }),
}));
vi.mock("../../hooks/useCollections", () => ({
  useCollections: () => ({ data: [] }),
}));

function renderForm(item?: WishlistItem) {
  const onSubmit = vi.fn();
  const client = new QueryClient();
  const view = render(
    <QueryClientProvider client={client}>
      <WishlistForm item={item} onSubmit={onSubmit} onCancel={vi.fn()} />
    </QueryClientProvider>,
  );
  return { onSubmit, ...view };
}

describe("WishlistForm conditions", () => {
  it("offers desired and minimum condition as dropdowns", () => {
    renderForm();
    expect(screen.getByLabelText("wishlist.form.desiredCondition").tagName).toBe("SELECT");
    expect(screen.getByLabelText("wishlist.form.desiredConditionMin").tagName).toBe("SELECT");
  });

  it("maps legacy stored conditions to the item enum", () => {
    const item = { id: "1", desiredCondition: "new", desiredConditionMin: "acceptable" } as WishlistItem;
    renderForm(item);
    expect(screen.getByLabelText("wishlist.form.desiredCondition")).toHaveValue("sealed");
    expect(screen.getByLabelText("wishlist.form.desiredConditionMin")).toHaveValue("fair");
  });

  it("submits the chosen conditions", async () => {
    const { onSubmit } = renderForm();
    await userEvent.selectOptions(screen.getByLabelText("wishlist.form.desiredCondition"), "mint");
    await userEvent.selectOptions(screen.getByLabelText("wishlist.form.desiredConditionMin"), "good");
    await userEvent.click(screen.getByRole("button", { name: /common\.(create|save)/ }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ desiredCondition: "mint", desiredConditionMin: "good" }),
    );
  });

  it("has no accessibility violations", async () => {
    const { container } = renderForm();
    expect(await axe(container)).toHaveNoViolations();
  });
});
