import { useEffect, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { getJwtAuthIdentity } from "../lib/jwtAuth";
export function UnifiedSellerDashboard({ children }: { children: ReactNode }) {
  const [type, setType] = useState<string | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { let alive = true; getJwtAuthIdentity().then(x => { if (alive) setType(x.user?.role === "seller" && x.user?.account_type === "service" ? "service" : "other"); }).catch(() => { if (alive) setError(true); }); return () => { alive = false; }; }, []);
  if (error) return <p role="alert">Unable to verify account. Refresh to retry.</p>;
  if (type === null) return <p role="status">Loading dashboard…</p>;
  return type === "service" ? <Navigate to="/seller/services" replace /> : <>{children}</>;
}
