import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/shadcn/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/ui/shadcn/card";
import { Modal } from "../../components/ui/Modal";
import { ApiError, fetchApi } from "../../services/api";

interface Challenge {
  challengeId: string;
  a: number;
  b: number;
  phrase: string;
  expiresIn: number;
  counts: { collections: number; items: number; wishlist: number; photos: number; priceWatches: number };
}

interface WipeResult {
  deleted: Record<string, number>;
  backup: string;
}

type Step = "idle" | "confirm" | "final" | "done";

/**
 * Delete the whole collection. Three confirmations, all re-checked by the server:
 * typed phrase, the result of a random sum, and a final button. A database backup is
 * made before anything is deleted; without it nothing is deleted.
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

  const phraseOk = challenge !== null && phrase.trim().toUpperCase() === challenge.phrase;
  const answerOk = challenge !== null && answer.trim() === String(challenge.a + challenge.b);

  function close() {
    setStep(result ? "done" : "idle");
    setChallenge(null);
    setPhrase("");
    setAnswer("");
    setError(null);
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

  async function wipe() {
    if (!challenge) return;
    setBusy(true);
    setError(null);
    try {
      const r = await fetchApi<WipeResult>("/admin/collection-wipe", {
        method: "POST",
        body: JSON.stringify({
          challenge_id: challenge.challengeId,
          answer: Number(answer.trim()),
          phrase,
        }),
      });
      setResult(r);
      await qc.invalidateQueries();
      setStep("done");
      setChallenge(null);
      setPhrase("");
      setAnswer("");
    } catch (e) {
      // The challenge is single use: any failure needs a new one.
      setError(e instanceof ApiError ? e.detail : t("common.error"));
      setStep("idle");
      setChallenge(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="border-danger">
      <CardHeader>
        <CardTitle className="text-danger">{t("wipe.title")}</CardTitle>
        <CardDescription>{t("wipe.description")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button variant="destructive" disabled={busy} onClick={() => void start()}>
          {t("wipe.start")}
        </Button>
        {error && step === "idle" && (
          <p role="alert" className="text-sm text-danger">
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
              <Button type="submit" variant="destructive" disabled={!phraseOk || !answerOk}>
                {t("wipe.next")}
              </Button>
            </div>
          </form>
        )}
        {challenge && step === "final" && (
          <div className="space-y-4">
            <p role="alert" className="font-medium text-danger">
              {t("wipe.areYouSure", { items: challenge.counts.items })}
            </p>
            <p className="text-sm text-content-muted">{t("wipe.backupNote")}</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close} disabled={busy}>
                {t("wipe.noKeep")}
              </Button>
              <Button variant="destructive" onClick={() => void wipe()} disabled={busy}>
                {busy ? t("wipe.deleting") : t("wipe.yesDelete")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}
