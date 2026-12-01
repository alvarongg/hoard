import { describe, it, expect, vi, afterEach } from "vitest";
import { reportsApi } from "./reportsApi";

describe("reportsApi", () => {
  afterEach(() => vi.restoreAllMocks());

  it("downloads the insurance PDF with collection and currency in the query", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(["%PDF"]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    await reportsApi.downloadInsurancePdf("c1", "ARS");
    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("/reports/insurance?");
    expect(url).toContain("collection_id=c1");
    expect(url).toContain("currency=ARS");
    expect(url).toContain("format=pdf");
  });

  it("rejects when the server answers with an error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("x", { status: 404 })));
    await expect(reportsApi.downloadRoiCsv("USD")).rejects.toThrow("Report failed: 404");
  });
});
