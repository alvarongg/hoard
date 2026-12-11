import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { NavTree, NavItemLink } from "./NavTree";
import { activeGroupId, groupHasActive, isDirectLink, visibleNavTree, type NavGroup } from "./navTree";
import { useSidebarState } from "./useSidebarState";

export const SIDEBAR_NAV_ID = "sidebar-nav";

const RAIL_BUTTON =
  "relative flex h-11 w-11 items-center justify-center rounded-md transition-colors hover:bg-surface-muted";

interface FlyoutState {
  group: NavGroup;
  top: number;
}

/** Rail mode: one icon per group; groups with children open a flyout list. */
function RailGroups({ groups }: { groups: readonly NavGroup[] }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [flyout, setFlyout] = useState<FlyoutState | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = (): void => {
    setFlyout(null);
    triggerRef.current?.focus();
  };

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setFlyout(null);
  }
  useEffect(() => {
    if (!flyout) return;
    panelRef.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    const onDown = (e: MouseEvent): void => {
      const target = e.target as Node;
      if (!panelRef.current?.contains(target) && !triggerRef.current?.contains(target)) setFlyout(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [flyout]);

  return (
    <>
    <ul className="flex flex-col items-center gap-1">
      {groups.map((group) => {
        const Icon = group.icon;
        const active = groupHasActive(group, pathname);
        const label = isDirectLink(group) ? t(group.children[0]?.labelKey ?? group.labelKey) : t(group.labelKey);
        const tone = `${RAIL_BUTTON} ${active ? "bg-surface-muted text-accent-fg" : "text-content"}`;
        return (
          <li key={group.id}>
            {isDirectLink(group) ? (
              <NavLink to={group.to ?? "/"} aria-label={label} title={label} aria-current={active ? "page" : undefined} className={tone}>
                <Icon aria-hidden="true" className="h-5 w-5" />
              </NavLink>
            ) : (
              <button
                type="button"
                aria-label={label}
                title={label}
                aria-expanded={flyout?.group.id === group.id}
                aria-haspopup="true"
                className={tone}
                onClick={(e) => {
                  if (flyout?.group.id === group.id) return setFlyout(null);
                  triggerRef.current = e.currentTarget;
                  setFlyout({ group, top: e.currentTarget.getBoundingClientRect().top });
                }}
              >
                <Icon aria-hidden="true" className="h-5 w-5" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
      {flyout && (
        <div
          ref={panelRef}
          role="group"
          aria-label={t(flyout.group.labelKey)}
          style={{ top: Math.min(flyout.top, window.innerHeight - 320) }}
          className="fixed left-[4.75rem] z-50 w-56 rounded-lg border border-border bg-surface p-2 shadow-lg"
        >
          <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wide text-content-muted">
            {t(flyout.group.labelKey)}
          </p>
          <ul>
            {flyout.group.children.map((item) => (
              <li key={item.id}>
                <NavItemLink item={item} variant="sidebar" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** Fixed left navigation (lg and up): grouped accordion or icon rail. */
export function Sidebar() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const groups = visibleNavTree(user?.role === "admin");
  const { collapsed, toggleCollapsed, openGroups, toggleGroup } = useSidebarState(activeGroupId(groups, pathname));
  const toggleLabel = collapsed ? t("navigation.expand") : t("navigation.collapse");
  const ToggleIcon = collapsed ? ChevronsRight : ChevronsLeft;

  return (
    <aside
      data-collapsed={collapsed}
      className={`sticky top-0 z-40 hidden h-screen shrink-0 flex-col self-start border-r border-border bg-surface transition-[width] duration-200 motion-reduce:transition-none lg:flex ${collapsed ? "w-[4.5rem]" : "w-64"}`}
    >
      <NavLink
        to="/"
        aria-label={collapsed ? "H.O.A.R.D." : undefined}
        className="flex min-h-16 items-center justify-center px-3 text-xl font-bold text-accent-fg"
      >
        {collapsed ? "H" : "H.O.A.R.D."}
      </NavLink>
      <nav id={SIDEBAR_NAV_ID} tabIndex={-1} aria-label={t("navigation.main")} className="flex-1 overflow-y-auto px-3 py-2 outline-none">
        {collapsed ? (
          <RailGroups groups={groups} />
        ) : (
          <NavTree groups={groups} openGroups={openGroups} onToggleGroup={toggleGroup} variant="sidebar" />
        )}
      </nav>
      <div className="border-t border-border p-3">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={toggleLabel}
          title={toggleLabel}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-md text-sm text-content-muted hover:bg-surface-muted hover:text-content"
        >
          <ToggleIcon aria-hidden="true" className="h-5 w-5" />
          {!collapsed && <span>{toggleLabel}</span>}
        </button>
      </div>
    </aside>
  );
}
