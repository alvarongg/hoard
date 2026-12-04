import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { PriceWatchChart } from "./PriceWatchChart";
import type { PriceObservation } from "../../types/priceWatch";

expect.extend(toHaveNoViolations);

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

function obs(id: string, at: string, usd: number, extra?: Record<string, number | null>): PriceObservation {
  return {
    id, watchId: "w", observedAt: at, ok: true, error: null, nameText: null, priceText: null,
    stockText: null, price: usd, currency: "USD", inStock: null, priceUsd: usd,
    priceArs: usd * 1_234_567, extraPrices: extra ?? null, fxRate: 1, fxType: "blue",
  };
}

const data = [
  obs("1", "2026-11-01T10:00:00", 20, { loose: 20, cib: 35 }),
  obs("2", "2026-11-15T10:00:00", 25),
];

describe("PriceWatchChart", () => {
  it("shows an empty message without readings", () => {
    render(<PriceWatchChart observations={[]} />);
    expect(screen.getByText("priceWatch.noReadings")).toBeInTheDocument();
  });

  it("reserves left margin for wide ARS labels so the axis is not cut", () => {
    const { container } = render(<PriceWatchChart observations={data} source="pricecharting.com" />);
    const group = container.querySelector("svg > g");
    const left = Number(/translate\((\d+(?:\.\d+)?),/.exec(group?.getAttribute("transform") ?? "")?.[1]);
    // USD axis is the left one ("US$ 30.00" ≈ 9 chars). The widest label must fit inside the margin.
    const widest = Math.max(...Array.from(container.querySelectorAll("svg text[text-anchor='end']")).map((n) => n.textContent?.length ?? 0));
    expect(left).toBeGreaterThanOrEqual(widest * 6);
    expect(container.querySelector("svg")).toHaveClass("overflow-visible");
  });

  it("shows value, date, currency, condition and source in the tooltip on hover", async () => {
    const { container } = render(<PriceWatchChart observations={data} source="pricecharting.com" />);
    const point = container.querySelectorAll("svg circle")[0] as SVGCircleElement;
    await userEvent.hover(point.parentElement as Element);
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("USD");
    expect(tip).toHaveTextContent("01/11/2026");
    expect(tip).toHaveTextContent("priceWatch.tooltip.original");
    expect(tip).toHaveTextContent("globalPrice.conditions.cib");
    expect(tip).toHaveTextContent("pricecharting.com");
  });

  it("lets keyboard users walk the points with the previous/next buttons", async () => {
    const { container } = render(<PriceWatchChart observations={data} source="x.com" />);
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "charts.prevPoint" })).toHaveFocus();
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    expect(await screen.findByRole("tooltip")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
