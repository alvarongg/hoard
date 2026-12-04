import { formatDateTime } from "../../lib/format";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/shadcn/card";
import { Modal } from "../../components/ui/Modal";
import { ApiError, fetchApi } from "../../services/api";

interface BackupRef {
  filename: string;
  createdAt: string;
}

interface Challenge {
  challengeId: string;
  a: number;
  b: number;
  phrase: string;
  expiresIn: number;
  counts: { collections: number; items: number; wishlist: number; photos: number; priceWatches: number };
  latestBackup: BackupRef | null;
}

interface WipeBackup {
  backup: BackupRef;
  downloadUrl: string;
}

interface WipeResult {
  deleted: Record<string, number>;
  backup: string;
}

type Step = "idle" | "confirm" | "final" | "done";

/** Start a browser download of a same-origin URL (the session cookie goes along). */
function downloadFile(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Delete the whole collection. Confirmations, all re-checked by the server: typed
 * phrase, the result of a random sum, a fresh backup generated right then and
 * downloaded by the admin, and a final button. Without the downloaded backup nothing
 * is deleted.
 */
export function WipeCollectionCard() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [step, setStep] = useState<Step>("idle");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [phrase, setPhrase] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WipeResult | null>(null);
  const [backup, setBackup] = useState<WipeBackup | null>(null);
  const [downloaded, setDownloaded] = useState(false);

  const phraseOk = challenge !== null && phrase.trim().toUpperCase() === challenge.phrase;
  const answerOk = challenge !== null && answer.trim() === String(challenge.a + challenge.b);

  function resetFlow() {
    setChallenge(null);
    setPhrase("");
    setAnswer("");
    setBackup(null);
    setDownloaded(false);
  }

  function close() {
    setStep(result ? "done" : "idle");
    setError(null);
    resetFlow();
  }

  function body() {
    return JSON.stringify({
      challenge_id: challenge?.challengeId,
      answer: Number(answer.trim()),
      phrase,
    });
  }

  async function start() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setChallenge(await fetchApi<Challenge>("/admin/collection-wipe/challenge", { method: "POST" }));
      setStep("confirm");
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  function fail(e: unknown) {
    // Any server refusal burns the challenge: start over.
    setError(e instanceof ApiError ? e.detail : t("common.error"));
    setStep("idle");
    resetFlow();
  }

  async function makeBackup() {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const made = await fetchApi<WipeBackup>("/admin/collection-wipe/backup", {
        method: "POST",
        body: body(),
      });
      setBackup(made);
      downloadFile(made.downloadUrl, made.backup.filename);
      setDownloaded(true);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  async function wipe() {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetchApi<WipeResult>("/admin/collection-wipe", { method: "POST", body: body() });
      setResult(r);
      await qc.invalidateQueries();
      setStep("done");
      resetFlow();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-danger">
      <CardHeader>
        <CardTitle className="text-danger-fg">{t("wipe.title")}</CardTitle>
        <CardDescription>{t("wipe.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button requiresWrite variant="destructive" disabled={busy} onClick={() => void start()}>
          {t("wipe.start")}
        </Button>
        {error && step === "idle" && (
          <p role="alert" className="text-sm text-danger-fg">
            {error}
          </p>
        )}
        {step === "done" && result && (
          <p role="status" className="text-sm">
            {t("wipe.done", {
              items: result.deleted.items ?? 0,
              collections: result.deleted.collections ?? 0,
              backup: result.backup,
            })}
          </p>
        )}
      </CardContent>

      <Modal
        isOpen={(step === "confirm" || step === "final") && challenge !== null}
        onClose={close}
        title={step === "final" ? t("wipe.finalTitle") : t("wipe.title")}
      >
        {challenge && step === "confirm" && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (phraseOk && answerOk) setStep("final");
            }}
          >
            <p className="text-sm">
              {t("wipe.willDelete", {
                collections: challenge.counts.collections,
                items: challenge.counts.items,
                wishlist: challenge.counts.wishlist,
                photos: challenge.counts.photos,
              })}
            </p>
            <p className="text-sm text-content-muted">{t("wipe.kept")}</p>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">
                {t("wipe.typePhrase", { phrase: challenge.phrase })}
              </span>
              <input
                value={phrase}
                onChange={(e) => setPhrase(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">
                {t("wipe.solveSum", { a: challenge.a, b: challenge.b })}
              </span>
              <input
                inputMode="numeric"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                autoComplete="off"
                className="w-32 rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={close}>
                {t("common.cancel")}
              </Button>
              <Button requiresWrite type="submit" variant="destructive" disabled={!phraseOk || !answerOk}>
                {t("wipe.next")}
              </Button>
            </div>
          </form>
        )}
        {challenge && step === "final" && (
          <div className="space-y-4">
            <section aria-labelledby="wipe-backup-title" className="space-y-2 rounded-md border border-border p-3">
              <h3 id="wipe-backup-title" className="font-medium">
                {t("wipe.backupStep")}
              </h3>
              <p className="text-sm text-content-muted">
                {challenge.latestBackup
                  ? t("wipe.backupExisting", {
                      file: challenge.latestBackup.filename,
                      date: formatDateTime(challenge.latestBackup.createdAt),
                    })
                  : t("wipe.backupNone")}
              </p>
              {!backup ? (
                <Button requiresWrite onClick={() => void makeBackup()} disabled={busy}>
                  {busy ? t("wipe.backupMaking") : t("wipe.backupMake")}
                </Button>
              ) : (
                <div role="status" className="flex flex-wrap items-center gap-2 text-sm">
                  <span>{t("wipe.backupReady", { file: backup.backup.filename })}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => downloadFile(backup.downloadUrl, backup.backup.filename)}
                  >
                    {t("wipe.backupAgain")}
                  </Button>
                </div>
              )}
            </section>
            <p role="alert" className="font-medium text-danger-fg">
              {t("wipe.areYouSure", { items: challenge.counts.items })}
            </p>
            {!downloaded && <p className="text-sm text-content-muted">{t("wipe.backupFirst")}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close} disabled={busy}>
                {t("wipe.noKeep")}
              </Button>
              <Button requiresWrite variant="destructive" onClick={() => void wipe()} disabled={busy || !downloaded}>
                {busy && downloaded ? t("wipe.deleting") : t("wipe.yesDelete")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
