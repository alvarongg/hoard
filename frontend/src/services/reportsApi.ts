import { API_BASE_URL, fetchApi } from "./api";
import type { ReportCurrency, RoiReport } from "../types/roi";

export type InsuranceFormat = "pdf" | "html";

function insuranceQuery(
  collectionId: string,
  currency: ReportCurrency,
  format: InsuranceFormat,
): string {
  const params = new URLSearchParams({
    collection_id: collectionId,
    currency,
    format,
  });
  return `/reports/insurance?${params.toString()}`;
}

async function fetchBlob(endpoint: string): Promise<Blob> {
  const response = await fetch(`${API_BASE_URL}${endpoint}`);
  if (!response.ok) {
    throw new Error(`Report failed: ${response.status}`);
  }
  return response.blob();
}

function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const reportsApi = {
  roi: (currency: ReportCurrency): Promise<RoiReport> =>
    fetchApi<RoiReport>(`/reports/roi?currency=${currency}`),

  downloadRoiCsv: async (currency: ReportCurrency): Promise<void> =>
    saveBlob(await fetchBlob(`/reports/roi.csv?currency=${currency}`), "roi-report.csv"),

  downloadInsurancePdf: async (
    collectionId: string,
    currency: ReportCurrency,
  ): Promise<void> =>
    saveBlob(
      await fetchBlob(insuranceQuery(collectionId, currency, "pdf")),
      "insurance-report.pdf",
    ),

  /** Opens the printable HTML version in a new tab (fallback when PDF is not wanted). */
  openInsurancePrintable: async (
    collectionId: string,
    currency: ReportCurrency,
  ): Promise<void> => {
    const html = await fetchBlob(insuranceQuery(collectionId, currency, "html"));
    window.open(URL.createObjectURL(html), "_blank", "noopener");
  },
};
