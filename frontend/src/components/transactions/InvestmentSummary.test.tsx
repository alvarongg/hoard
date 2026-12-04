import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { InvestmentSummary } from "./InvestmentSummary";
import type { ItemInvestment } from "../../types/transaction";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const investment: ItemInvestment = {
  realInvested: "30000.00",
  totalOutflow: "30000.00",
  totalInflow: "0.00",
  currentMarketValue: null,
  roiPercentage: null,
  source: "transactions",
  currency: "USD",
  incomplete: false,
};

describe("InvestmentSummary", () => {
  it("formats amounts as currency instead of raw decimals", () => {
    render(<InvestmentSummary investment={investment} currency="USD" />);
    expect(screen.getAllByText("$30,000.00").length).toBeGreaterThan(0);
    expect(screen.queryByText("30000.00")).not.toBeInTheDocument();
  });

  it("labels amounts with the investment's own (display) currency, not the item's", () => {
    render(<InvestmentSummary investment={investment} currency="ARS" />);
    expect(screen.getAllByText("$30,000.00").length).toBeGreaterThan(0);
    expect(screen.queryByText(/ARS/)).not.toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<InvestmentSummary investment={investment} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
