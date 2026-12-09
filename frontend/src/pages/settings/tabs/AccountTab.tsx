import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { Button } from "../../../components/ui/shadcn/button";
import { useAuth } from "../../../hooks/useAuth";
import { authApi } from "../../../services/authApi";
import { ApiError } from "../../../services/api";

export function AccountTab() {
  const { t } = useTranslation();
  const { user, refresh, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    try {
      await authApi.changePassword(current, next);
      setCurrent("");
      setNext("");
      setMessage({ ok: true, text: t("account.passwordChanged") });
      await refresh();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof ApiError ? e.detail : t("common.error") });
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>{t("account.profile")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>
            <span className="font-medium">{t("auth.username")}:</span> {user?.username}
          </p>
          <p>
            <span className="font-medium">{t("users.role")}:</span>{" "}
            {user ? t(`users.roles.${user.role}`) : ""}
          </p>
          <Button variant="outline" size="sm" onClick={() => void logout()}>
            {t("auth.signOut")}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("account.changePassword")}</CardTitle>
          {user?.mustChangePassword && (
            <CardDescription role="alert" className="text-danger-fg">
              {t("account.mustChange")}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void onSubmit(e)} className="space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block font-medium">{t("account.currentPassword")}</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="mb-1 block font-medium">{t("account.newPassword")}</span>
              <input
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={next}
                onChange={(e) => setNext(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            {message && (
              <p role={message.ok ? "status" : "alert"} className={message.ok ? "text-success-fg" : "text-danger-fg"}>
                {message.text}
              </p>
            )}
            <Button type="submit">{t("r26c.changePasswordButton")}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
