import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../hooks/useAuth";
import { NavTree } from "./NavTree";
import { activeGroupId, visibleNavTree } from "./navTree";

const TAB_CLASS = ({ isActive }: { isActive: boolean }): string =>
  `flex min-h-[3.5rem] flex-1 flex-col items-center justify-center gap-0.5 px-1 min-w-0 text-sm ${
    isActive ? "font-semibold text-accent-fg" : "text-content-muted"
  }`;

interface KeyLink {
  to: string;
  key: string;
  /** Shorter label for the narrow bottom bar (the full one stays as aria-label and title). */
  shortKey?: string;
}

const KEY_LINKS: readonly KeyLink[] = [
  { to: "/wishlist", key: "navigation.wishlist", shortKey: "r24a.navigation.wishlistShort" },
  { to: "/my-items", key: "navigation.myItems" },
  { to: "/collections", key: "navigation.collections" },
  { to: "/scan", key: "navigation.scan" },
];

/**
 * Phone-only bottom bar (hidden from `md` up) with the key shortcuts plus a
 * "More" sheet that holds the full navigation. Respects the iOS safe area.
 */
export function MobileNav() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const groups = visibleNavTree(user?.role === "admin");
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const activeGroup = activeGroupId(groups, pathname);
  const closeRef = useRef<HTMLButtonElement>(null);

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }
  if (open && activeGroup && !openGroups.includes(activeGroup)) {
    setOpenGroups([...openGroups, activeGroup]);
  }
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="lg:hidden">
      <nav
        aria-label={t("navigation.quick")}
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        {KEY_LINKS.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            className={TAB_CLASS}
            aria-label={t(link.key)}
            title={t(link.key)}
          >
            <span className="block w-full truncate text-center">
              {t(link.shortKey ?? link.key)}
            </span>
          </NavLink>
        ))}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav-sheet"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[3.5rem] flex-1 flex-col items-center justify-center px-1 text-sm text-content-muted"
        >
          {t("navigation.more")}
        </button>
      </nav>
      {open && (
        <div className="fixed inset-0 z-50" role="presentation">
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className="absolute inset-0 h-full w-full bg-black/40"
            onClick={() => setOpen(false)}
          />
          <section
            id="mobile-nav-sheet"
            role="dialog"
            aria-modal="true"
            aria-label={t("navigation.more")}
            className="absolute inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-2xl bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]"
          >
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              className="mb-3 min-h-11 rounded border border-border px-4 text-base"
            >
              {t("ui.close")}
            </button>
            <nav aria-label={t("navigation.main")}>
              <NavTree
                groups={groups}
                openGroups={openGroups}
                onToggleGroup={(id) => setOpenGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]))}
                variant="sheet"
              />
            </nav>
          </section>
        </div>
      )}
    </div>
  );
}
