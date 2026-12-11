import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { CountrySelect, CurrencySelect, LanguageSelect } from "./index";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

describe("CurrencySelect", () => {
  it("lists common and all currencies as 'CODE -- name' and reports the selection", async () => {
    const onChange = vi.fn();
    render(<CurrencySelect label="Currency" value="USD" onChange={onChange} />);
    const select = screen.getByLabelText("Currency");
    expect(screen.getByRole("group", { name: "ui.currencySelect.common" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "ui.currencySelect.all" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /^ARS -- / })).toBeInTheDocument();
    await userEvent.selectOptions(select, "EUR");
    expect(onChange).toHaveBeenCalledWith("EUR");
  });

  it("keeps a saved code outside ISO 4217 as the current option", () => {
    render(<CurrencySelect label="Currency" value="XYZ" onChange={vi.fn()} />);
    expect(screen.getByLabelText("Currency")).toHaveValue("XYZ");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <CurrencySelect label="Currency" value="USD" onChange={vi.fn()} error="Required" />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("CountrySelect", () => {
  it("maps a legacy country name to its ISO code", () => {
    render(<CountrySelect label="Country" value="Japan" onChange={vi.fn()} includeEmpty />);
    expect(screen.getByLabelText("Country")).toHaveValue("JP");
  });

  it("stores the 2-letter code and offers an empty option", async () => {
    const onChange = vi.fn();
    render(<CountrySelect label="Country" value="" onChange={onChange} includeEmpty />);
    await userEvent.selectOptions(screen.getByLabelText("Country"), "AR");
    expect(onChange).toHaveBeenCalledWith("AR");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<CountrySelect label="Country" value="AR" onChange={vi.fn()} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("LanguageSelect", () => {
  it("lists ISO 639-1 languages and reports the selection", async () => {
    const onChange = vi.fn();
    render(<LanguageSelect label="Language" value="en" onChange={onChange} disabled={false} />);
    await userEvent.selectOptions(screen.getByLabelText("Language"), "ja");
    expect(onChange).toHaveBeenCalledWith("ja");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<LanguageSelect label="Language" value="es" onChange={vi.fn()} required />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
