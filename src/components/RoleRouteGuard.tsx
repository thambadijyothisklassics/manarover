import { useEffect, useState, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getJwtAuthIdentity, JWT_AUTH_CHANGED_EVENT } from "../lib/jwtAuth";
import { dashboardForRole, rolesForPath } from "../lib/roleAccess";

interface Check { role: string | null; authenticated: boolean; }

/** Keep unauthorized pages from mounting and making admin-only API requests. */
export function RoleRouteGuard({ children }: { children: ReactNode }) {
  const location = useLocation();
  const restricted = rolesForPath(location.pathname);
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!restricted) return;
    let active = true;
    setError("");
    setCheck(null);
    getJwtAuthIdentity().then(identity => {
      if (active) setCheck({
        role: identity.user?.role || null,
        authenticated: identity.authenticated,
      });
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to verify account access.");
    });
    const changed = () => setAttempt(value => value + 1);
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, changed);
    return () => { active = false; window.removeEventListener(JWT_AUTH_CHANGED_EVENT, changed); };
  }, [Boolean(restricted), attempt]);

  if (!restricted) return <>{children}</>;
  if (error) return (
    <section role="alert" style={{ padding: 28, maxWidth: 560, margin: "auto" }}>
      <h2>Unable to verify account access</h2>
      <p>{error}</p>
      <button type="button" onClick={() => setAttempt(value => value + 1)}>Try again</button>
    </section>
  );
  if (!check) {
    return <div role="status" style={{ padding: 32, textAlign: "center" }}>Checking account access…</div>;
  }
  if (!check.authenticated) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate replace to={`/react/login?next=${next}`} />;
  }
  if (!restricted.includes(String(check.role || "").toLowerCase())) {
    return <Navigate replace to={dashboardForRole(check.role || "")} />;
  }
  return <>{children}</>;
}
