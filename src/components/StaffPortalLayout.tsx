import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ArrowLeftRight,
  BadgeCheck,
  Boxes,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Coins,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  MessageSquareWarning,
  Network,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  RotateCcw,
  Route as RouteIcon,
  ShieldCheck,
  Store,
  Truck,
  User,
  Wallet,
  X,
  Zap,
} from "lucide-react";

import { getAuthSession, type AuthSessionUser } from "../lib/api";
import { JWT_AUTH_CHANGED_EVENT, notifyJwtAuthChanged } from "../lib/jwtAuth";
import { prefetchRouteModule } from "../lib/routePrefetch";
import { dashboardForRole } from "../lib/roleAccess";
import { RoleRouteGuard } from "./RoleRouteGuard";
import { DeferredOutlet } from "./DeferredOutlet";
import "../styles/admin-portal.css";

export type StaffPortalRole =
  | "seller"
  | "delivery"
  | "seller_delivery_manager"
  | "complaint_manager";

interface StaffNavItem {
  id: string;
  label: string;
  to: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  matchPrefixes: string[];
  exact?: boolean;
}

interface StaffNavGroup {
  id: string;
  label: string;
  items: StaffNavItem[];
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

const PORTAL_META: Record<
  StaffPortalRole,
  { title: string; subtitle: string; homeTo: string; profileTo: string }
> = {
  seller: {
    title: "Seller Portal",
    subtitle: "Operations & Storefront",
    homeTo: "/seller/dashboard",
    profileTo: "/seller/profile",
  },
  delivery: {
    title: "Delivery Portal",
    subtitle: "Rider Operations",
    homeTo: "/delivery/dashboard",
    profileTo: "/delivery/profile",
  },
  seller_delivery_manager: {
    title: "Manager Portal",
    subtitle: "Seller & Dispatch",
    homeTo: "/seller-delivery-manager/dashboard",
    profileTo: "/seller-delivery-manager/profile",
  },
  complaint_manager: {
    title: "Complaint Portal",
    subtitle: "Support Desk",
    homeTo: "/complaint-management",
    profileTo: "/profile",
  },
};

const NAV_BY_ROLE: Record<StaffPortalRole, StaffNavGroup[]> = {
  seller: [
    {
      id: "overview",
      label: "Dashboard",
      items: [
        {
          id: "seller-dash",
          label: "Seller Dashboard",
          to: "/seller/dashboard",
          icon: LayoutDashboard,
          matchPrefixes: ["/seller/dashboard", "/seller"],
          exact: true,
        },
      ],
    },
    {
      id: "orders",
      label: "Orders & Fulfilment",
      items: [
        {
          id: "seller-live",
          label: "Live Bookings",
          to: "/seller/live-bookings",
          icon: Zap,
          matchPrefixes: ["/seller/live-bookings"],
        },
        {
          id: "seller-bookings",
          label: "Seller Bookings",
          to: "/seller/bookings",
          icon: ClipboardList,
          matchPrefixes: ["/seller/bookings"],
        },
        {
          id: "seller-sub-bookings",
          label: "Subscription Bookings",
          to: "/seller/subscription-bookings",
          icon: Repeat,
          matchPrefixes: ["/seller/subscription-bookings"],
        },
        {
          id: "seller-returns",
          label: "Returns & Cancellations",
          to: "/seller/returns",
          icon: RotateCcw,
          matchPrefixes: ["/seller/returns"],
        },
      ],
    },
    {
      id: "catalogue",
      label: "Catalogue & Inventory",
      items: [
        {
          id: "seller-shared",
          label: "Shared Catalogue",
          to: "/seller/catalog-selection",
          icon: Package,
          matchPrefixes: ["/seller/catalog-selection"],
        },
        {
          id: "seller-custom",
          label: "My Catalogues",
          to: "/seller/custom-catalogues",
          icon: FolderKanban,
          matchPrefixes: ["/seller/custom-catalogues", "/seller/catalog-proposals"],
        },
        {
          id: "seller-inventory",
          label: "Inventory",
          to: "/seller/inventory",
          icon: Boxes,
          matchPrefixes: ["/seller/inventory"],
        },
        {
          id: "seller-subscriptions",
          label: "Subscriptions",
          to: "/seller/subscriptions",
          icon: Repeat,
          matchPrefixes: ["/seller/subscriptions"],
        },
        {
          id: "seller-offline",
          label: "My Store",
          to: "/seller/offline-shop",
          icon: Store,
          matchPrefixes: ["/seller/offline-shop"],
        },
      ],
    },
    {
      id: "finance",
      label: "Finance & KYC",
      items: [
        {
          id: "seller-earnings",
          label: "My Earnings",
          to: "/seller/earnings",
          icon: Coins,
          matchPrefixes: ["/seller/earnings"],
        },
        {
          id: "seller-schedule",
          label: "RoverPay Schedule",
          to: "/seller/payment-schedule",
          icon: Wallet,
          matchPrefixes: ["/seller/payment-schedule"],
        },
        {
          id: "seller-records",
          label: "RoverPay Records",
          to: "/seller/payment-records",
          icon: CreditCard,
          matchPrefixes: ["/seller/payment-records"],
        },
        {
          id: "seller-rzp",
          label: "Razorpay Setup",
          to: "/seller/payments/razorpay",
          icon: CreditCard,
          matchPrefixes: ["/seller/payments/razorpay"],
        },
        {
          id: "seller-kyc",
          label: "Verification",
          to: "/seller/verification",
          icon: ShieldCheck,
          matchPrefixes: ["/seller/verification"],
        },
        {
          id: "seller-loc",
          label: "Service Location",
          to: "/seller/location-change",
          icon: MapPin,
          matchPrefixes: ["/seller/location-change"],
        },
      ],
    },
    {
      id: "support",
      label: "Support & Network",
      items: [
        {
          id: "seller-support",
          label: "Support Tickets",
          to: "/seller/support/tickets",
          icon: LifeBuoy,
          matchPrefixes: ["/seller/support"],
        },
        {
          id: "seller-assoc",
          label: "Associate Program",
          to: "/associate",
          icon: Network,
          matchPrefixes: ["/associate"],
        },
      ],
    },
  ],
  delivery: [
    {
      id: "overview",
      label: "Dashboard",
      items: [
        {
          id: "del-dash",
          label: "Delivery Dashboard",
          to: "/delivery/dashboard",
          icon: LayoutDashboard,
          matchPrefixes: ["/delivery/dashboard", "/delivery"],
          exact: true,
        },
      ],
    },
    {
      id: "operations",
      label: "Deliveries & Routes",
      items: [
        {
          id: "del-live",
          label: "Live Bookings",
          to: "/delivery/live-bookings",
          icon: Zap,
          matchPrefixes: ["/delivery/live-bookings"],
        },
        {
          id: "del-batches",
          label: "My Delivery Batches",
          to: "/delivery/batches",
          icon: Truck,
          matchPrefixes: ["/delivery/batches"],
        },
      ],
    },
    {
      id: "finance",
      label: "Finance & Verification",
      items: [
        {
          id: "del-earn",
          label: "My Earnings & COD",
          to: "/delivery/earnings",
          icon: Coins,
          matchPrefixes: ["/delivery/earnings"],
        },
        {
          id: "del-sched",
          label: "RoverPay Schedule",
          to: "/delivery/payment-schedule",
          icon: Wallet,
          matchPrefixes: ["/delivery/payment-schedule"],
        },
        {
          id: "del-records",
          label: "RoverPay Records",
          to: "/delivery/payment-records",
          icon: CreditCard,
          matchPrefixes: ["/delivery/payment-records"],
        },
        {
          id: "del-kyc",
          label: "Verification",
          to: "/delivery/verification",
          icon: BadgeCheck,
          matchPrefixes: ["/delivery/verification"],
        },
        {
          id: "del-loc",
          label: "Location Change",
          to: "/delivery/location-change",
          icon: MapPin,
          matchPrefixes: ["/delivery/location-change"],
        },
      ],
    },
    {
      id: "support",
      label: "Support & Network",
      items: [
        {
          id: "del-support",
          label: "Support Tickets",
          to: "/delivery/support/tickets",
          icon: LifeBuoy,
          matchPrefixes: ["/delivery/support"],
        },
        {
          id: "del-assoc",
          label: "Associate Program",
          to: "/associate",
          icon: Network,
          matchPrefixes: ["/associate"],
        },
      ],
    },
  ],
  seller_delivery_manager: [
    {
      id: "overview",
      label: "Dashboard",
      items: [
        {
          id: "mgr-dash",
          label: "Manager Dashboard",
          to: "/seller-delivery-manager/dashboard",
          icon: LayoutDashboard,
          matchPrefixes: ["/seller-delivery-manager/dashboard", "/seller-delivery-manager"],
          exact: true,
        },
      ],
    },
    {
      id: "dispatch",
      label: "Fulfilment & Dispatch",
      items: [
        {
          id: "mgr-responses",
          label: "Seller Responses",
          to: "/seller-delivery-manager/seller-responses",
          icon: ClipboardList,
          matchPrefixes: [
            "/seller-delivery-manager/seller-responses",
            "/seller-delivery-manager/bookings",
          ],
        },
        {
          id: "mgr-dispatch",
          label: "Delivery Dispatch",
          to: "/seller-delivery-manager/delivery-dispatch",
          icon: RouteIcon,
          matchPrefixes: [
            "/seller-delivery-manager/delivery-dispatch",
            "/seller-delivery-manager/manage-multiple-bookings",
            "/delivery-dispatch",
          ],
        },
        {
          id: "mgr-general",
          label: "RoverMart",
          to: "/seller-delivery-manager/general-orders",
          icon: Truck,
          matchPrefixes: ["/seller-delivery-manager/general-orders"],
        },
        {
          id: "mgr-transfers",
          label: "Product Collection",
          to: "/seller-delivery-manager/collection-transfers",
          icon: ArrowLeftRight,
          matchPrefixes: ["/seller-delivery-manager/collection-transfers"],
        },
        {
          id: "mgr-returns",
          label: "Return Collections",
          to: "/seller-delivery-manager/returns",
          icon: RotateCcw,
          matchPrefixes: ["/seller-delivery-manager/returns"],
        },
      ],
    },
    {
      id: "network",
      label: "Network",
      items: [
        {
          id: "mgr-assoc",
          label: "Associate Program",
          to: "/associate",
          icon: Network,
          matchPrefixes: ["/associate"],
        },
      ],
    },
  ],
  complaint_manager: [
    {
      id: "support",
      label: "Support Operations",
      items: [
        {
          id: "cm-desk",
          label: "Complaint Management",
          to: "/complaint-management",
          icon: MessageSquareWarning,
          matchPrefixes: ["/complaint-management"],
        },
      ],
    },
  ],
};

function matchesPrefix(pathname: string, item: StaffNavItem): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (item.exact) return item.matchPrefixes.some((p) => clean === p);
  return item.matchPrefixes.some((p) => clean === p || clean.startsWith(`${p}/`));
}

