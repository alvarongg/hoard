import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { StockBadge } from "./StockBadge";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, o?: Record<string, unknown>) => (o ? `${key}|${JSON.stringify(o)}` : key),
  }),
}));

describe("StockBadge", () => {
  it("renders nothing for an unknown status", () => {
    const { container } = render(<StockBadge status="unknown" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the status with the quantity when known", () => {
    render(<StockBadge status="low" quantity={2} />);
    expect(screen.getByText(/priceWatch.stock.withQuantity/)).toHaveTextContent('"count":2');
  });

  it("shows only the status without a quantity", () => {
    render(<StockBadge status="last_one" />);
    expect(screen.getByText("priceWatch.stock.status.last_one")).toBeInTheDocument();
  });

  it("does not show a quantity for out of stock", () => {
    render(<StockBadge status="out_of_stock" quantity={0} />);
    expect(screen.getByText("priceWatch.stock.status.out_of_stock")).toBeInTheDocument();
  });

  it("explains why it was detected", () => {
    render(<StockBadge status="low" quantity={2} source="text" reason="only 2 left" showReason />);
    expect(screen.getByText(/priceWatch.stock.detected/)).toHaveTextContent("only 2 left");
  });

  it("has no accessibility violations", async () => {
    const { container } = render(<StockBadge status="low" quantity={3} source="text" reason="3 left" showReason />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
