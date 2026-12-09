import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { LocationNode } from "../../types/location";

interface LocationTreeNavProps {
  nodes: LocationNode[];
}

function TreeLevel({ nodes }: LocationTreeNavProps) {
  const { t } = useTranslation();
  return (
    <ul className="ml-3 flex flex-col gap-0.5 border-l border-border pl-2 first:ml-0 first:border-0 first:pl-0">
      {nodes.map((node) => (
        <li key={node.id}>
          <NavLink
            to={`/locations/${node.id}`}
            className={({ isActive }) =>
              `flex items-center justify-between rounded px-2 py-1 text-sm max-sm:min-h-11 transition-colors motion-reduce:transition-none ${
                isActive
                  ? "bg-surface-muted font-semibold text-accent-fg"
                  : "text-content hover:bg-surface-muted"
              }`
            }
          >
            <span>{node.name}</span>
            <span className="text-xs text-content-muted">
              {t("locations.itemsCount", { count: node.totalItemCount })}
            </span>
          </NavLink>
          {node.children.length > 0 && <TreeLevel nodes={node.children} />}
        </li>
      ))}
    </ul>
  );
}

export function LocationTreeNav({ nodes }: LocationTreeNavProps) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("locations.treeLabel")}>
      <TreeLevel nodes={nodes} />
    </nav>
  );
}
