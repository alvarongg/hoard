import { useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../hooks/useAuth";
import { ApiError } from "../services/api";
import { Button } from "../components/ui/shadcn/button";

export function LoginPage() {
  const { t } = useTranslation();
  const { status, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const from = (location.state as { from?: string } | null)?.from ?? "/";
  if (status === "authenticated") return <Navigate to={from} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username.trim(), password);
      navigate(from, { replace: true });
    } catch (e) {
      setError(
        e instanceof ApiError && e.status === 429
          ? t("auth.tooManyAttempts")
          : t("auth.invalidCredentials"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-surface-muted px-4">
      <form
        onSubmit={(e) => void onSubmit(e)}
        aria-labelledby="login-title"
        className="w-full max-w-sm space-y-4 rounded-lg border border-border bg-surface p-6 shadow-sm"
      >
        <h1 id="login-title" className="text-2xl font-bold text-accent-fg">
          H.O.A.R.D.
        </h1>
        <p className="text-sm text-content-muted">{t("auth.subtitle")}</p>
        <div>
          <label htmlFor="login-user" className="block text-sm font-medium text-content">
            {t("auth.username")}
          </label>
          <input
            id="login-user"
            autoComplete="username"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-content"
          />
        </div>
        <div>
          <label htmlFor="login-pass" className="block text-sm font-medium text-content">
            {t("auth.password")}
          </label>
          <input
            id="login-pass"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="mt-1 w-full rounded-md border border-border bg-surface px-3 py-2 text-content"
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-danger-fg">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {t("auth.signIn")}
        </Button>
      </form>
    </main>
  );
}
