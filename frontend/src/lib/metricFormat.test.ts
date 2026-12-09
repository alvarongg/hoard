import { describe, expect, it } from "vitest";
import { formatPercent } from "./formatPercent";
import { decimalMetric, formatInteger, percentMetric } from "./metricFormat";

describe("metricFormat", () => {
  it("keeps the decimals of the API string", () => {
    const spec = decimalMetric("12.50");
    expect(spec?.value).toBe(12.5);
    expect(spec?.format(12.5)).toBe("12.50");
    expect(decimalMetric("7")?.format(7)).toBe("7");
  });

  it("returns undefined for non numeric input", () => {
    expect(decimalMetric("n/a")).toBeUndefined();
    expect(percentMetric("x")).toBeUndefined();
  });

  it("formats signed percentages", () => {
    const spec = percentMetric("-3.2");
    expect(spec?.signed).toBe(true);
    expect(spec?.format(-3.2)).toBe(formatPercent(-3.2));
  });

  it("rounds integers", () => {
    expect(formatInteger(3.6)).toBe("4");
  });
});

describe("metricFormat suffix and sign", () => {
  it("adds a currency suffix and a sign flag", async () => {
    const { withSuffix, signedDecimalMetric, decimalMetric: dec } = await import("./metricFormat");
    expect(withSuffix(dec("5.00"), "USD")?.format(5)).toBe("5.00 USD");
    expect(withSuffix(undefined, "USD")).toBeUndefined();
    expect(signedDecimalMetric("-1.5")?.signed).toBe(true);
    expect(signedDecimalMetric("x")).toBeUndefined();
    const fmt = signedDecimalMetric("0.00")!.format;
    expect(fmt(1.234)).toBe("+1.23");
    expect(fmt(-1.234)).toBe("-1.23");
    expect(fmt(-0)).toBe("0.00");
    expect(fmt(-0.001)).toBe("0.00");
  });
});
