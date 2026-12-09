import { formatDateTime } from "../../../lib/format";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  Switch,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@heroui/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../../components/ui/shadcn/card";
import { Button } from "../../../components/ui/shadcn/button";
import { Badge } from "../../../components/ui/shadcn/badge";
import { useAuth } from "../../../hooks/useAuth";
import { authApi } from "../../../services/authApi";
import { ApiError } from "../../../services/api";
import type { UserRole } from "../../../types/auth";
import { SelectControl } from "../../../components/ui/Select";

const USERS_KEY = ["users"] as const;

export function UsersTab() {
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("user");
  const [error, setError] = useState<string | null>(null);

  const users = useQuery({ queryKey: USERS_KEY, queryFn: authApi.listUsers });
  const refresh = () => qc.invalidateQueries({ queryKey: USERS_KEY });
  const onError = (e: unknown) => setError(e instanceof ApiError ? e.detail : t("common.error"));

  const create = useMutation({
    mutationFn: () =>
      authApi.createUser({
        username,
        displayName: displayName || undefined,
        password,
        role,
        mustChangePassword: true,
      }),
    onSuccess: () => {
      setUsername("");
      setDisplayName("");
      setPassword("");
      setError(null);
      void refresh();
    },
    onError,
  });
  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof authApi.updateUser>[1] }) =>
      authApi.updateUser(id, data),
    onSuccess: () => {
      setError(null);
      void refresh();
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: (id: string) => authApi.deleteUser(id),
    onSuccess: () => {
      setError(null);
      void refresh();
    },
    onError,
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    create.mutate();
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("users.create")}</CardTitle>
          <CardDescription>{t("users.createHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm">
              <span className="mb-1 block font-medium">{t("auth.username")}</span>
              <input
                required
                minLength={3}
                pattern="[A-Za-z0-9_.\-]+"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">{t("users.displayName")}</span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">{t("users.temporaryPassword")}</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-border bg-surface px-3 py-2"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">{t("users.role")}</span>
              <SelectControl
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full rounded-md border border-border bg-surface px-2 py-2"
              >
                <option value="user">{t("users.roles.user")}</option>
                <option value="admin">{t("users.roles.admin")}</option>
                <option value="viewer">{t("users.roles.viewer")}</option>
              </SelectControl>
            </label>
            <Button requiresWrite type="submit" disabled={create.isPending}>
              {t("users.create")}
            </Button>
          </form>
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger-fg">
              {error}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("users.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table aria-label={t("users.title")} removeWrapper>
            <TableHeader>
              <TableColumn>{t("auth.username")}</TableColumn>
              <TableColumn>{t("users.role")}</TableColumn>
              <TableColumn>{t("users.active")}</TableColumn>
              <TableColumn>{t("users.lastLogin")}</TableColumn>
              <TableColumn>{t("common.actions")}</TableColumn>
            </TableHeader>
            <TableBody emptyContent={t("users.empty")}>
              {(users.data ?? []).map((u) => (
                <TableRow key={u.id}>
                  <TableCell>
                    <span className="font-medium">{u.username}</span>
                    {u.displayName && <span className="ml-2 text-content-muted">{u.displayName}</span>}
                    {u.mustChangePassword && (
                      <Badge variant="warning" className="ml-2">
                        {t("users.mustChange")}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <SelectControl
                      aria-label={`${t("users.role")} ${u.username}`}
                      value={u.role}
                      onChange={(e) =>
                        update.mutate({ id: u.id, data: { role: e.target.value as UserRole } })
                      }
                      className="rounded-md border border-border bg-surface px-2 py-1 text-sm"
                    >
                      <option value="user">{t("users.roles.user")}</option>
                      <option value="admin">{t("users.roles.admin")}</option>
                      <option value="viewer">{t("users.roles.viewer")}</option>
                    </SelectControl>
                  </TableCell>
                  <TableCell>
                    <Switch
                      aria-label={`${t("users.active")} ${u.username}`}
                      isSelected={u.isActive}
                      onValueChange={(v) => update.mutate({ id: u.id, data: { isActive: v } })}
                      size="sm"
                    />
                  </TableCell>
                  <TableCell>
                    {u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "—"}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button requiresWrite
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const pw = window.prompt(t("users.resetPrompt", { user: u.username }));
                          if (pw && pw.length >= 8)
                            update.mutate({ id: u.id, data: { password: pw, mustChangePassword: true } });
                        }}
                      >
                        {t("users.resetPassword")}
                      </Button>
                      <Button requiresWrite
                        size="sm"
                        variant="ghost"
                        disabled={u.id === me?.id}
                        onClick={() => {
                          if (window.confirm(t("users.confirmDelete", { user: u.username })))
                            remove.mutate(u.id);
                        }}
                      >
                        {t("common.delete")}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
