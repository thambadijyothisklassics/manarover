import { syncGuestCartIntoAccount } from "../lib/guestCart";
import { allModeCartCount, offlineShopCartCount, modeCartPath } from "../lib/modeCart";
import { shopModeFromSearch } from "../lib/shopDelivery";
import { getAuthSession } from "../lib/api";
import { prefetchRouteModule } from "../lib/routePrefetch";
import { lazy, Suspense, useEffect, useRef, useState, type ComponentProps } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { JWT_AUTH_CHANGED_EVENT, notifyJwtAuthChanged } from "../lib/jwtAuth";
import { dashboardForRole } from "../lib/roleAccess";
import "../styles/site-header-ecommerce.css";
import { ShopCategoryMenu } from "./ShopCategoryMenu";
import { FiChevronDown, FiMenu, FiSearch, FiShoppingCart, FiUser, FiX } from "react-icons/fi";
const ActiveDeliveryChatNav = lazy(() => import("./ActiveDeliveryChatNav").then(m => ({ default: m.ActiveDeliveryChatNav })));

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

type CurrentUser = {
  id: string;
  full_name?: string;
  email: string;
  role: string;
};

type HeaderSurface =
  | "storefront"
  | "seller"
  | "delivery"
  | "manager"
  | "complaints"
  | "shared_dashboard";

type OperationalMode = "seller" | "delivery" | "manager" | "complaints";

