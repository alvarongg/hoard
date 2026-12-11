import { useRef } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Sidebar } from "./Sidebar";
import { HeaderSearch } from "./HeaderSearch";
import { MobileNav } from "./MobileNav";
import { SkipLink } from "../ui/SkipLink";
import { OfflineBanner } from "../offline/OfflineBanner";
import { NotificationBell } from "../notifications/NotificationBell";
import { SyncStatusPanel } from "../offline/SyncStatusPanel";
import { OperationQueuedAnnouncer } from "../offline/OperationQueuedAnnouncer";
import { AnnouncementProvider } from "../../hooks/useAnnouncement";
import { PageTransition } from "../motion";
import { AutoAssignNotice } from "../collector/AutoAssignNotice";
import { normalizeRouteKey } from "../../lib/routeKey";
import { useRouteChangeEffects } from "../../hooks/useRouteChangeEffects";
import { useAuth } from "../../hooks/useAuth";
import { ReadOnlyBanner } from "../auth/ReadOnlyBanner";

export function AppLayout() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const routeKey = normalizeRouteKey(pathname);
  const mainRef = useRef<HTMLElement>(null);
  useRouteChangeEffects(routeKey, mainRef);

  return (
    <AnnouncementProvider>
      <div className="min-h-screen bg-surface lg:flex">
        <SkipLink targetId="main-content" />
        <div className="hidden lg:contents">
          <SkipLink targetId="sidebar-nav" labelKey="a11y.skipToNav" leftClass="focus:left-64" />
        </div>
        <Sidebar />
        <div className="min-w-0 flex-1">
        <OfflineBanner />
        <ReadOnlyBanner />
        <OperationQueuedAnnouncer />
        <header className="border-b border-border bg-surface shadow-sm">
          <div className="flex items-center justify-between gap-4 px-4 py-2 lg:px-8">
            <NavLink to="/" className="inline-flex min-h-11 items-center text-xl font-bold text-accent-fg lg:hidden">
              H.O.A.R.D.
            </NavLink>
            <div className="hidden sm:block lg:flex-1">
              <HeaderSearch />
            </div>
            <div className="flex items-center gap-2 sm:gap-4">
              <NotificationBell />
              <SyncStatusPanel />
              {user && (
                <div className="flex items-center gap-2 text-sm">
                  <NavLink
                    to="/settings/account"
                    className="hidden text-content-muted hover:text-content sm:inline"
                  >
                    {user.displayName ?? user.username}
                  </NavLink>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="min-h-11 rounded border border-border px-3 py-1 text-content hover:bg-surface-muted sm:min-h-0 sm:px-2"
                  >
                    {t("auth.signOut")}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main
          ref={mainRef}
          id="main-content"
          className="mx-auto max-w-[120rem] lg:mx-0 lg:max-w-none px-4 py-6 pb-28 outline-none sm:px-6 lg:pb-6 lg:px-8"
          tabIndex={-1}
        >
          <PageTransition routeKey={routeKey}>
            <Outlet />
          </PageTransition>
        </main>
        <AutoAssignNotice />
        <MobileNav />
        </div>
      </div>
    </AnnouncementProvider>
  );
}
