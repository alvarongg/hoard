import { useEffect } from "react";
import { Navigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ErrorMessage } from "../components/ui/ErrorMessage";
import { LoadingSpinner } from "../components/ui/LoadingSpinner";
import { locationsApi } from "../services/locationsApi";
import type { LabelKind, ResolvedTarget } from "../types/location";

interface LandingPageProps {
  kind: LabelKind;
}

/** Target of a scanned QR label (/l/<id>, /i/<id>): resolves and redirects. */
export function LandingPage({ kind }: LandingPageProps) {
  const { t } = useTranslation();
  const { id = "" } = useParams<{ id: string }>();
  const target = useQuery<ResolvedTarget, Error>({
    queryKey: ["resolve", kind, id],
    queryFn: () => locationsApi.resolve(kind, id),
    retry: false,
  });

  useEffect(() => {
    document.title = t("labels.opening");
  }, [t]);

  if (target.isLoading) return <LoadingSpinner />;
  if (target.isError || !target.data) {
    return <ErrorMessage message={t("labels.notFound")} />;
  }
  return <Navigate to={target.data.path} replace />;
}
