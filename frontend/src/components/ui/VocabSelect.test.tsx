import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "jest-axe";
import { describe, expect, it, vi } from "vitest";
import { CONDITION_OPTIONS, PRICE_CONDITION_OPTIONS } from "../../lib/conditions";
import { VocabSelect } from "./VocabSelect";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, string>) => (opts ? `${key}:${opts.value}` : key),
  }),
}));

describe("VocabSelect", () => {
  it("reports the chosen value", async () => {
    const onChange = vi.fn();
    render(<VocabSelect label="Condition" value="" onChange={onChange} options={CONDITION_OPTIONS} />);
    await userEvent.selectOptions(screen.getByLabelText("Condition"), "near_mint");
    expect(onChange).toHaveBeenCalledWith("near_mint");
  });

  it("offers an empty option that can be reselected", async () => {
    const onChange = vi.fn();
    render(<VocabSelect label="Condition" value="good" onChange={onChange} options={CONDITION_OPTIONS} />);
    await userEvent.selectOptions(screen.getByLabelText("Condition"), "");
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("keeps a stored value outside the list as a legacy option", () => {
    render(<VocabSelect label="Condition" value="used" onChange={vi.fn()} options={CONDITION_OPTIONS} />);
    expect(screen.getByLabelText("Condition")).toHaveValue("used");
    expect(screen.getByRole("option", { name: "vocab.legacyValue:used" })).toBeInTheDocument();
  });

  it("groups the two vocabularies when both labels are given", () => {
    render(
      <VocabSelect
        label="Condition" value="cib" onChange={vi.fn()}
        options={PRICE_CONDITION_OPTIONS} mainGroupLabel="Market"
        extraOptions={CONDITION_OPTIONS} extraGroupLabel="Collector"
      />,
    );
    expect(screen.getByRole("group", { name: "Market" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Collector" })).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <VocabSelect label="Condition" value="good" onChange={vi.fn()} options={CONDITION_OPTIONS} error="Required" />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
