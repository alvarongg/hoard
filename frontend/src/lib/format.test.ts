import { describe, expect, it } from "vitest";
import { formatCountryName, formatDate, formatDateTime, formatNumber, parseApiDate } from "./format";

describe("format helpers", () => {
  it("formats date-only strings as dd/mm/yyyy in Spanish", () => {
    expect(formatDate("2026-12-03", "es")).toBe("03/12/2026");
  });
  it("uses the language locale for numbers", () => {
    expect(formatNumber(58146, "en")).toBe("58,146");
    expect(formatNumber(58146, "de")).toBe("58.146");
  });
  it("returns a dash for empty or invalid values", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDateTime("nope", "es")).toBe("—");
    expect(formatNumber(undefined)).toBe("—");
  });
  it("reads naive timestamps as UTC", () => {
    expect(parseApiDate("2026-12-03T10:00:00")?.toISOString()).toBe("2026-12-03T10:00:00.000Z");
  });
  it("includes the time in formatDateTime", () => {
    expect(formatDateTime("2026-12-03T10:05:00Z", "es")).toMatch(/^03\/12\/2026,? \d{2}:\d{2}$/);
    expect(formatDateTime("2026-12-03T10:05:00Z", "es")).not.toMatch(/m\./);
  });
});

describe("amountOrDash", () => {
  it("returns a dash for missing or zero amounts", async () => {
    const { amountOrDash } = await import("./format");
    expect(amountOrDash("0.00", "USD")).toBe("—");
    expect(amountOrDash(null)).toBe("—");
    expect(amountOrDash("")).toBe("—");
  });

  it("returns the amount with its currency otherwise", async () => {
    const { amountOrDash } = await import("./format");
    expect(amountOrDash("17.86", "USD")).toBe("17.86 USD");
    expect(amountOrDash("17.86")).toBe("17.86");
  });
});

describe("pnlOrDash", () => {
  it("returns a dash for zero without ROI and the figure otherwise", async () => {
    const { pnlOrDash } = await import("./format");
    expect(pnlOrDash("0.00", null)).toBe("—");
    expect(pnlOrDash("0.00", "0.0")).toBe("0.00");
    expect(pnlOrDash("12.50", null)).toBe("12.50");
  });
});

describe("formatCountryName", () => {
  it("names the country in the requested language", () => {
    expect(formatCountryName("AR", "es")).toBe("Argentina");
    expect(formatCountryName("DE", "es")).toBe("Alemania");
    expect(formatCountryName("DE", "en")).toBe("Germany");
  });
  it("falls back to the code or a dash", () => {
    expect(formatCountryName("zz-invalid-code", "en")).toBe("zz-invalid-code");
    expect(formatCountryName(null, "en")).toBe("—");
  });
});
