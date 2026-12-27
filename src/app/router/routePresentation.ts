const HEADER_HIDDEN_PATHS = new Set([
  "/react/login",
  "/login",
  "/register",
  "/register/user",
  "/register/seller",
  "/register/dealer",
  "/register/delivery",
  "/register/service-provider",
]);

const FOOTER_VISIBLE_PATHS = new Set([
  "/",
  "/home",
  "/about-us",
  "/contact-us",
  "/privacy-policy",
  "/terms-conditions",
  "/refund-policy",
  "/shopping-policy",
]);

export function normalizeRoutePath(pathname: string) {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function isStaffPortalPath(pathname: string) {
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/seller" ||
    pathname.startsWith("/seller/") ||
    pathname === "/delivery" ||
    pathname.startsWith("/delivery/") ||
    pathname === "/seller-delivery-manager" ||
    pathname.startsWith("/seller-delivery-manager/") ||
    pathname.startsWith("/delivery-dispatch/") ||
    pathname === "/complaint-management"
  );
}

export function getRoutePresentation(pathname: string) {
  const path = normalizeRoutePath(pathname);
  const staffPortal = isStaffPortalPath(path);

  return {
    hideHeader:
      HEADER_HIDDEN_PATHS.has(path) ||
      path === "/home-services" ||
      path.startsWith("/home-services/") ||
      path === "/service-checkout" ||
      path === "/my-bookings" ||
      staffPortal,
    showFooter: FOOTER_VISIBLE_PATHS.has(path),
    staffPortal,
  };
}
