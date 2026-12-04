import { describe, expect, it } from "vitest";
import { initialSelection, isSelected, summarize, summaryText, toggle } from "@/content/captureFlow";

describe("captureFlow", () => {
  it("toggle agrega y quita conservando el orden", () => {
    let s = initialSelection(["a", "a", "b"]);
    expect(s.urls).toEqual(["a", "b"]);
    s = toggle(s, "c");
    s = toggle(s, "a");
    expect(s.urls).toEqual(["b", "c"]);
    expect(isSelected(s, "c")).toBe(true);
    expect(isSelected(s, "a")).toBe(false);
  });
  it("resume enviadas, repetidas y con error", () => {
    const s = summarize([
      { ok: true, via: "background", bytes: 1 },
      { ok: false, kind: "duplicate", error: "x" },
      { ok: false, kind: "fetch_failed", error: "y" },
    ]);
    expect(s).toEqual({ sent: 1, duplicates: 1, failed: 1 });
    expect(summaryText(s)).toBe("1 enviada, 1 repetida, 1 con error");
    expect(summaryText({ sent: 2, duplicates: 0, failed: 0 })).toBe("2 enviadas");
  });
});
