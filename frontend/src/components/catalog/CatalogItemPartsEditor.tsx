import { useEffect, useId, useMemo, useState } from "react";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useTranslation } from "react-i18next";
import { useItemComponents } from "../../hooks/useCatalogSearch";
import { useItemPartsOverride, usePartTypes } from "../../hooks/usePartTypes";
import { partName } from "../../lib/parts";
import { PART_ROLES, type PartEntry, type PartRole } from "../../types/partType";
import { Button } from "../ui/Button";
import { SelectControl } from "../ui/Select";

interface CatalogItemPartsEditorProps {
  itemId: string;
  catalogId: string;
}

/**
 * Admin editor of the parts an item normally comes with (box, manual, warranty...).
 * Saving writes the item override; "Restablecer" removes it so the catalog template applies.
 */
export function CatalogItemPartsEditor({ itemId, catalogId }: CatalogItemPartsEditorProps) {
  const canWrite = useCanWrite();
  const { t } = useTranslation();
  const listId = useId();
  const effective = useItemComponents(itemId);
  const types = usePartTypes();
  const { save, reset, applyToCatalog } = useItemPartsOverride(itemId);

  const [parts, setParts] = useState<PartEntry[]>([]);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [newRole, setNewRole] = useState<PartRole>("accessory");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const serverParts = effective.data?.components;
  useEffect(() => {
    if (serverParts) {
      setParts(
        serverParts.map((p) => ({
          key: p.key,
          nameEs: p.nameEs,
          nameEn: p.nameEn,
          role: p.role as PartRole,
          default: p.default,
        })),
      );
      setDirty(false);
    }
  }, [serverParts]);

  const typeByKey = useMemo(() => new Map((types.data ?? []).map((x) => [x.key, x])), [types.data]);
  const available = useMemo(
    () => (types.data ?? []).filter((x) => !parts.some((p) => p.key === x.key)),
    [types.data, parts],
  );

  const change = (next: PartEntry[]) => {
    setParts(next);
    setDirty(true);
    setMessage(null);
    setError(null);
  };

  const move = (i: number, to: number) => {
    if (to < 0 || to >= parts.length) return;
    const next = [...parts];
    const [p] = next.splice(i, 1);
    if (p) next.splice(to, 0, p);
    change(next);
  };

  const setPrimary = (key: string) =>
    change(
      parts.map((p) => {
        if (p.key === key) return { ...p, role: "primary" as PartRole };
        if (p.role !== "primary") return p;
        const fallback = typeByKey.get(p.key)?.role;
        return { ...p, role: fallback && fallback !== "primary" ? fallback : "accessory" };
      }),
    );

  const add = (key: string) => {
    const type = typeByKey.get(key);
    if (!type || parts.some((p) => p.key === key)) return;
    change([
      ...parts,
      {
        key,
        nameEs: type.nameEs,
        nameEn: type.nameEn,
        role: type.role === "primary" ? "accessory" : type.role,
        default: true,
      },
    ]);
    setSearch("");
  };

  const addFromSearch = () => {
    const q = search.trim().toLowerCase();
    const found = available.find(
      (x) => x.nameEs.toLowerCase() === q || x.key === q || (x.nameEn ?? "").toLowerCase() === q,
    );
    if (found) add(found.key);
  };

  const createType = () => {
    const name = newName.trim();
    if (!name) return;
    types.create.mutate(
      { nameEs: name, role: newRole },
      {
        onSuccess: (created) => {
          change([
            ...parts,
            {
              key: created.key,
              nameEs: created.nameEs,
              nameEn: created.nameEn,
              role: created.role,
              default: true,
            },
          ]);
          setNewName("");
        },
        onError: () => setError(t("partsEditor.createError")),
      },
    );
  };

  const hasPrimary = parts.filter((p) => p.role === "primary").length === 1;

  const onSave = () => {
    save.mutate(parts, {
      onSuccess: () => setMessage(t("partsEditor.saved")),
      onError: () => setError(t("partsEditor.saveError")),
    });
  };

  const onReset = () => {
    reset.mutate(undefined, {
      onSuccess: () => setMessage(t("partsEditor.resetDone")),
      onError: () => setError(t("partsEditor.saveError")),
    });
  };

  const onApplyAll = () => {
    if (!window.confirm(t("partsEditor.applyConfirm"))) return;
    applyToCatalog.mutate(
      { catalogId, parts, clearOverrides: true },
      {
        onSuccess: () => setMessage(t("partsEditor.appliedAll")),
        onError: () => setError(t("partsEditor.saveError")),
      },
    );
  };

  if (effective.isLoading || types.isLoading) return <p role="status">{t("common.loading")}</p>;
  if (effective.isError || !effective.data) {
    return (
      <p role="alert" className="text-sm text-danger-fg">
        {t("partsEditor.loadError")}
      </p>
    );
  }

  const busy = save.isPending || reset.isPending || applyToCatalog.isPending;

  return (
    <section
      aria-label={t("partsEditor.title")}
      data-testid="item-parts-editor"
      className="rounded-lg border border-border p-3"
    >
      <h2 className="text-lg font-semibold">{t("partsEditor.title")}</h2>
      <p className="mt-1 text-sm text-content-muted">
        {t("partsEditor.source", { source: t(`partsEditor.sources.${effective.data.source}`, { defaultValue: effective.data.source }) })}
      </p>

      <ol className="mt-3 flex flex-col gap-2" aria-label={t("partsEditor.list")}>
        {parts.map((p, i) => {
          const name = partName(t, p.key, p.nameEs);
          return (
            <li
              key={p.key}
              className="flex flex-wrap items-center gap-3 rounded border border-border px-2 py-1.5"
              data-testid={`part-row-${p.key}`}
            >
              <span className="min-w-[8rem] flex-1 text-sm font-medium">{name}</span>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="radio"
                  name={`${listId}-primary`}
                  checked={p.role === "primary"}
                  onChange={() => setPrimary(p.key)}
                  aria-label={t("partsEditor.primaryOf", { part: name })}
                />
                {t("partsEditor.primary")}
              </label>
              <label className="flex items-center gap-1 text-sm">
                <input
                  type="checkbox"
                  checked={p.default}
                  onChange={(e) =>
                    change(parts.map((x) => (x.key === p.key ? { ...x, default: e.target.checked } : x)))
                  }
                  aria-label={t("partsEditor.defaultOf", { part: name })}
                />
                {t("partsEditor.default")}
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 text-sm disabled:opacity-40"
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                  aria-label={t("partsEditor.moveUp", { part: name })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 text-sm disabled:opacity-40"
                  disabled={i === parts.length - 1}
                  onClick={() => move(i, i + 1)}
                  aria-label={t("partsEditor.moveDown", { part: name })}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="rounded border px-2 py-0.5 text-sm text-danger-fg disabled:opacity-50"
                  disabled={!canWrite}
                  onClick={() => change(parts.filter((x) => x.key !== p.key))}
                  aria-label={t("partsEditor.remove", { part: name })}
                >
                  ✕
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${listId}-add`} className="text-sm font-medium">
            {t("partsEditor.addFromLibrary")}
          </label>
          <input
            id={`${listId}-add`}
            list={`${listId}-types`}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addFromSearch();
              }
            }}
            className="rounded-md border border-border-strong px-3 py-2 text-sm"
            placeholder={t("partsEditor.searchPlaceholder")}
          />
          <datalist id={`${listId}-types`}>
            {available.map((x) => (
              <option key={x.key} value={x.nameEs} />
            ))}
          </datalist>
        </div>
        <Button requiresWrite type="button" variant="secondary" onClick={addFromSearch} disabled={!search.trim()}>
          {t("partsEditor.add")}
        </Button>
      </div>

      <fieldset className="mt-3 flex flex-wrap items-end gap-2 border-t border-border pt-3">
        <legend className="text-sm font-medium">{t("partsEditor.newType")}</legend>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${listId}-new`} className="text-xs text-content-muted">
            {t("partsEditor.newTypeName")}
          </label>
          <input
            id={`${listId}-new`}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="rounded-md border border-border-strong px-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${listId}-role`} className="text-xs text-content-muted">
            {t("partsEditor.role")}
          </label>
          <SelectControl
            id={`${listId}-role`}
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as PartRole)}
            className="rounded-md border border-border-strong px-2 py-2 text-sm"
          >
            {PART_ROLES.filter((r) => r !== "primary").map((r) => (
              <option key={r} value={r}>
                {t(`partsEditor.roles.${r}`)}
              </option>
            ))}
          </SelectControl>
        </div>
        <Button requiresWrite
          type="button"
          variant="secondary"
          onClick={createType}
          disabled={!newName.trim() || types.create.isPending}
        >
          {t("partsEditor.createAndAdd")}
        </Button>
      </fieldset>

      {!hasPrimary && (
        <p role="alert" className="mt-2 text-sm text-danger-fg">
          {t("partsEditor.needPrimary")}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {message && (
        <p role="status" className="mt-2 text-sm text-success-fg">
          {message}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <Button requiresWrite type="button" onClick={onSave} disabled={busy || !dirty || !hasPrimary || parts.length > 40}>
          {t("partsEditor.save")}
        </Button>
        <Button requiresWrite
          type="button"
          variant="secondary"
          onClick={onReset}
          disabled={busy || effective.data.source !== "item"}
        >
          {t("partsEditor.reset")}
        </Button>
        <Button requiresWrite type="button" variant="secondary" onClick={onApplyAll} disabled={busy || !hasPrimary}>
          {t("partsEditor.applyToCatalog")}
        </Button>
      </div>
    </section>
  );
}
