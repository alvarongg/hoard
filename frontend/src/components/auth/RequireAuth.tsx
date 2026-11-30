import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";

/** Route guard: sends anonymous users to /login and forces a password change. */
export function RequireAuth() {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === "loading") {
    return (
      <div role="status" className="p-8 text-center text-content-muted">
        …
      </div>
    );
  }
  if (status === "anonymous") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (user?.mustChangePassword && location.pathname !== "/settings/account") {
    return <Navigate to="/settings/account" replace />;
  }
  return <Outlet />;
}
