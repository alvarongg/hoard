import { describe, expect, it } from "vitest";
import { formatBytes, warrantyStatus } from "./warranty";

const TODAY = new Date(2026, 11, 1); // 2026-12-01 local

describe("warrantyStatus", () => {
  it("returns none without a date", () => {
    expect(warrantyStatus(null, TODAY)).toEqual({ state: "none", daysLeft: null });
    expect(warrantyStatus("garbage", TODAY).state).toBe("none");
  });

  it("flags a warranty ending within 30 days as expiringSoon", () => {
    expect(warrantyStatus("2026-12-11", TODAY)).toEqual({ state: "expiringSoon", daysLeft: 10 });
    expect(warrantyStatus("2026-12-01", TODAY)).toEqual({ state: "expiringSoon", daysLeft: 0 });
  });

  it("returns active beyond 30 days", () => {
    expect(warrantyStatus("2027-06-01", TODAY).state).toBe("active");
  });

  it("returns expired with negative days after the date", () => {
    expect(warrantyStatus("2026-11-30", TODAY)).toEqual({ state: "expired", daysLeft: -1 });
  });
});

describe("formatBytes", () => {
  it("formats bytes, kilobytes and megabytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.0 MB");
  });
});
