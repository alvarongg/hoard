import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { ChevronDown } from "lucide-react";
import { SPRING } from "../../lib/motion";
import { AnimatedCollapse } from "../motion";
import { groupHasActive, type NavGroup, type NavItem } from "./navTree";

export type NavTreeVariant = "sidebar" | "sheet";

const ROW = "relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors active:scale-[0.99]";

interface ItemLinkProps {
  item: NavItem;
  variant: NavTreeVariant;
  onNavigate?: () => void;
}

/** Child link: indented, no icon, left bar on the active one. */
export function NavItemLink({ item, variant, onNavigate }: ItemLinkProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = item.isActive(pathname);
  return (
    <NavLink
      to={item.to}
      end
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={`${ROW} ${active ? "bg-surface-muted font-semibold text-accent-fg" : "text-content-muted hover:bg-surface-muted hover:text-content"}`}
    >
      {active && (
        <motion.span
          layoutId={`nav-active-${variant}`}
          transition={SPRING}
          aria-hidden="true"
          className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-accent"
        />
      )}
      <span className="truncate">{t(item.labelKey)}</span>
    </NavLink>
  );
}

interface TreeProps {
  groups: readonly NavGroup[];
  openGroups: readonly string[];
  onToggleGroup: (id: string) => void;
  variant: NavTreeVariant;
  onNavigate?: () => void;
}

/** Expanded accordion tree shared by the sidebar and the phone sheet. */
export function NavTree({ groups, openGroups, onToggleGroup, variant, onNavigate }: TreeProps) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  return (
    <ul className="space-y-1">
      {groups.map((group) => {
        const Icon = group.icon;
        const active = groupHasActive(group, pathname);
        const label = t(group.labelKey);
        const headClass = `${ROW} w-full font-medium ${active ? "text-accent-fg" : "text-content"} hover:bg-surface-muted`;
        if (group.to !== undefined) {
          const only = group.children[0];
          return (
            <li key={group.id}>
              <NavLink
                to={group.to}
                aria-current={active ? "page" : undefined}
                onClick={onNavigate}
                className={`${headClass} ${active ? "bg-surface-muted" : ""}`}
              >
                {active && (
                  <motion.span
                    layoutId={`nav-active-${variant}`}
                    transition={SPRING}
                    aria-hidden="true"
                    className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-accent"
                  />
                )}
                <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
                <span className="truncate">{only ? t(only.labelKey) : label}</span>
              </NavLink>
            </li>
          );
        }
        const open = openGroups.includes(group.id);
        const panelId = `${variant}-group-${group.id}`;
        return (
          <li key={group.id}>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => onToggleGroup(group.id)}
              className={headClass}
            >
              <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
              <span className="flex-1 truncate text-left">{label}</span>
              <ChevronDown
                aria-hidden="true"
                className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
              />
            </button>
            <div id={panelId}>
              <AnimatedCollapse open={open}>
                <ul className="ml-5 space-y-0.5 border-l border-border py-1 pl-2">
                  {group.children.map((item) => (
                    <li key={item.id}>
                      <NavItemLink item={item} variant={variant} onNavigate={onNavigate} />
                    </li>
                  ))}
                </ul>
              </AnimatedCollapse>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
