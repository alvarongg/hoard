import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { CurrencyChangeField } from "./CurrencyChangeField";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) =>
      opts ? `${key} ${Object.values(opts).join(" ")}` : key,
    i18n: { language: "en" },
  }),
}));
vi.mock("../../hooks/useFx", () => ({
  useFx: () => ({ latestRate: 1000, settings: { baseCurrency: "USD" } }),
}));

function Harness({ onChange, amount = 95000, currency = "ARS" }: {
  onChange: (n: { currency: string; amount?: number }) => void;
  amount?: number | null;
  currency?: string;
}) {
  const [cur, setCur] = useState(currency);
  return (
    <CurrencyChangeField
      label="Currency"
      currency={cur}
      amount={amount}
      onChange={(next) => {
        setCur(next.currency);
        onChange(next);
      }}
    />
  );
}

describe("CurrencyChangeField", () => {
  it("relabels by default: the amount is left untouched", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(onChange).toHaveBeenLastCalledWith({ currency: "USD", amount: undefined });
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it("converts at the current rate when the box is ticked and shows a preview", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "USD");
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith({ currency: "USD", amount: 95 });
    expect(screen.getByText(/currencyChange.preview/)).toBeInTheDocument();
  });

  it("restores the original amount when the box is unticked", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "USD");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith({ currency: "USD", amount: 95000 });
  });

  it("disables conversion for pairs without an exchange rate", async () => {
    render(<Harness onChange={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "EUR");
    expect(screen.getByRole("checkbox")).toBeDisabled();
    expect(screen.getByText("currencyChange.noRate")).toBeInTheDocument();
  });

  it("shows no conversion option when there is no amount", async () => {
    render(<Harness onChange={vi.fn()} amount={null} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<Harness onChange={vi.fn()} />);
    await userEvent.selectOptions(screen.getByLabelText("Currency"), "USD");
    expect(await axe(container)).toHaveNoViolations();
  });
});
