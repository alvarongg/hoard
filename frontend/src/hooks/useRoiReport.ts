import { useMutation, useQuery } from "@tanstack/react-query";
import { reportsApi } from "../services/reportsApi";
import type { ReportCurrency, RoiReport } from "../types/roi";

export function useRoiReport(currency: ReportCurrency) {
  return useQuery<RoiReport, Error>({
    queryKey: ["roi-report", currency],
    queryFn: () => reportsApi.roi(currency),
  });
}

export function useRoiCsvDownload() {
  return useMutation<void, Error, ReportCurrency>({
    mutationFn: (currency) => reportsApi.downloadRoiCsv(currency),
  });
}

interface InsuranceRequest {
  collectionId: string;
  currency: ReportCurrency;
  format: "pdf" | "html";
}

export function useInsuranceReport() {
  return useMutation<void, Error, InsuranceRequest>({
    mutationFn: ({ collectionId, currency, format }) =>
      format === "pdf"
        ? reportsApi.downloadInsurancePdf(collectionId, currency)
        : reportsApi.openInsurancePrintable(collectionId, currency),
  });
}
