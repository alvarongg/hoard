import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { RoiSection } from "./RoiSection";
import type { GroupPnl, PnlTotals, RoiReport } from "../../types/roi";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: { count?: number }) =>
      opts?.count !== undefined ? `${key}:${opts.count}` : key,
  }),
}));
vi.mock("../charts/RechartsPnl", () => ({ default: () => <div>chart</div> }));

const roiState = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  isError: false,
  refetch: vi.fn(),
}));
const csvMutate = vi.hoisted(() => vi.fn());
const requestedCurrencies = vi.hoisted(() => [] as string[]);

vi.mock("../../hooks/useRoiReport", () => ({
  useRoiReport: (currency: string) => {
    requestedCurrencies.push(currency);
    return roiState;
  },
  useRoiCsvDownload: () => ({ mutate: csvMutate, isPending: false, isError: false }),
}));

const totals: PnlTotals = {
  itemCount: 2, cost: "100.00", costBasis: "100.00", proceeds: "0.00",
  currentValue: "150.00", realizedPnl: "10.00", unrealizedPnl: "40.00",
  totalPnl: "50.00", roiPercentage: "50.00", realizedRoiPercentage: "10.00",
  unrealizedRoiPercentage: null,
};
const group: GroupPnl = { ...totals, groupId: "c1", groupName: "N64" };
const report: RoiReport = {
  currency: "USD", total: totals, byCollection: [group], byCategory: [group],
  items: [], incompleteItems: 0,
};

describe("RoiSection", () => {
  beforeEach(() => {
    roiState.data = report;
    roiState.isLoading = false;
    roiState.isError = false;
    csvMutate.mockClear();
    requestedCurrencies.length = 0;
  });

  it("shows totals and the ROI percentage", () => {
    render(<RoiSection />);
    expect(screen.getAllByText(/\+50[.,]0\s?%/).length).toBeGreaterThan(0);
    expect(screen.getByText("40.00 USD")).toBeInTheDocument();
  });

  it("shows N/A text when a ROI is not available", () => {
    render(<RoiSection />);
    expect(screen.getAllByText("stats.roiUnavailable").length).toBeGreaterThan(0);
  });

  it("exports CSV in the selected currency", async () => {
    render(<RoiSection />);
    await userEvent.click(screen.getByRole("button", { name: "roi.exportCsv" }));
    expect(csvMutate).toHaveBeenCalledWith("USD");
  });

  it("requests the report in ARS when the currency changes", async () => {
    render(<RoiSection />);
    await userEvent.selectOptions(screen.getByLabelText("roi.currency"), "ARS");
    expect(requestedCurrencies).toContain("ARS");
  });

  it("warns about excluded items", () => {
    roiState.data = { ...report, incompleteItems: 3 };
    render(<RoiSection />);
    expect(screen.getByRole("status")).toHaveTextContent("roi.incomplete:3");
  });

  it("shows an error with retry", async () => {
    roiState.data = undefined;
    roiState.isError = true;
    render(<RoiSection />);
    await userEvent.click(screen.getByRole("button", { name: "common.retry" }));
    expect(roiState.refetch).toHaveBeenCalled();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<RoiSection />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