function userInitials(name?: string, email?: string): string {
  const clean = String(name || "").trim();
  if (clean) {
    return clean
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("");
  }
  return String(email || "MR").trim().slice(0, 2).toUpperCase() || "MR";
}

export function StaffPortalLayout({ portal }: { portal: StaffPortalRole }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("mr.staff.sidebar.collapsed") === "1";
    } catch {
      return false;
    }
  });
  const routeKey = `${location.pathname}${location.search}`;
  const [mobileOpenForRoute, setMobileOpenForRoute] = useState<string | null>(null);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [profileOpenForRoute, setProfileOpenForRoute] = useState<string | null>(null);
  const mobileOpen = mobileOpenForRoute === routeKey;
  const profileOpen = profileOpenForRoute === routeKey;
  const [loggingOut, setLoggingOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const meta = PORTAL_META[portal];
  const groups = NAV_BY_ROLE[portal];

  useEffect(() => {
    let active = true;
    const syncAuth = () => {
      void getAuthSession()
        .then((session) => {
          if (!active) return;
          setUser(session.user || null);
          setCsrfToken(session.csrf_token || "");
        })
        .catch(() => {
          // Transient session error handled by RoleRouteGuard / individual pages.
        });
    };
    syncAuth();
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, syncAuth);
    return () => {
      active = false;
      window.removeEventListener(JWT_AUTH_CHANGED_EVENT, syncAuth);
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setProfileOpenForRoute(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpenForRoute(null);
        setProfileOpenForRoute(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const breadcrumb = (() => {
    const clean = location.pathname.replace(/\/+$/, "") || meta.homeTo;
    for (const g of groups) {
      for (const item of g.items) {
        if (matchesPrefix(clean, item)) {
          return { group: g.label, title: item.label };
        }
      }
    }
    return { group: meta.title, title: "Workspace" };
  })();

  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("mr.staff.sidebar.collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage error.
      }
      return next;
    });
  }

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const r = await fetch(`${API_BASE}/react/api/auth/logout`, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({ csrf_token: csrfToken }),
      });
      if (!r.ok) throw new Error("Logout failed");
      notifyJwtAuthChanged();
      navigate("/");
    } catch {
      window.location.href = "/react/login";
    } finally {
      setLoggingOut(false);
    }
  }

  const profileActive = location.pathname.startsWith(meta.profileTo);

  return (
    <RoleRouteGuard>
      <div
        className={`mr-admin-shell ${collapsed ? "is-collapsed" : ""} ${
          mobileOpen ? "is-mobile-open" : ""
        }`}
        onMouseOver={(event) => {
          const anchor = (event.target as HTMLElement).closest?.("a[href]");
          if (anchor instanceof HTMLAnchorElement) {
            prefetchRouteModule(anchor.pathname);
          }
        }}
      >
        <div
          className="mr-admin-backdrop"
          aria-hidden="true"
          onClick={() => setMobileOpenForRoute(null)}
        />

        <aside className="mr-admin-sidebar" aria-label={`${meta.title} navigation`}>
          <div className="mr-admin-brand-row">
            <Link to={user ? dashboardForRole(user.role) : meta.homeTo} className="mr-admin-brand">
              <span className="mr-admin-brand-mark" aria-hidden="true">
                MR
              </span>
              <span className="mr-admin-brand-copy">
                <strong>MANA ROVER</strong>
                <span>{meta.title}</span>
              </span>
            </Link>
            <button
              type="button"
              className="mr-icon-btn mr-mobile-close"
              aria-label="Close navigation drawer"
              onClick={() => setMobileOpenForRoute(null)}
            >
              <X size={17} />
            </button>
          </div>

          <nav className="mr-admin-sidebar-scroll" aria-label="Portal modules">
            {groups.map((group) => {
              const groupOpen = openGroups[group.id] !== false;
              return (
                <div className="mr-nav-group" key={group.id}>
                  <button
                    type="button"
                    className="mr-nav-group-btn"
                    aria-expanded={groupOpen}
                    onClick={() =>
                      setOpenGroups((prev) => ({ ...prev, [group.id]: !groupOpen }))
                    }
                  >
                    <span className="mr-nav-group-label">{group.label}</span>
                    {groupOpen ? (
                      <ChevronDown size={13} className="mr-nav-chevron" />
                    ) : (
                      <ChevronRight size={13} className="mr-nav-chevron" />
                    )}
                  </button>

                  {(groupOpen || collapsed) && (
                    <div className="mr-nav-group-items">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const active = matchesPrefix(location.pathname, item);
                        return (
                          <div className="mr-nav-item-wrap" key={item.id}>
                            <div className="mr-nav-row">
                              <Link
                                to={item.to}
                                title={collapsed ? item.label : undefined}
                                className={`mr-nav-link ${active ? "is-active" : ""}`}
                                aria-current={active ? "page" : undefined}
                              >
                                <Icon size={17} strokeWidth={1.9} />
                                <span className="mr-nav-label">{item.label}</span>
                              </Link>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          <div className="mr-admin-sidebar-footer" aria-label="Account controls">
            <Link
              to={meta.profileTo}
              title={collapsed ? "My Profile" : undefined}
              className={`mr-nav-link ${profileActive ? "is-active" : ""}`}
              aria-current={profileActive ? "page" : undefined}
            >
              <User size={17} strokeWidth={1.9} />
              <span className="mr-nav-label">{user?.full_name || "My Profile"}</span>
            </Link>
            <button
              type="button"
              className="mr-nav-link"
              title={collapsed ? "Logout" : undefined}
              disabled={loggingOut}
              onClick={() => void handleLogout()}
            >
              <LogOut size={17} strokeWidth={1.9} />
              <span className="mr-nav-label">{loggingOut ? "Signing out…" : "Logout"}</span>
            </button>
          </div>
        </aside>

        <div className="mr-admin-body">
          <header className="mr-admin-topbar">
            <div className="mr-admin-topbar-left">
              <button
                type="button"
                className="mr-icon-btn mr-mobile-menu-btn"
                aria-label="Open workspace menu"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpenForRoute((prev) => (prev === routeKey ? null : routeKey))}
              >
                <Menu size={18} />
              </button>

              <button
                type="button"
                className="mr-icon-btn mr-desktop-collapse-btn"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-pressed={collapsed}
                onClick={toggleCollapse}
              >
                {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
              </button>

              <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                <strong style={{ fontSize: 14, fontWeight: 600, color: "var(--mr-ink)" }}>
                  {meta.title}
                </strong>
                <span className="mr-admin-pill neutral" style={{ fontSize: 11.5 }}>
                  {meta.subtitle}
                </span>
              </div>
            </div>

            <div className="mr-admin-topbar-right">
              <Link className="mr-admin-btn secondary sm" to="/">
                Storefront
              </Link>

              <div className="mr-topbar-menu" ref={profileRef}>
                <button
                  type="button"
                  className="mr-profile-trigger"
                  aria-expanded={profileOpen}
                  onClick={() =>
                    setProfileOpenForRoute((prev) => (prev === routeKey ? null : routeKey))
                  }
                >
                  <span className="mr-profile-avatar" aria-hidden="true">
                    {userInitials(user?.full_name, user?.email)}
                  </span>
                  <span className="mr-profile-meta">
                    <strong>{user?.full_name || user?.email || "Account"}</strong>
                    <span>{meta.title}</span>
                  </span>
                  <ChevronDown size={14} style={{ color: "var(--mr-muted)" }} />
                </button>

                {profileOpen && (
                  <div className="mr-topbar-popover" role="menu" aria-label="Account menu">
                    <div className="mr-topbar-popover-head">
                      <strong>{user?.full_name || "Account"}</strong>
                      <small>{user?.email || "Signed in"}</small>
                    </div>
                    <Link className="mr-topbar-popover-item" to={meta.profileTo}>
                      <span>My Profile</span>
                    </Link>
                    <Link className="mr-topbar-popover-item" to={meta.homeTo}>
                      <span>Dashboard</span>
                    </Link>
                    <button
                      type="button"
                      className="mr-topbar-popover-item is-danger"
                      disabled={loggingOut}
                      onClick={() => void handleLogout()}
                    >
                      <span>{loggingOut ? "Signing out…" : "Logout"}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <main className="mr-admin-main">
            <div className="mr-admin-page">
              <nav className="mr-admin-breadcrumb" aria-label="Breadcrumb">
                <Link to={meta.homeTo}>Mana Rover {meta.title}</Link>
                <span aria-hidden="true">/</span>
                <Fragment>
                  <span>{breadcrumb.group}</span>
                  <span aria-hidden="true">/</span>
                  <strong>{breadcrumb.title}</strong>
                </Fragment>
              </nav>

              <div className="mr-admin-route-content">
                <DeferredOutlet />
              </div>
            </div>
          </main>
        </div>
      </div>
    </RoleRouteGuard>
  );
}

export default StaffPortalLayout;
