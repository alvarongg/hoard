import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { WatchComparison } from "./WatchComparison";
import { WatchConditionFields } from "./WatchConditionFields";
import { buildPatch, formFromWatch } from "./watchEditForm";
import type { PriceWatch, WatchComparison as Comparison } from "../../types/priceWatch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => (o ? `${key}|${JSON.stringify(o)}` : key),
  }),
}));

const base: Comparison = { status: "ok", key: "box_only", tolerancePct: 5, referencePrice: 50 };

describe("WatchComparison", () => {
  it("shows a below verdict with the absolute percentage", () => {
    render(<WatchComparison comparison={{ ...base, verdict: "below", pct: -12 }} />);
    const chip = screen.getByRole("status");
    expect(chip).toHaveTextContent("priceWatch.compare.verdict.below");
    expect(chip).toHaveTextContent('"pct":"12.0"');
    expect(chip).toHaveTextContent("globalPrice.conditions.boxOnly");
  });

  it("shows above and match verdicts", () => {
    const { rerender } = render(<WatchComparison comparison={{ ...base, verdict: "above", pct: 20 }} />);
    expect(screen.getByRole("status")).toHaveTextContent("verdict.above");
    rerender(<WatchComparison comparison={{ ...base, verdict: "match", pct: 1 }} />);
    expect(screen.getByRole("status")).toHaveTextContent("verdict.match");
  });

  it("flags an old reference with its date", () => {
    render(
      <WatchComparison
        comparison={{ ...base, verdict: "below", pct: -10, referenceDate: "2026-10-01", referenceAgeDays: 60, referenceStale: true }}
      />,
    );
    expect(screen.getByText(/referenceStale/)).toBeInTheDocument();
  });

  it("links to the PriceCharting URL editor when there is no reference", () => {
    render(<WatchComparison comparison={{ status: "no_reference", key: "cib", tolerancePct: 5 }} />);
    expect(screen.getByRole("link", { name: "priceWatch.compare.editUrl" })).toHaveAttribute("href", "#pcu-wishlist");
  });

  it("hides the missing-condition hint in compact mode and renders nothing without data", () => {
    const { container, rerender } = render(
      <WatchComparison compact comparison={{ status: "no_condition", key: null, tolerancePct: 5 }} />,
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<WatchComparison comparison={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<WatchComparison comparison={{ ...base, verdict: "below", pct: -12 }} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("WatchConditionFields", () => {
  it("emits the chosen condition and enables completeness only for used items", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<WatchConditionFields condition="" completeness="" onChange={onChange} />);
    expect(screen.getByLabelText("priceWatch.condition.completeness")).toBeDisabled();
    await userEvent.selectOptions(screen.getByLabelText("priceWatch.condition.condition"), "used");
    expect(onChange).toHaveBeenCalledWith("used", "");
    rerender(<WatchConditionFields condition="used" completeness="" onChange={onChange} />);
    await userEvent.selectOptions(screen.getByLabelText("priceWatch.condition.completeness"), "loose");
    expect(onChange).toHaveBeenLastCalledWith("used", "loose");
  });

  it("applies the suggestion only when the user clicks it", async () => {
    const onChange = vi.fn();
    render(
      <WatchConditionFields
        condition="" completeness="" onChange={onChange}
        suggestion={{ condition: "used", completeness: "complete" }}
      />,
    );
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "priceWatch.condition.apply" }));
    expect(onChange).toHaveBeenCalledWith("used", "complete");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(
      <WatchConditionFields condition="used" completeness="loose" onChange={vi.fn()} />,
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("buildPatch condition", () => {
  const watch = {
    id: "w", wishlistItemId: "i", url: "https://s.example.com/p", domain: "s.example.com",
    selectors: {}, intervalMinutes: 360, enabled: true, itemCondition: "used", itemCompleteness: "loose",
  } as unknown as PriceWatch;

  it("sends only the condition fields that changed, and '' to clear", () => {
    const form = { ...formFromWatch(watch), itemCondition: "sealed" as const, itemCompleteness: "" as const };
    const built = buildPatch(watch, form);
    expect(built).toEqual({ ok: true, patch: { itemCondition: "sealed", itemCompleteness: "" } });
  });

  it("reports no changes when untouched", () => {
    expect(buildPatch(watch, formFromWatch(watch)).ok).toBe(false);
  });
});
