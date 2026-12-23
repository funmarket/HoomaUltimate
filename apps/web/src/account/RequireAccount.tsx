import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useHoomaFrontend } from "@hooma/frontend/shell";
import { useAccount } from "./AccountProvider";

/** Layout route for create forms: asks a visitor for an account before a form is filled in, then returns them to this exact page. */
export function RequireAccount() {
  const { authenticationHref } = useHoomaFrontend();
  const { me, loading, error } = useAccount();
  const location = useLocation();

  if (me) return <Outlet />;
  const href = loading || error ? null : authenticationHref(location.pathname + location.search);
  if (href) return <Navigate to={href} replace />;
  return (
    <div className="hooma-lane--content">
      <p className="status">{loading ? "Loading account…" : error || "Authentication required."}</p>
    </div>
  );
}
