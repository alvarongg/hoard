import { useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { usePartTypes } from "../../hooks/usePartTypes";
import { partName } from "../../lib/parts";
import { PART_ROLES, type PartRole, type PartType } from "../../types/partType";
import { Button } from "../ui/Button";
import { SelectControl } from "../ui/Select";

/** Settings › Catálogos › Partes: the library of part types (box, manual, warranty...). */
export function PartTypesCard() {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const { data, isLoading, isError, create, update, remove } = usePartTypes();
  const [name, setName] = useState("");
  const [role, setRole] = useState<PartRole>("accessory");
  const [filter, setFilter] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (isLoading) return <p role="status">{t("common.loading")}</p>;
  if (isError || !data) {
    return (
      <p role="alert" className="text-danger-fg">
        {t("partTypes.loadError")}
      </p>
    );
  }

  const q = filter.trim().toLowerCase();
  const rows = data.filter(
    (p) => !q || p.nameEs.toLowerCase().includes(q) || (p.nameEn ?? "").toLowerCase().includes(q) || p.key.includes(q),
  );

  const onCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    create.mutate(
      { nameEs: name.trim(), role },
      {
        onSuccess: () => setName(""),
        onError: () => setError(t("partTypes.createError")),
      },
    );
  };

  const display = (p: PartType) => (p.isBuiltin ? partName(t, p.key, p.nameEs) : p.nameEs);

  return (
    <div className="flex flex-col gap-3" data-testid="part-types">
      <form onSubmit={onCreate} className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="part-type-name" className="text-sm font-medium">
            {t("partTypes.name")}
          </label>
          <input
            id="part-type-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-md border border-border-strong px-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="part-type-role" className="text-sm font-medium">
            {t("partsEditor.role")}
          </label>
          <SelectControl
            id="part-type-role"
            value={role}
            onChange={(e) => setRole(e.target.value as PartRole)}
            className="rounded-md border border-border-strong px-2 py-2 text-sm"
          >
            {PART_ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`partsEditor.roles.${r}`)}
              </option>
            ))}
          </SelectControl>
        </div>
        <Button requiresWrite type="submit" disabled={!name.trim() || create.isPending}>
          {t("partTypes.add")}
        </Button>
      </form>
      {error && (
        <p role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-1">
        <label htmlFor="part-type-filter" className="text-sm font-medium">
          {t("partTypes.filter")}
        </label>
        <input
          id="part-type-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="max-w-xs rounded-md border border-border-strong px-3 py-2 text-sm"
        />
      </div>
      <ul className="max-h-80 overflow-auto text-sm" aria-label={t("partTypes.title")}>
        {rows.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-border py-1">
            {editing === p.id ? (
              <>
                <input
                  aria-label={t("partTypes.renameOf", { part: display(p) })}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="rounded-md border border-border-strong px-2 py-1 text-sm"
                />
                <Button requiresWrite
                  type="button"
                  variant="secondary"
                  disabled={!editName.trim()}
                  onClick={() =>
                    update.mutate(
                      { id: p.id, data: { nameEs: editName.trim() } },
                      { onSuccess: () => setEditing(null) },
                    )
                  }
                >
                  {t("common.save")}
                </Button>
                <Button type="button" variant="secondary" onClick={() => setEditing(null)}>
                  {t("common.cancel")}
                </Button>
              </>
            ) : (
              <>
                <span className="min-w-[10rem] flex-1">{display(p)}</span>
                <span className="text-xs text-content-muted">
                  {t(`partsEditor.roles.${p.role}`)}
                  {p.isBuiltin ? ` · ${t("partTypes.builtin")}` : ""}
                </span>
                <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
                  type="button"
                  className="rounded border px-2 py-0.5 text-xs"
                  onClick={() => {
                    setEditing(p.id);
                    setEditName(p.nameEs);
                  }}
                  aria-label={t("partTypes.renameOf", { part: display(p) })}
                >
                  {t("partTypes.rename")}
                </button>
                {!p.isBuiltin && (
                  <button disabled={!canWrite} title={canWrite ? undefined : t("readOnly.actionDisabled")}
                    type="button"
                    className="rounded border px-2 py-0.5 text-xs text-danger-fg"
                    onClick={() => {
                      setError(null);
                      remove.mutate(p.id, { onError: () => setError(t("partTypes.deleteError")) });
                    }}
                    aria-label={t("partTypes.deleteOf", { part: display(p) })}
                  >
                    {t("common.delete")}
                  </button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
