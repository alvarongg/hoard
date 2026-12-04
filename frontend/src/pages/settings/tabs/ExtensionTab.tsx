import { formatDateTime } from "../../../lib/format";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { Button } from "../../../components/ui/shadcn/button";
import { Badge } from "../../../components/ui/shadcn/badge";
import { authApi } from "../../../services/authApi";
import {
  isOlderVersion,
  linkExtension,
  MIN_RECAPTURE_VERSION,
  pingExtension,
  type ExtensionStatus,
} from "../../../lib/extensionLink";
import type { ApiTokenCreated } from "../../../types/auth";

const TOKENS_KEY = ["tokens"] as const;

export function ExtensionTab() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState("Chrome");
  const [fresh, setFresh] = useState<ApiTokenCreated | null>(null);
  const [linkResult, setLinkResult] = useState<"ok" | "fail" | null>(null);
  const [status, setStatus] = useState<ExtensionStatus | null>(null);

  useEffect(() => {
    let alive = true;
    void pingExtension().then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, [linkResult]);

  const tokens = useQuery({ queryKey: TOKENS_KEY, queryFn: authApi.listTokens });
  const create = useMutation({
    mutationFn: () => authApi.createToken(name.trim() || "Chrome", "extension"),
    onSuccess: (created) => {
      setFresh(created);
      setLinkResult(null);
      void qc.invalidateQueries({ queryKey: TOKENS_KEY });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => authApi.revokeToken(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: TOKENS_KEY }),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  async function link() {
    if (!fresh) return;
    setLinkResult((await linkExtension(fresh.token, window.location.origin)) ? "ok" : "fail");
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("extension.title")}</CardTitle>
          <CardDescription>{t("extension.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            {status === null ? (
              "…"
            ) : status.installed ? (
              <Badge variant={status.linked ? "success" : "warning"}>
                {status.linked ? t("extension.linked") : t("extension.installedNotLinked")}
                {status.version ? ` v${status.version}` : ""}
              </Badge>
            ) : (
              <Badge variant="secondary">{t("extension.notDetected")}</Badge>
            )}
          </p>
          {status?.installed && isOlderVersion(status.version) && (
            <p role="alert" className="text-warning-fg">
              {t("extension.outdated", { version: status.version ?? "?", minimum: MIN_RECAPTURE_VERSION })}
            </p>
          )}
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <a href="/downloads/hoard-price-watch.zip" className="text-accent-fg underline" download>
                {t("extension.download")}
              </a>{" "}
              {t("extension.installHint")}
            </li>
            <li>{t("extension.stepToken")}</li>
            <li>{t("extension.stepUse")}</li>
          </ol>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("extension.tokens")}</CardTitle>
          <CardDescription>{t("extension.tokensHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={onSubmit} className="flex flex-wrap items-end gap-3">
            <label className="text-sm">
              <span className="mb-1 block font-medium">{t("extension.tokenName")}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                className="rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <Button requiresWrite type="submit" disabled={create.isPending}>
              {t("extension.createToken")}
            </Button>
          </form>

          {fresh && (
            <div role="status" className="rounded-md border border-warning p-3 text-sm">
              <p className="font-medium">{t("extension.copyNow")}</p>
              <code className="mt-1 block break-all rounded bg-surface-muted p-2">{fresh.token}</code>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void navigator.clipboard?.writeText(fresh.token)}
                >
                  {t("extension.copy")}
                </Button>
                <Button requiresWrite size="sm" onClick={() => void link()}>
                  {t("extension.linkOneClick")}
                </Button>
                {linkResult === "ok" && <span className="text-success-fg">{t("extension.linkedOk")}</span>}
                {linkResult === "fail" && (
                  <span role="alert" className="text-danger-fg">
                    {t("extension.linkFailed")}
                  </span>
                )}
              </div>
            </div>
          )}

          <ul className="divide-y divide-border">
            {(tokens.data ?? []).map((tk) => (
              <li key={tk.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>
                  <span className="font-medium">{tk.name}</span>{" "}
                  <code className="text-content-muted">{tk.tokenPrefix}…</code>{" "}
                  <span className="text-content-muted">
                    {tk.lastUsedAt
                      ? t("extension.lastUsed", { when: formatDateTime(tk.lastUsedAt) })
                      : t("extension.neverUsed")}
                  </span>
                </span>
                <Button requiresWrite size="sm" variant="ghost" onClick={() => revoke.mutate(tk.id)}>
                  {t("extension.revoke")}
                </Button>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