function normalizePathname(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

function matchesRoutePrefix(cleanPath: string, prefix: string): boolean {
  return cleanPath === prefix || cleanPath.startsWith(`${prefix}/`);
}

function routeSurfaceKind(cleanPath: string): HeaderSurface {
  if (matchesRoutePrefix(cleanPath, "/seller")) return "seller";
  if (matchesRoutePrefix(cleanPath, "/delivery")) return "delivery";
  if (
    matchesRoutePrefix(cleanPath, "/seller-delivery-manager")
    || matchesRoutePrefix(cleanPath, "/delivery-dispatch")
  ) {
    return "manager";
  }
  if (matchesRoutePrefix(cleanPath, "/complaint-management")) return "complaints";
  if (cleanPath === "/dashboard") return "shared_dashboard";
  return "storefront";
}

function resolveOperationalMode(
  surface: HeaderSurface,
  role: string | undefined,
): OperationalMode | null {
  if (surface === "seller") return role === "seller" ? "seller" : null;
  if (surface === "delivery") return role === "delivery" ? "delivery" : null;
  if (surface === "manager") return role === "seller_delivery_manager" ? "manager" : null;
  if (surface === "complaints") {
    return role === "complaint_manager" || role === "admin" ? "complaints" : null;
  }
  if (surface === "shared_dashboard") {
    if (role === "seller") return "seller";
    if (role === "delivery") return "delivery";
    if (role === "seller_delivery_manager") return "manager";
    if (role === "complaint_manager") return "complaints";
  }
  return null;
}

function profileRouteForRole(role: string | undefined): string {
  switch (role) {
    case "admin":
      return "/admin/profile";
    case "seller":
      return "/seller/profile";
    case "delivery":
      return "/delivery/profile";
    case "seller_delivery_manager":
      return "/seller-delivery-manager/profile";
    default:
      return "/profile";
  }
}

function portalLabelForRole(role: string | undefined): string {
  switch (role) {
    case "admin":
      return "Dashboard";
    case "seller":
      return "Seller Dashboard";
    case "delivery":
      return "Delivery Dashboard";
    case "seller_delivery_manager":
      return "Manager Dashboard";
    case "complaint_manager":
      return "Complaint Portal";
    default:
      return "Dashboard";
  }
}

function operationalSubtitle(mode: OperationalMode): string {
  switch (mode) {
    case "seller":
      return "SELLER PORTAL";
    case "delivery":
      return "DELIVERY PORTAL";
    case "manager":
      return "SELLER DELIVERY MANAGER";
    case "complaints":
      return "COMPLAINT PORTAL";
  }
}

/** Shared desktop/mobile navigation link, with an active marker for deep routes. */
type HeaderMenuLinkProps = Omit<ComponentProps<typeof NavLink>, "className"> & {
  className?: string;
};
function HeaderMenuLink({ className = "", ...props }: HeaderMenuLinkProps) {
  return <NavLink {...props} className={({ isActive }) =>
    [className, isActive ? "active" : ""].filter(Boolean).join(" ")
  } />;
}

export function SiteHeader() {
  const navigate = useNavigate();
  const location = useLocation();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [csrf, setCsrf] = useState("");
  const [count, setCount] = useState(allModeCartCount() + offlineShopCartCount());
  const [mobile, setMobile] = useState(false);
  const [busy, setBusy] = useState(false);
  const accountMenuRef = useRef<HTMLDetailsElement>(null);

  // Keep auth separate from navigation: switching tabs/routes must not fetch
  // /auth/session, /auth/me, and the entire customer cart again.
  useEffect(() => {
    let live = true;
    async function refreshAuth(force = false) {
      if (!force && document.visibilityState === "hidden") return;
      try {
        const state = await getAuthSession();
        if (!live) return;
        setUser(state.authenticated ? state.user as CurrentUser : null);
        setCsrf(state.csrf_token || "");
      } catch {
        // A transient network error must not force a logout or discard a
        // previously validated JWT UI identity.
      } finally {
        if (live) setAuthLoaded(true);
      }
    }
    void refreshAuth(true);
    const timer = window.setInterval(() => void refreshAuth(false), 120_000);
    const visible = () => { if (document.visibilityState === "visible") void refreshAuth(false); };
    const onAuthChanged = () => void refreshAuth(true);
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, onAuthChanged);
    document.addEventListener("visibilitychange", visible);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener(JWT_AUTH_CHANGED_EVENT, onAuthChanged);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);

  // Display all independent cart counts without a full backend cart request.
  useEffect(() => {
    let live = true;
    const refresh = () => { if (live) setCount(allModeCartCount(user?.role === "user" ? user.id : undefined) + offlineShopCartCount()); };
    refresh();
    if (user?.role === "user") void syncGuestCartIntoAccount().then(refresh).catch(refresh);
    window.addEventListener("cart-updated", refresh);
    window.addEventListener("offline-shop-cart-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      live = false;
      window.removeEventListener("cart-updated", refresh);
      window.removeEventListener("offline-shop-cart-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [user?.id, user?.role]);

  // Close open account dropdown and mobile drawer on route change, outside click, or Escape.
  useEffect(() => {
    if (accountMenuRef.current) accountMenuRef.current.open = false;
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (accountMenuRef.current?.open && !accountMenuRef.current.contains(event.target as Node)) {
        accountMenuRef.current.open = false;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (accountMenuRef.current?.open) accountMenuRef.current.open = false;
        setMobile(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const logout = async () => {
    setBusy(true);
    try {
      const r = await fetch(`${BASE}/react/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ csrf_token: csrf }),
      });
      if (!r.ok) throw new Error("Logout failed");
      setUser(null);
      setCsrf("");
      notifyJwtAuthChanged();
      navigate("/");
    } catch {
      window.location.href = "/react/login";
    } finally {
      setBusy(false);
      setMobile(false);
    }
  };

  const close = () => {
    setMobile(false);
    if (accountMenuRef.current) accountMenuRef.current.open = false;
  };

  const handleSearchClick = () => {
    close();
    const catalogueEl = document.getElementById("catalogue");
    if (catalogueEl) {
      const y = catalogueEl.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      return;
    }
    navigate("/general-buy");
  };

  const handlePrefetch = (event: React.SyntheticEvent<HTMLElement>) => {
    const anchor = (event.target as HTMLElement).closest?.("a[href]");
    if (anchor instanceof HTMLAnchorElement) prefetchRouteModule(anchor.pathname);
  };

  const cleanPath = normalizePathname(location.pathname);
  const surface = routeSurfaceKind(cleanPath);
  const role = user?.role;
  const isAssociate = ["user", "seller", "delivery", "seller_delivery_manager"].includes(role || "");
  const isDelivery = role === "delivery";
  const isStaff = Boolean(role && role !== "user");

  // Storefront and customer shopping routes ALWAYS render the Mana Rover customer
  // header regardless of which account role is currently signed in.
  const isStorefront =
    surface === "storefront" ||
    (surface === "shared_dashboard" && authLoaded && role === "user");

  const searchParams = new URLSearchParams(location.search);
  const cartHref = searchParams.get("delivery") === "offline"
    ? "/store/cart?delivery=offline"
    : matchesRoutePrefix(cleanPath, "/offline-shops")
      ? (searchParams.get("shop")
        ? `/store/cart?delivery=offline&shop=${encodeURIComponent(searchParams.get("shop") || "")}`
        : "/store/cart?delivery=offline")
      : modeCartPath(
        matchesRoutePrefix(cleanPath, "/quick-buy")
          ? "quick"
          : matchesRoutePrefix(cleanPath, "/farmer-products")
            ? "farmer"
            : shopModeFromSearch(location.search, "general"),
      );

  if (isStorefront) {
    const accountActions = user ? (
      <>
        {isStaff && (
          <HeaderMenuLink to={dashboardForRole(user.role)} onClick={close}>
            {portalLabelForRole(user.role)}
          </HeaderMenuLink>
        )}
        <HeaderMenuLink to={profileRouteForRole(user.role)} onClick={close}>My Profile</HeaderMenuLink>
        <button type="button" disabled={busy} onClick={() => void logout()}>
          {busy ? "Signing out…" : "Logout"}
        </button>
      </>
    ) : (
      <>
        <HeaderMenuLink to="/react/login" onClick={close}>Login</HeaderMenuLink>
        <HeaderMenuLink className="ec-site-signup" to="/register/user" onClick={close}>Create Account</HeaderMenuLink>
      </>
    );

    return (
      <header
        className="ec-site-header ec-site-header--storefront"
        onMouseOver={handlePrefetch}
        onFocusCapture={handlePrefetch}
      >
          <div className="ec-site-inner">
            <nav className="ec-storefront-left" aria-label="Primary shopping navigation">
              <HeaderMenuLink end to="/" onClick={close}>Home</HeaderMenuLink>
              <ShopCategoryMenu close={close} />
              <HeaderMenuLink to="/offline-shops" onClick={close}>Stores</HeaderMenuLink>
            </nav>

            <Link to="/" onClick={close} className="ec-site-brand ec-storefront-brand" aria-label="Mana Rover home">
              MANA ROVER
            </Link>

            <div className="ec-storefront-right">
              <HeaderMenuLink
                to="/contact-us"
                onClick={close}
                className="ec-header-contact-link"
              >
                Contact
              </HeaderMenuLink>
              <button
                type="button"
                onClick={handleSearchClick}
                className="ec-header-icon-button"
                aria-label="Search catalogue"
              >
                <FiSearch aria-hidden="true" />
              </button>
              <HeaderMenuLink to={cartHref} onClick={close} className="ec-header-icon-button ec-site-cart-link" aria-label="My carts">
                <FiShoppingCart className="ec-site-cart-icon" aria-hidden="true" />
                {count > 0 && <b className="ec-site-badge">{count}</b>}
              </HeaderMenuLink>

              <details ref={accountMenuRef} className="ec-account-menu">
                <summary>
                  <FiUser aria-hidden="true" />
                  <span>My Account</span>
                  <FiChevronDown className="ec-account-chevron" aria-hidden="true" />
                </summary>
                <div className="ec-account-menu__panel">
                  {role === "user" && <HeaderMenuLink to="/orders" onClick={close}>My Orders</HeaderMenuLink>}
                  {role === "user" && <HeaderMenuLink to="/addresses" onClick={close}>My Addresses</HeaderMenuLink>}
                  {role === "user" && <HeaderMenuLink to="/recharges" onClick={close}>Recharges</HeaderMenuLink>}
                  {role === "user" && <HeaderMenuLink to="/wallet" onClick={close}>RoverPay</HeaderMenuLink>}
                  <HeaderMenuLink to="/about-us" onClick={close}>About Us</HeaderMenuLink>
                  {isAssociate && <HeaderMenuLink to="/associate" onClick={close}>Associate Program</HeaderMenuLink>}
                  {(role === "user" || isDelivery) && user && (
                    <Suspense fallback={null}><ActiveDeliveryChatNav userId={user.id} /></Suspense>
                  )}
                  {accountActions}
                </div>
              </details>
            </div>

            <div className="ec-site-mobile-actions">
              <button
                type="button"
                onClick={handleSearchClick}
                className="ec-header-icon-button"
                aria-label="Search catalogue"
              >
                <FiSearch aria-hidden="true" />
              </button>
              <HeaderMenuLink to={cartHref} onClick={close} className="ec-header-icon-button ec-site-cart-link" aria-label="My carts">
                <FiShoppingCart className="ec-site-cart-icon" aria-hidden="true" />
                {count > 0 && <b className="ec-site-badge">{count}</b>}
              </HeaderMenuLink>
              <button
                className="ec-site-toggle"
                type="button"
                aria-expanded={mobile}
                aria-label={mobile ? "Close menu" : "Open menu"}
                onClick={() => setMobile(!mobile)}
              >
                {mobile ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
              </button>
            </div>

            <nav aria-label="Mobile menu" className={`ec-site-nav ec-site-mobile-nav ${mobile ? "is-open" : ""}`}>
              <HeaderMenuLink end to="/" onClick={close}>Home</HeaderMenuLink>
              <ShopCategoryMenu close={close} />
              <HeaderMenuLink to="/offline-shops" onClick={close}>Stores</HeaderMenuLink>
              {role === "user" && <HeaderMenuLink to="/orders" onClick={close}>My Orders</HeaderMenuLink>}
              {role === "user" && <HeaderMenuLink to="/addresses" onClick={close}>My Addresses</HeaderMenuLink>}
              {role === "user" && <HeaderMenuLink to="/recharges" onClick={close}>Recharges</HeaderMenuLink>}
              {role === "user" && <HeaderMenuLink to="/wallet" onClick={close}>RoverPay</HeaderMenuLink>}
              <HeaderMenuLink to={cartHref} onClick={close} className="ec-site-cart-link">
                <FiShoppingCart className="ec-site-cart-icon" aria-hidden="true" />
                <span>My Carts</span>
                {count > 0 && <b className="ec-site-badge">{count}</b>}
              </HeaderMenuLink>
              <HeaderMenuLink to="/about-us" onClick={close}>About Us</HeaderMenuLink>
              <HeaderMenuLink to="/contact-us" onClick={close}>Contact</HeaderMenuLink>
              {isAssociate && <HeaderMenuLink to="/associate" onClick={close}>Associate Program</HeaderMenuLink>}
            {accountActions}
          </nav>
        </div>
      </header>
    );
  }

  const operationalMode = authLoaded ? resolveOperationalMode(surface, role) : null;
  if (!operationalMode) {
    return (
      <header className="ec-site-header" aria-busy={!authLoaded}>
        <div className="ec-site-inner">
          <span className="ec-site-brand">
            MANA ROVER
            <span>Account Portal</span>
          </span>
        </div>
      </header>
    );
  }

  const operationalHome = user ? dashboardForRole(user.role) : "/";

  return (
    <header className="ec-site-header">
      <div className="ec-site-inner">
        <Link
          to={operationalHome}
          onClick={close}
          className="ec-site-brand"
        >
          MANA ROVER
          <span>{operationalSubtitle(operationalMode)}</span>
        </Link>
        <button
          className="ec-site-toggle"
          type="button"
          aria-expanded={mobile}
          aria-label="Toggle menu"
          onClick={() => setMobile(!mobile)}
        >
          {mobile ? "✕" : "☰"}
        </button>
        <nav
          aria-label="Main menu"
          className={`ec-site-nav ${mobile ? "is-open" : ""}`}
          onMouseOver={handlePrefetch}
          onFocusCapture={handlePrefetch}
        >
          {operationalMode === "manager" ? (
            <>
              <HeaderMenuLink to="/seller-delivery-manager/dashboard" onClick={close}>Manager Dashboard</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/seller-responses" onClick={close}>Seller Responses</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/delivery-dispatch" onClick={close}>Delivery Dispatch</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/collection-transfers" onClick={close}>Product Collection</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/returns" onClick={close}>Return Collections</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/general-orders" onClick={close}>RoverMart</HeaderMenuLink>
              <HeaderMenuLink to="/seller-delivery-manager/manage-multiple-bookings" onClick={close}>Manage Bookings</HeaderMenuLink>
            </>
          ) : operationalMode === "seller" ? (
            <>
              <HeaderMenuLink to="/seller/dashboard" onClick={close}>Seller Dashboard</HeaderMenuLink>
              <HeaderMenuLink to="/seller/catalog-selection" onClick={close}>Shared Catalogue</HeaderMenuLink>
              <HeaderMenuLink to="/seller/custom-catalogues" onClick={close}>My Catalogues</HeaderMenuLink>
              <HeaderMenuLink to="/seller/bookings" onClick={close}>Bookings</HeaderMenuLink>
              <HeaderMenuLink to="/seller/returns" onClick={close}>Returns & Cancellations</HeaderMenuLink>
              <HeaderMenuLink to="/seller/live-bookings" onClick={close}>⚡ Live Bookings</HeaderMenuLink>
              <HeaderMenuLink to="/seller/collection-transfers" onClick={close}>Product Transfers</HeaderMenuLink>
              <HeaderMenuLink to="/seller/inventory" onClick={close}>Inventory</HeaderMenuLink>
              <HeaderMenuLink to="/seller/offline-shop" onClick={close}>My Store</HeaderMenuLink>
            </>
          ) : operationalMode === "delivery" ? (
            <>
              <HeaderMenuLink to="/delivery/dashboard" onClick={close}>Delivery Dashboard</HeaderMenuLink>
              <HeaderMenuLink to="/delivery/live-bookings" onClick={close}>⚡ Live Bookings</HeaderMenuLink>
              <HeaderMenuLink to="/delivery/batches" onClick={close}>My Deliveries</HeaderMenuLink>
            </>
          ) : (
            <HeaderMenuLink to="/complaint-management" onClick={close}>Complaint Management</HeaderMenuLink>
          )}
          {isAssociate && <HeaderMenuLink to="/associate" onClick={close}>Associate Program</HeaderMenuLink>}
          {isDelivery && user && (
            <Suspense fallback={null}><ActiveDeliveryChatNav userId={user.id} /></Suspense>
          )}
          {user && (
            <>
              <HeaderMenuLink
                to={profileRouteForRole(user.role)}
                onClick={close}
                className="ec-site-user"
                aria-label="My Profile"
              >
                My Profile
              </HeaderMenuLink>
              <button type="button" disabled={busy} onClick={() => void logout()}>
                {busy ? "Signing out…" : "Logout"}
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
