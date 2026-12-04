import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { MenuItem, MenuList, PopoverPanel } from "../motion";
import { useNotifications } from "../../hooks/useNotifications";
import type { NotificationItem } from "../../types/notification";

const SEVERITY_DOT: Record<NotificationItem["severity"], string> = {
  critical: "bg-danger",
  warning: "bg-warning",
  info: "bg-accent",
};

const PANEL_FALLBACK_TOP_PX = 64;
const PANEL_GAP_PX = 8;

function itemLink(n: NotificationItem): string {
  if (n.kind === "consumable_expiring" || n.kind === "consumable_expired")
    return `/accessories?consumable=${encodeURIComponent(n.itemTitle)}`;
  if (n.kind.startsWith("consumable_")) return "/accessories";
  if (n.kind.startsWith("stock_") && n.wishlistItemId) return `/wishlist/${n.wishlistItemId}`;
  if (n.collectionId && n.collectionItemId)
    return `/collections/${n.collectionId}/items/${n.collectionItemId}`;
  return n.kind.startsWith("loan") ? "/loans" : "/maintenance";
}

/** Phone panel sits under the header and banners (fixed, so it tracks their real height). */
function usePanelTop(open: boolean): number {
  const [top, setTop] = useState(PANEL_FALLBACK_TOP_PX);
  useEffect(() => {
    if (!open) return;
    const update = (): void => {
      const header = document.querySelector("header");
      const bottom = header ? header.getBoundingClientRect().bottom : 0;
      setTop(Math.max(bottom, 0) + PANEL_GAP_PX);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [open]);
  return top;
}

/** Header bell: overdue loans and upcoming maintenance computed by the backend. */
export function NotificationBell() {
  const { t } = useTranslation();
  const { data } = useNotifications();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const count = data?.count ?? 0;
  const panelTop = usePanelTop(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="notification-panel"
        aria-label={t("notifications.bell", { count })}
        onClick={() => setOpen((value) => !value)}
        className="min-h-11 rounded border border-border px-3 py-1 text-base text-content sm:min-h-0 sm:px-2 sm:text-sm hover:bg-surface-muted"
      >
        <span aria-hidden="true">🔔</span>
        {count > 0 && (
          <span
            aria-hidden="true"
            className="ml-1 rounded-full bg-danger px-1.5 text-xs font-semibold text-white"
          >
            {count}
          </span>
        )}
      </button>
      <PopoverPanel
        open={open}
        id="notification-panel"
        role="region"
        aria-label={t("notifications.title")}
        style={{ ["--bell-top" as string]: `${panelTop}px` }}
        className="fixed inset-x-2 top-[var(--bell-top)] z-50 max-h-[calc(100dvh-var(--bell-top)-4.5rem-env(safe-area-inset-bottom,0px))] overflow-y-auto sm:max-h-[80vh] sm:z-30 rounded-lg border border-border bg-surface p-3 shadow-lg sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 sm:max-w-[90vw]"
      >
        <h2 className="mb-2 text-sm font-semibold">
          {t("notifications.title")}
        </h2>
        {count === 0 ? (
          <p className="text-sm text-content-muted">
            {t("notifications.empty")}
          </p>
        ) : (
          <MenuList className="flex flex-col gap-2">
            {data?.items.map((n, index) => (
              <MenuItem
                key={n.key}
                index={index}
                className="flex min-w-0 items-start gap-2 text-sm"
              >
                <span
                  aria-hidden="true"
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[n.severity]}`}
                />
                <Link
                  to={itemLink(n)}
                  onClick={() => setOpen(false)}
                  className="min-w-0 break-words hover:underline"
                >
                  {t(`notifications.kind.${n.kind}`, {
                    title: n.itemTitle,
                    detail: n.detail ?? "",
                    days: Math.abs(n.days),
                  })}
                </Link>
              </MenuItem>
            ))}
          </MenuList>
        )}
        <div className="mt-3 flex gap-4 border-t border-border pt-2 text-sm">
          <Link
            to="/loans"
            onClick={() => setOpen(false)}
            className="text-accent-fg hover:underline"
          >
            {t("navigation.loans")}
          </Link>
          <Link
            to="/maintenance"
            onClick={() => setOpen(false)}
            className="text-accent-fg hover:underline"
          >
            {t("navigation.maintenance")}
          </Link>
        </div>
      </PopoverPanel>
    </div>
  );
}
