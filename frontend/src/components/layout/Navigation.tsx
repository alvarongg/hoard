import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { SPRING } from "../../lib/motion";

const barLinkClass = ({ isActive }: { isActive: boolean }): string =>
  `relative inline-block pb-1 text-sm transition-[color,transform] active:scale-95 ${isActive ? "font-semibold text-accent-fg" : "text-content-muted hover:text-content"}`;

/** Label + sliding underline shared across links via layoutId. */
function NavLabel({ isActive, children }: { isActive: boolean; children: React.ReactNode }) {
  return (
    <>
      {children}
      {isActive && (
        <motion.span
          layoutId="nav-active-indicator"
          transition={SPRING}
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-0.5 h-0.5 rounded bg-accent"
        />
      )}
    </>
  );
}

const sheetLinkClass = ({ isActive }: { isActive: boolean }): string =>
  `relative flex min-h-11 items-center rounded px-3 text-base ${isActive ? "bg-surface-muted font-semibold text-accent-fg" : "text-content"}`;

interface NavigationProps {
  /** `sheet`: vertical, large touch targets (phone "More" sheet). */
  orientation?: "bar" | "sheet";
}

export function Navigation({ orientation = "bar" }: NavigationProps) {
  const { t } = useTranslation();
  const sheet = orientation === "sheet";
  const linkClass = sheet ? sheetLinkClass : barLinkClass;

  return (
    <nav aria-label={t("navigation.main")}>
      <ul className={sheet ? "grid grid-cols-2 gap-1" : "flex gap-4"}>
        <li>
          <NavLink to="/" end className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.home")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/collections" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.collections")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/catalogs" end className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.catalogs")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/wishlist" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.wishlist")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/search" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.search")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/my-items" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.myItems")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/pending" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.pending")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/loans" className={linkClass}>
            {t("navigation.loans")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/maintenance" className={linkClass}>
            {t("navigation.maintenance")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/stats" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.stats")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/accessories" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.accessories")}</NavLabel>}
          </NavLink>
        </li>
        <li>
          <NavLink to="/trash" className={linkClass}>
            {t("navigation.trash")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/locations" className={linkClass}>
            {t("navigation.locations")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/scan" className={linkClass}>
            {t("navigation.scan")}
          </NavLink>
        </li>
        <li>
          <NavLink to="/settings" className={linkClass}>
            {({ isActive }) => <NavLabel isActive={isActive}>{t("navigation.settings")}</NavLabel>}
          </NavLink>
        </li>
      </ul>
    </nav>
  );
}
