import { render, screen } from "@testing-library/react";
import { axe, toHaveNoViolations } from "jest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StatsChartsGrid } from "./StatsChartsGrid";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.charts ? `${key}:${String(opts.charts)}` : key),
  }),
}));

interface FakeQuery {
  data: unknown;
  isLoading: boolean;
  error: Error | null;
  refetch: () => void;
}

const state: { valuation: FakeQuery; categories: FakeQuery; timeline: FakeQuery } = {
  valuation: { data: undefined, isLoading: false, error: null, refetch: vi.fn() },
  categories: { data: undefined, isLoading: false, error: null, refetch: vi.fn() },
  timeline: { data: undefined, isLoading: false, error: null, refetch: vi.fn() },
};

vi.mock("../../hooks/useStats", () => ({
  useValuationStats: () => state.valuation,
  useCategoryStats: () => state.categories,
  useTimelineStats: () => state.timeline,
}));

function settle(valuation: unknown, categories: unknown, timeline: unknown) {
  state.valuation = { ...state.valuation, data: valuation, isLoading: false };
  state.categories = { ...state.categories, data: categories, isLoading: false };
  state.timeline = { ...state.timeline, data: timeline, isLoading: false };
}

describe("StatsChartsGrid", () => {
  beforeEach(() => settle(undefined, undefined, undefined));

  it("collapses four empty charts into one compact status row", () => {
    settle({ totalInvested: "0", currentValue: "0" }, [], []);
    render(<StatsChartsGrid />);
    expect(screen.getByRole("status")).toHaveTextContent("r26b.stats.chartsEmpty");
    expect(screen.queryByText("charts.noData")).not.toBeInTheDocument();
  });

  it("keeps the chart grid when at least one chart has data", () => {
    settle({ totalInvested: "83.57", currentValue: "0" }, [], []);
    render(<StatsChartsGrid />);
    expect(screen.queryByText("r26b.stats.chartsEmpty")).not.toBeInTheDocument();
    expect(screen.getAllByText("charts.investmentVsValue").length).toBeGreaterThan(0);
    // The three empty charts collapse into one row that names them.
    expect(screen.getByRole("status")).toHaveTextContent(
      "r26b.stats.chartsEmptySome:charts.categoryDistribution, charts.valuationOverTime, charts.acquisitionTimeline",
    );
    expect(screen.queryByText("charts.noData")).not.toBeInTheDocument();
  });

  it("does not collapse while data is still loading", () => {
    state.valuation = { ...state.valuation, isLoading: true };
    render(<StatsChartsGrid />);
    expect(screen.queryByText("r26b.stats.chartsEmpty")).not.toBeInTheDocument();
  });

  it("has no accessibility violations in the collapsed state", async () => {
    settle({ totalInvested: "0", currentValue: "0" }, [], []);
    const { container } = render(<StatsChartsGrid />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
