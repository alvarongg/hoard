import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { axe, toHaveNoViolations } from "jest-axe";
import { D3LineChart, type ChartSeries } from "./D3LineChart";

expect.extend(toHaveNoViolations);

const series: ChartSeries[] = [
  {
    key: "usd",
    label: "USD",
    color: "#16a34a",
    axis: "left",
    format: (v) => `US$${v}`,
    points: [
      { x: new Date("2026-01-01"), y: 10 },
      { x: new Date("2026-02-01"), y: 12 },
      { x: new Date("2026-03-01"), y: 11 },
    ],
  },
  {
    key: "ars",
    label: "ARS",
    color: "#2563eb",
    axis: "right",
    points: [
      { x: new Date("2026-01-01"), y: 10000 },
      { x: new Date("2026-02-01"), y: 13000 },
      { x: new Date("2026-03-01"), y: 12500 },
    ],
  },
];

describe("D3LineChart", () => {
  it("draws one path per series with an accessible title and a data table", async () => {
    const { container } = render(
      <D3LineChart series={series} title="Precio" />,
    );
    expect(screen.getByRole("img", { name: "Precio" })).toBeInTheDocument();
    expect(container.querySelectorAll("svg path")).toHaveLength(2);
    expect(container.querySelectorAll("svg circle")).toHaveLength(6);
    expect(screen.getByRole("table", { hidden: true })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("copes with a single point and with no data", () => {
    const single: ChartSeries[] = [
      {
        key: "a",
        label: "A",
        color: "#000",
        axis: "left",
        points: [{ x: new Date("2026-01-01"), y: 5 }],
      },
    ];
    const { container, rerender } = render(
      <D3LineChart series={single} title="t" />,
    );
    expect(container.querySelectorAll("svg circle")).toHaveLength(1);
    rerender(
      <D3LineChart series={[{ ...single[0]!, points: [] }]} title="t" />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("shows a guide line and tooltip for the active point and dims other series on legend hover", async () => {
    const { container } = render(<D3LineChart series={series} title="Precio" />);
    expect(container.querySelectorAll("svg line[stroke-dasharray]")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: /next|siguiente|charts.nextPoint/i }));
    expect(container.querySelectorAll("svg line[stroke-dasharray]")).toHaveLength(1);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    const ars = screen.getByText("ARS", { selector: "li" });
    const usd = screen.getByText("USD", { selector: "li" });
    await userEvent.hover(ars);
    expect(usd.style.opacity).not.toBe("1");
    expect(ars.style.opacity).toBe("1");
    await userEvent.unhover(ars);
    expect(usd.style.opacity).toBe("1");
  });
});
