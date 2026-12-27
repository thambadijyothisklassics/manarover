/** Centralized role routing. Server permissions remain the source of truth. */
export type AccountRole =
  | "admin" | "dealer" | "seller" | "seller_delivery_manager"
  | "delivery" | "complaint_manager" | "user";

export function dashboardForRole(role: string | undefined): string {
  switch (String(role || "").trim().toLowerCase()) {
    case "admin": return "/admin";
    case "seller": return "/seller/dashboard";
    case "seller_delivery_manager": return "/seller-delivery-manager/dashboard";
    case "delivery": return "/delivery/dashboard";
    case "complaint_manager": return "/complaint-management";
    case "user": return "/";
    case "dealer": return "/dealer/bulk-buy";
    default: return "/react/login";
  }
}

/** Restrict private UI routes before mounting pages that call role-protected APIs. */
export function rolesForPath(path: string): readonly string[] | null {
  const clean = (path || "/").replace(/\/+$/, "") || "/";
  if (clean === "/admin/services/jobs/complaints" || clean === "/admin/services/jobs/current") return ["admin", "complaint_manager"];
  if (clean === "/offline-bills" || clean.startsWith("/offline-cp-pay/") || clean === "/my-bookings" || clean === "/service-checkout") return ["user"];
  if (clean.startsWith("/dealer/")) return ["dealer"];
  if (clean.startsWith("/seller/verification")) return ["seller", "dealer"];
  if (clean === "/admin" || clean.startsWith("/admin/")) return ["admin"];
  if (clean === "/seller-delivery-manager" || clean.startsWith("/seller-delivery-manager/")) {
    return ["seller_delivery_manager"];
  }
  if (clean === "/seller" || clean.startsWith("/seller/")) return ["seller"];
  if (clean === "/delivery" || clean.startsWith("/delivery/")) return ["delivery"];
  if (clean === "/complaint-management" || clean.startsWith("/complaint-management/")) {
    return ["complaint_manager", "admin"];
  }
  if (clean === "/dashboard" || clean === "/profile") return ["admin", "seller", "seller_delivery_manager", "delivery", "complaint_manager", "user", "dealer"];
  return null;
}

export function allowedRoute(role: string | undefined, pathname: string): boolean {
  const allowed = rolesForPath(pathname);
  return !allowed || allowed.includes(String(role || "").trim().toLowerCase());
}

/** Never trust a stale next=/admin from a previous account after an OTP login. */
export function loginDestination(role: string | undefined, requested: string | null | undefined): string {
  const home = dashboardForRole(role);
  const path = String(requested || "").trim();
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return home;
  const base = path.split(/[?#]/, 1)[0];
  if (base === "/dashboard" || base === "/login" || base === "/react/login") return home;
  // Staff should be taken to their own console rather than a public checkout
  // or a stale admin/seller URL left by a different account.
  if (String(role).toLowerCase() === "dealer") return home;
  if (! ["user", "dealer"].includes(String(role).toLowerCase()) && rolesForPath(base) === null) return home;
  return allowedRoute(role, base) ? path : home;
}
