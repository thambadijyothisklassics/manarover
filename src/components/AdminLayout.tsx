import {
  createContext,
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  Link,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  BadgeCheck,
  Bell,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  CreditCard,
  IndianRupee,
  FolderTree,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  MessageSquareWarning,
  Navigation,
  Network,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Radar,
  RotateCcw,
  Route as RouteIcon,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  TrendingUp,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";

import { getAuthSession, type AuthSessionUser } from "../lib/api";
import { buildCategoryTree } from "../lib/categoryTree";
import { JWT_AUTH_CHANGED_EVENT, notifyJwtAuthChanged } from "../lib/jwtAuth";
import { prefetchRouteModule } from "../lib/routePrefetch";
import {
  loadAdminCatalog,
  loadAdminDashboard,
  type CatalogCategory,
  type CoreApiResponse,
} from "../services/coreCommerceApi";
import { loadBookingNotificationsSession } from "../services/bookingNotificationsApi";
import { RoleRouteGuard } from "./RoleRouteGuard";
import "../styles/admin-portal.css";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export interface AdminPortalContextValue {
  user: AuthSessionUser | null;
  csrfToken: string;
  dashboardData: CoreApiResponse | null;
  categories: CatalogCategory[];
  bookingNewCount: number;
  refreshPortal: () => Promise<void>;
}

const AdminPortalContext = createContext<AdminPortalContextValue>({
  user: null,
  csrfToken: "",
  dashboardData: null,
  categories: [],
  bookingNewCount: 0,
  refreshPortal: async () => {},
});

export function useAdminPortal() {
  return useContext(AdminPortalContext);
}

interface NavChild {
  id: string;
  label: string;
  to: string;
  matchPrefixes?: string[];
  exact?: boolean;
  queryMatch?: string;
  countBadge?: number;
  children?: NavChild[];
}

interface NavItem {
  id: string;
  label: string;
  to: string;
  icon: ComponentType<{ size?: number; strokeWidth?: number; className?: string }>;
  matchPrefixes: string[];
  exact?: boolean;
  queryMatch?: string;
  badgeCount?: number;
  children?: NavChild[];
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const ROUTE_TITLES: Array<{
  prefix: string;
  title: string;
  group: string;
  groupTo?: string;
  parentTitle?: string;
  parentTo?: string;
}> = [
  { prefix: "/admin/dashboard", title: "Dashboard", group: "Dashboard", groupTo: "/admin" },
  {
    prefix: "/admin/order-allocations/",
    title: "Order Allocation Detail",
    group: "Commerce",
    groupTo: "/admin/order-allocations",
    parentTitle: "Orders",
    parentTo: "/admin/order-allocations",
  },
  {
    prefix: "/admin/order-allocations",
    title: "Order Allocations",
    group: "Commerce",
    groupTo: "/admin/order-allocations",
  },
  {
    prefix: "/admin/general-orders",
    title: "RoverMart",
    group: "Commerce",
    groupTo: "/admin/order-allocations",
  },
  {
    prefix: "/admin/returns",
    title: "Returns & Cancellations",
    group: "Commerce",
    groupTo: "/admin/order-allocations",
  },
  {
    prefix: "/admin/catalog/categories/new",
    title: "Create Category",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Catalogue",
    parentTo: "/admin/catalog",
  },
  {
    prefix: "/admin/catalog/categories/",
    title: "Catalogue Editor",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Catalogue",
    parentTo: "/admin/catalog",
  },
  {
    prefix: "/admin/catalog",
    title: "Catalogue",
    group: "Commerce",
    groupTo: "/admin/catalog",
  },
  {
    prefix: "/admin/subscriptions/categories/new",
    title: "Create Subscription Category",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Subscriptions",
    parentTo: "/admin/subscriptions",
  },
  {
    prefix: "/admin/subscriptions/categories/",
    title: "Subscription Editor",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Subscriptions",
    parentTo: "/admin/subscriptions",
  },
  {
    prefix: "/admin/subscriptions",
    title: "Subscriptions",
    group: "Commerce",
    groupTo: "/admin/catalog",
  },
  {
    prefix: "/admin/seller-bookings/",
    title: "Seller Booking Detail",
    group: "Commerce",
    groupTo: "/admin/seller-bookings",
    parentTitle: "Seller Bookings",
    parentTo: "/admin/seller-bookings",
  },
  {
    prefix: "/admin/seller-bookings",
    title: "Seller Bookings",
    group: "Commerce",
    groupTo: "/admin/seller-bookings",
  },
  {
    prefix: "/admin/seller-catalog-approvals/sellers/",
    title: "Seller Catalogue",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Catalogue Approvals",
    parentTo: "/admin/seller-catalog-approvals",
  },
  {
    prefix: "/admin/seller-catalog-approvals/proposals/",
    title: "Proposal Review",
    group: "Commerce",
    groupTo: "/admin/catalog",
    parentTitle: "Catalogue Approvals",
    parentTo: "/admin/seller-catalog-approvals",
  },
  {
    prefix: "/admin/seller-catalog-approvals",
    title: "Catalogue Approvals",
    group: "Commerce",
    groupTo: "/admin/catalog",
  },
  { prefix: "/admin/offers", title: "Offers & Coupons", group: "Commerce", groupTo: "/admin/offers" },
  {
    prefix: "/admin/accounts/",
    title: "Account Detail",
    group: "Network",
    groupTo: "/admin/accounts",
    parentTitle: "All Accounts",
    parentTo: "/admin/accounts",
  },
  { prefix: "/admin/accounts", title: "All Accounts", group: "Network", groupTo: "/admin/accounts" },
  {
    prefix: "/admin/seller-verifications/",
    title: "Seller Verification Review",
    group: "Network",
    groupTo: "/admin/seller-verifications",
    parentTitle: "Seller Verification",
    parentTo: "/admin/seller-verifications",
  },
  {
    prefix: "/admin/seller-verifications",
    title: "Seller Verification",
    group: "Network",
    groupTo: "/admin/seller-verifications",
  },
  {
    prefix: "/admin/delivery-verifications/",
    title: "Delivery Verification Review",
    group: "Network",
    groupTo: "/admin/delivery-verifications",
    parentTitle: "Delivery Verification",
    parentTo: "/admin/delivery-verifications",
  },
  {
    prefix: "/admin/delivery-verifications",
    title: "Delivery Verification",
    group: "Network",
    groupTo: "/admin/delivery-verifications",
  },
  {
    prefix: "/admin/seller-delivery-managers",
    title: "Delivery Managers",
    group: "Network",
    groupTo: "/admin/seller-delivery-managers",
  },
  {
    prefix: "/admin/offline-shops",
    title: "Stores",
    group: "Network",
    groupTo: "/admin/offline-shops",
  },
  {
    prefix: "/admin/associates",
    title: "Associate Management",
    group: "Network",
    groupTo: "/admin/associates/overview",
  },
  {
    prefix: "/admin/delivery-dispatch/batches/",
    title: "Delivery Batch Detail",
    group: "Delivery",
    groupTo: "/admin/delivery-dispatch",
    parentTitle: "Delivery Assignment",
    parentTo: "/admin/delivery-dispatch",
  },
  {
    prefix: "/admin/delivery-dispatch",
    title: "Delivery Assignment",
    group: "Delivery",
    groupTo: "/admin/delivery-dispatch",
  },
  {
    prefix: "/admin/order-tracking",
    title: "Delivery Tracking",
    group: "Delivery",
    groupTo: "/admin/order-tracking",
  },
  {
    prefix: "/admin/nearby-sellers",
    title: "Nearby Diagnostics",
    group: "Delivery",
    groupTo: "/admin/nearby-sellers",
  },
  {
    prefix: "/admin/delivery-pricing",
    title: "Delivery Charges",
    group: "Delivery",
    groupTo: "/admin/delivery-pricing",
  },
  {
    prefix: "/admin/service-areas",
    title: "Service Areas",
    group: "Delivery",
    groupTo: "/admin/service-areas",
  },
  {
    prefix: "/admin/location-approvals",
    title: "Location Requests",
    group: "Delivery",
    groupTo: "/admin/location-approvals",
  },
  {
    prefix: "/admin/payment-transactions",
    title: "RoverPay Transactions",
    group: "Finance",
    groupTo: "/admin/payment-transactions",
  },
  {
    prefix: "/admin/earnings",
    title: "Earnings & Reports",
    group: "Finance",
    groupTo: "/admin/earnings",
  },
  {
    prefix: "/admin/platform-earnings",
    title: "Platform Earnings",
    group: "Finance",
    groupTo: "/admin/earnings",
  },
  {
    prefix: "/admin/payments/sellers",
    title: "RoverPay Seller Payouts",
    group: "Finance",
    groupTo: "/admin/payments/sellers",
  },
  {
    prefix: "/admin/payments/delivery",
    title: "RoverPay Delivery Payouts",
    group: "Finance",
    groupTo: "/admin/payments/delivery",
  },
  {
    prefix: "/admin/collection-transfers/",
    title: "Transfer Detail",
    group: "Finance",
    groupTo: "/admin/collection-transfers",
    parentTitle: "Seller Transfers",
    parentTo: "/admin/collection-transfers",
  },
  {
    prefix: "/admin/collection-transfers",
    title: "Seller Transfers",
    group: "Finance",
    groupTo: "/admin/collection-transfers",
  },
  {
    prefix: "/admin/settlements/sellers",
    title: "Seller Settlements",
    group: "Finance",
    groupTo: "/admin/settlements/sellers",
  },
  {
    prefix: "/admin/settlements/delivery",
    title: "Delivery Settlements",
    group: "Finance",
    groupTo: "/admin/settlements/delivery",
  },
  {
    prefix: "/admin/settlement-schedules",
    title: "Settlement Schedules",
    group: "Finance",
    groupTo: "/admin/settlement-schedules",
  },
  {
    prefix: "/admin/seller-commissions",
    title: "Seller Commissions",
    group: "Finance",
    groupTo: "/admin/seller-commissions",
  },
  {
    prefix: "/admin/wallet-requests",
    title: "RoverPay Requests",
    group: "Finance",
    groupTo: "/admin/wallet-requests",
  },
  {
    prefix: "/admin/recharges",
    title: "Recharge Management",
    group: "Finance",
    groupTo: "/admin/recharges",
  },
  {
    prefix: "/admin/seller-payment-gateways/",
    title: "Gateway Review",
    group: "Finance",
    groupTo: "/admin/seller-payment-gateways",
    parentTitle: "Payment Gateways",
    parentTo: "/admin/seller-payment-gateways",
  },
  {
    prefix: "/admin/seller-payment-gateways",
    title: "Payment Gateways",
    group: "Finance",
    groupTo: "/admin/seller-payment-gateways",
  },
  { prefix: "/admin/complaints", title: "Complaints", group: "Support", groupTo: "/admin/complaints" },
  { prefix: "/admin/enquiries", title: "Enquiries", group: "Support", groupTo: "/admin/enquiries" },
  { prefix: "/admin/profile", title: "My Profile", group: "Account", groupTo: "/admin/profile" },
  { prefix: "/admin", title: "Dashboard", group: "Dashboard", groupTo: "/admin" },
];

function userInitials(name: string | undefined, email: string | undefined): string {
  const clean = String(name || "").trim();
  if (clean) {
    return clean
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("");
  }
  const handle = String(email || "AD").trim();
  return handle.slice(0, 2).toUpperCase() || "AD";
}

function buildCatalogMenuChildren(): NavChild[] {
  return [
    {
      id: "cat-overview",
      label: "Categories & Products",
      to: "/admin/catalog",
      matchPrefixes: ["/admin/catalog"],
    },
    // Subscription navigation is intentionally hidden for now.
    // Keep the route and implementation available so it can be restored later.
    // {
    //   id: "cat-subscriptions",
    //   label: "Subscriptions",
    //   to: "/admin/subscriptions",
    //   matchPrefixes: ["/admin/subscriptions"],
    // },
    {
      id: "cat-approvals",
      label: "Seller Proposals",
      to: "/admin/seller-catalog-approvals",
      matchPrefixes: ["/admin/seller-catalog-approvals"],
    },
  ];
}

function isChildNodeMatch(
  pathname: string,
  search: string,
  child: NavChild,
): boolean {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  const currentParams = new URLSearchParams(search);
  const [targetPath, targetSearch = ""] = child.to.split("?");

  if (child.matchPrefixes?.length) {
    return child.matchPrefixes.some(
      (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`),
    );
  }

  if (child.exact) {
    return cleanPath === targetPath && !currentParams.get("category") && !currentParams.get("delivery");
  }

  if (targetSearch) {
    const targetParams = new URLSearchParams(targetSearch);
    const targetCat = targetParams.get("category");
    const targetDelivery = targetParams.get("delivery");
    const curCat = currentParams.get("category");
    const curDelivery = currentParams.get("delivery");

    if (cleanPath !== targetPath) return false;
    if (targetCat) return curCat === targetCat;
    if (targetDelivery && !curCat) return curDelivery === targetDelivery;
    return false;
  }

  return cleanPath === targetPath;
}

function hasActiveChildBranch(
  pathname: string,
  search: string,
  children?: NavChild[],
): boolean {
  if (!children?.length) return false;
  return children.some(
    (child) =>
      isChildNodeMatch(pathname, search, child) ||
      hasActiveChildBranch(pathname, search, child.children),
  );
}

function isPathMatch(
  pathname: string,
  search: string,
  item: {
    matchPrefixes?: string[];
    exact?: boolean;
    queryMatch?: string;
    to?: string;
    children?: NavChild[];
  },
): boolean {
  if (item.queryMatch) {
    return (
      pathname === (item.to?.split("?")[0] || "") &&
      search.includes(item.queryMatch)
    );
  }
  const cleanPath = pathname.replace(/\/+$/, "") || "/";
  if (item.exact) {
    return item.matchPrefixes?.some((p) => cleanPath === p) || false;
  }
  if (
    item.matchPrefixes?.some(
      (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`),
    )
  ) {
    return true;
  }
  return hasActiveChildBranch(pathname, search, item.children);
}

function AdminPortalShell() {
  const location = useLocation();
  const navigate = useNavigate();

  const [user, setUser] = useState<AuthSessionUser | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [dashboardData, setDashboardData] = useState<CoreApiResponse | null>(null);
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [bookingNewCount, setBookingNewCount] = useState(0);

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem("mr.admin.sidebar.collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    dashboard: true,
    commerce: true,
    network: true,
    delivery: true,
    finance: true,
    support: true,
  });
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});

  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const searchWrapRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const quickRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const refreshPortal = useCallback(async () => {
    try {
      const session = await getAuthSession();
      setUser(session.user || null);
      setCsrfToken(session.csrf_token || "");
    } catch {
      // Transient session check error shouldn't break shell.
    }

    const [dashRes, catRes, bookRes] = await Promise.allSettled([
      loadAdminDashboard(),
      loadAdminCatalog(),
      loadBookingNotificationsSession(),
    ]);

    if (dashRes.status === "fulfilled") {
      setDashboardData(dashRes.value);
      if (dashRes.value.csrf_token) setCsrfToken(dashRes.value.csrf_token);
    }
    if (catRes.status === "fulfilled") {
      setCategories(catRes.value.categories || []);
    }
    if (bookRes.status === "fulfilled") {
      setBookingNewCount(Number(bookRes.value.summary?.new_count || 0));
    }
  }, []);

  useEffect(() => {
    void refreshPortal();
    const onRefresh = () => void refreshPortal();
    window.addEventListener("admin-dashboard-updated", onRefresh);
    window.addEventListener("seller-booking-updated", onRefresh);
    window.addEventListener("location-change-updated", onRefresh);
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, onRefresh);
    return () => {
      window.removeEventListener("admin-dashboard-updated", onRefresh);
      window.removeEventListener("seller-booking-updated", onRefresh);
      window.removeEventListener("location-change-updated", onRefresh);
      window.removeEventListener(JWT_AUTH_CHANGED_EVENT, onRefresh);
    };
  }, [refreshPortal]);

  const pendingAccountsCount = Array.isArray(dashboardData?.pending_accounts)
    ? dashboardData.pending_accounts.length
    : 0;
  const sellerKycPending =
    Number(dashboardData?.seller_verification_summary?.kyc_pending_review || 0) +
    Number(dashboardData?.seller_verification_summary?.bank_pending_review || 0);
  const deliveryKycPending =
    Number(dashboardData?.delivery_verification_summary?.kyc_pending_review || 0) +
    Number(dashboardData?.delivery_verification_summary?.bank_pending_review || 0);
  const totalNotifCount =
    pendingAccountsCount + bookingNewCount + sellerKycPending + deliveryKycPending;

  const catalogChildren = useMemo(() => buildCatalogMenuChildren(), []);

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        id: "dashboard",
        label: "Dashboard",
        items: [
          {
            id: "dashboard",
            label: "Dashboard",
            to: "/admin",
            icon: LayoutDashboard,
            matchPrefixes: ["/admin", "/admin/dashboard"],
            exact: true,
          },
        ],
      },
      {
        id: "commerce",
        label: "Commerce",
        items: [
          {
            id: "orders",
            label: "Orders",
            to: "/admin/order-allocations",
            icon: ShoppingBag,
            matchPrefixes: [
              "/admin/order-allocations",
              "/admin/orders",
              "/admin/general-orders",
            ],
            children: [
              {
                id: "orders-allocations",
                label: "Order Allocations",
                to: "/admin/order-allocations",
                matchPrefixes: ["/admin/order-allocations"],
              },
              {
                id: "orders-general",
                label: "RoverMart",
                to: "/admin/general-orders",
                matchPrefixes: ["/admin/general-orders"],
              },
            ],
          },
          {
            id: "returns",
            label: "Returns & Cancellations",
            to: "/admin/returns",
            icon: RotateCcw,
            matchPrefixes: ["/admin/returns"],
          },
          {
            id: "catalogue",
            label: "Catalogue",
            to: "/admin/catalog",
            icon: Package,
            matchPrefixes: [
              "/admin/catalog",
              "/admin/subscriptions",
              "/admin/seller-catalog-approvals",
            ],
            children: catalogChildren,
          },
          {
            id: "seller-bookings",
            label: "Seller Bookings",
            to: "/admin/seller-bookings",
            icon: ClipboardList,
            matchPrefixes: ["/admin/seller-bookings"],
            badgeCount: bookingNewCount || undefined,
          },
          {
            id: "offers",
            label: "Offers & Coupons",
            to: "/admin/offers",
            icon: Tag,
            matchPrefixes: ["/admin/offers"],
          },
        ],
      },
      {
        id: "network",
        label: "Network",
        items: [
          {
            id: "accounts",
            label: "All Accounts",
            to: "/admin/accounts",
            icon: Users,
            matchPrefixes: ["/admin/accounts"],
            badgeCount: pendingAccountsCount || undefined,
          },
          {
            id: "customers",
            label: "Customers",
            to: "/admin/accounts?role=user",
            icon: UserCheck,
            matchPrefixes: ["/admin/accounts"],
            queryMatch: "role=user",
          },
          {
            id: "sellers-kyc",
            label: "Seller Verification",
            to: "/admin/seller-verifications",
            icon: ShieldCheck,
            matchPrefixes: ["/admin/seller-verifications"],
            badgeCount: sellerKycPending || undefined,
          },
          {
            id: "delivery-kyc",
            label: "Delivery Verification",
            to: "/admin/delivery-verifications",
            icon: BadgeCheck,
            matchPrefixes: ["/admin/delivery-verifications"],
            badgeCount: deliveryKycPending || undefined,
          },
          {
            id: "managers",
            label: "Delivery Managers",
            to: "/admin/seller-delivery-managers",
            icon: UserCog,
            matchPrefixes: ["/admin/seller-delivery-managers"],
          },
          {
            id: "offline-shops",
            label: "Stores",
            to: "/admin/offline-shops",
            icon: Store,
            matchPrefixes: ["/admin/offline-shops"],
          },
          {
            id: "associates",
            label: "Associate Management",
            to: "/admin/associates/overview",
            icon: Network,
            matchPrefixes: ["/admin/associates"],
            children: [
              { id: "assoc-ov", label: "Overview", to: "/admin/associates/overview" },
              { id: "assoc-mem", label: "Members", to: "/admin/associates/members" },
              { id: "assoc-net", label: "Referral Network", to: "/admin/associates/network" },
              { id: "assoc-tx", label: "Transactions", to: "/admin/associates/transactions" },
              { id: "assoc-set", label: "Settings", to: "/admin/associates/settings" },
              { id: "assoc-rep", label: "Reports", to: "/admin/associates/reports" },
            ],
          },
        ],
      },
      {
        id: "delivery",
        label: "Delivery",
        items: [
          {
            id: "dispatch",
            label: "Delivery Assignment",
            to: "/admin/delivery-dispatch",
            icon: RouteIcon,
            matchPrefixes: ["/admin/delivery-dispatch"],
          },
          {
            id: "tracking",
            label: "Delivery Tracking",
            to: "/admin/order-tracking",
            icon: MapPin,
            matchPrefixes: ["/admin/order-tracking"],
          },
          {
            id: "nearby",
            label: "Nearby Diagnostics",
            to: "/admin/nearby-sellers",
            icon: Radar,
            matchPrefixes: ["/admin/nearby-sellers"],
          },
          {
            id: "pricing",
            label: "Delivery Charges",
            to: "/admin/delivery-pricing",
            icon: IndianRupee,
            matchPrefixes: ["/admin/delivery-pricing"],
          },
          {
            id: "areas",
            label: "Service Areas",
            to: "/admin/service-areas",
            icon: MapIcon,
            matchPrefixes: ["/admin/service-areas"],
          },
          {
            id: "locations",
            label: "Location Requests",
            to: "/admin/location-approvals",
            icon: Navigation,
            matchPrefixes: ["/admin/location-approvals"],
          },
        ],
      },
      {
        id: "finance",
        label: "Finance",
        items: [
          {
            id: "transactions",
            label: "RoverPay Transactions",
            to: "/admin/payment-transactions",
            icon: CreditCard,
            matchPrefixes: ["/admin/payment-transactions"],
          },
          {
            id: "earnings-group",
            label: "Earnings & Reports",
            to: "/admin/earnings",
            icon: TrendingUp,
            matchPrefixes: ["/admin/earnings", "/admin/platform-earnings"],
            children: [
              { id: "earnings-summary", label: "Earnings Overview", to: "/admin/earnings" },
              {
                id: "platform-earnings",
                label: "Platform Earnings",
                to: "/admin/platform-earnings",
              },
            ],
          },
          {
            id: "settlements-group",
            label: "Payouts & Settlements",
            to: "/admin/settlements/sellers",
            icon: FolderTree,
            matchPrefixes: [
              "/admin/payments/sellers",
              "/admin/payments/delivery",
              "/admin/collection-transfers",
              "/admin/settlements/sellers",
              "/admin/settlements/delivery",
              "/admin/settlement-schedules",
              "/admin/seller-commissions",
            ],
            children: [
              { id: "seller-payments", label: "Seller Payouts", to: "/admin/payments/sellers" },
              {
                id: "delivery-payments",
                label: "Delivery Payouts",
                to: "/admin/payments/delivery",
              },
              {
                id: "transfers",
                label: "Seller Transfers",
                to: "/admin/collection-transfers",
                matchPrefixes: ["/admin/collection-transfers"],
              },
              {
                id: "seller-settlements",
                label: "Seller Settlements",
                to: "/admin/settlements/sellers",
              },
              {
                id: "delivery-settlements",
                label: "Delivery Settlements",
                to: "/admin/settlements/delivery",
              },
              {
                id: "schedules",
                label: "Settlement Schedules",
                to: "/admin/settlement-schedules",
              },
              {
                id: "commissions",
                label: "Seller Commissions",
                to: "/admin/seller-commissions",
              },
            ],
          },
          {
            id: "wallets-group",
            label: "RoverPay",
            to: "/admin/wallet-requests",
            icon: Wallet,
            matchPrefixes: ["/admin/wallet-requests", "/admin/recharges"],
            children: [
              { id: "wallet-requests", label: "RoverPay Requests", to: "/admin/wallet-requests" },
              { id: "recharges", label: "Recharge Management", to: "/admin/recharges" },
            ],
          },
          {
            id: "gateways",
            label: "Payment Gateways",
            to: "/admin/seller-payment-gateways",
            icon: KeyRound,
            matchPrefixes: ["/admin/seller-payment-gateways"],
          },
        ],
      },
      {
        id: "support",
        label: "Support",
        items: [
          {
            id: "complaints",
            label: "Complaints",
            to: "/admin/complaints",
            icon: MessageSquareWarning,
            matchPrefixes: ["/admin/complaints"],
          },
          {
            id: "enquiries",
            label: "Enquiries",
            to: "/admin/enquiries",
            icon: Inbox,
            matchPrefixes: ["/admin/enquiries"],
          },
        ],
      },
    ],
    [
      bookingNewCount,
      catalogChildren,
      deliveryKycPending,
      pendingAccountsCount,
      sellerKycPending,
    ],
  );

  // Automatically expand every active group and nested branch across arbitrary depth.
  useEffect(() => {
    setMobileOpen(false);
    setQuickMenuOpen(false);
    setNotifOpen(false);
    setProfileOpen(false);
    setSearchOpen(false);

    const nodesToExpand: string[] = [];
    const groupsToOpen: string[] = [];

    const walkChildren = (children: NavChild[] | undefined): boolean => {
      if (!children?.length) return false;
      let anyMatch = false;
      for (const child of children) {
        const selfMatch = isChildNodeMatch(location.pathname, location.search, child);
        const descMatch = walkChildren(child.children);
        if (selfMatch || descMatch) {
          anyMatch = true;
          if (child.children?.length) nodesToExpand.push(child.id);
        }
      }
      return anyMatch;
    };

    for (const group of navGroups) {
      for (const item of group.items) {
        const selfMatch = isPathMatch(location.pathname, location.search, item);
        const branchMatch = walkChildren(item.children);
        if (selfMatch || branchMatch) {
          groupsToOpen.push(group.id);
          if (item.children?.length) nodesToExpand.push(item.id);
        }
      }
    }

    if (groupsToOpen.length) {
      setOpenGroups((prev) => {
        const next = { ...prev };
        let changed = false;
        groupsToOpen.forEach((id) => {
          if (!next[id]) {
            next[id] = true;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }

    if (nodesToExpand.length) {
      setExpandedNodes((prev) => {
        const next = { ...prev };
        let changed = false;
        nodesToExpand.forEach((id) => {
          if (!next[id]) {
            next[id] = true;
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }
  }, [location.pathname, location.search, navGroups]);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (quickRef.current && !quickRef.current.contains(target)) {
        setQuickMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        setSearchOpen(false);
        setQuickMenuOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
      } else if (
        (event.key === "k" && (event.ctrlKey || event.metaKey)) ||
        (event.key === "/" &&
          !["INPUT", "TEXTAREA", "SELECT"].includes(
            (event.target as HTMLElement)?.tagName || "",
          ))
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const searchHits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const hits: Array<{ id: string; label: string; meta: string; to: string }> = [];

    const collectChildren = (children: NavChild[] | undefined, parentLabel: string) => {
      if (!children) return;
      for (const child of children) {
        if (!q || `${child.label} ${parentLabel} ${child.to}`.toLowerCase().includes(q)) {
          hits.push({
            id: child.id,
            label: child.label,
            meta: parentLabel,
            to: child.to,
          });
        }
        collectChildren(child.children, child.label);
      }
    };

    for (const group of navGroups) {
      for (const item of group.items) {
        if (!q || `${item.label} ${group.label} ${item.to}`.toLowerCase().includes(q)) {
          hits.push({
            id: item.id,
            label: item.label,
            meta: group.label,
            to: item.to,
          });
        }
        collectChildren(item.children, item.label);
      }
    }

    hits.push(
      ...(!q || "my profile account".includes(q)
        ? [{ id: "account-profile", label: "My Profile", meta: "Account", to: "/admin/profile" }]
        : []),
    );

    const unique = new Map<string, { id: string; label: string; meta: string; to: string }>();
    for (const hit of hits) {
      if (!unique.has(hit.to + hit.id)) unique.set(hit.to + hit.id, hit);
    }
    return Array.from(unique.values()).slice(0, 14);
  }, [navGroups, searchQuery]);

  const breadcrumbTrail = useMemo(() => {
    const clean = location.pathname.replace(/\/+$/, "") || "/admin";
    const matched = ROUTE_TITLES.find((row) =>
      row.prefix.endsWith("/") ? clean.startsWith(row.prefix) : clean === row.prefix,
    );
    const items: Array<{ label: string; to?: string }> = [
      { label: "Mana Rover Admin", to: "/admin" },
    ];

    if (!matched || matched.prefix === "/admin" || matched.prefix === "/admin/dashboard") {
      items.push({ label: "Dashboard" });
      return items;
    }

    items.push({ label: matched.group, to: matched.groupTo });
    if (matched.parentTitle && matched.parentTo && matched.parentTitle !== matched.title) {
      items.push({ label: matched.parentTitle, to: matched.parentTo });
    }
    items.push({ label: matched.title });

    if (clean === "/admin/catalog") {
      const params = new URLSearchParams(location.search);
      const selectedCatId = params.get("category");
      const mode = params.get("delivery");
      if (mode) {
        const modeLabel =
          mode === "quick"
            ? "Quick Commerce"
            : mode === "farmer"
              ? "Farm Direct"
              : "RoverMart";
        items.push({ label: modeLabel, to: `/admin/catalog?delivery=${mode}` });
      }
      if (selectedCatId && categories.length) {
        const tree = buildCategoryTree(categories, "all", categories);
        const chain = tree.ancestorsOf(selectedCatId);
        chain.forEach((cat) => {
          items.push({
            label: cat.name,
            to: `/admin/catalog?delivery=${mode || "general"}&category=${encodeURIComponent(cat.id)}`,
          });
        });
      }
    }

    return items;
  }, [categories, location.pathname, location.search]);

  function toggleCollapse() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("mr.admin.sidebar.collapsed", next ? "1" : "0");
      } catch {
        // Ignore storage restriction.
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

  function renderNavBranch(nodes: NavChild[], level = 1) {
    return (
      <div className={level === 1 ? "mr-nav-sublist" : "mr-nav-tree-nested"}>
        {nodes.map((node) => {
          const isActive = isChildNodeMatch(location.pathname, location.search, node);
          const hasBranch = Boolean(node.children?.length);
          const isOpen = Boolean(expandedNodes[node.id]);
          const branchActive =
            !isActive && hasActiveChildBranch(location.pathname, location.search, node.children);

          return (
            <div key={node.id}>
              <div className="mr-nav-row">
                <Link
                  to={node.to}
                  className={`mr-nav-sublink ${isActive ? "is-active" : ""} ${
                    branchActive ? "has-active-branch" : ""
                  }`}
                  aria-current={isActive ? "page" : undefined}
                  style={{ flex: 1 }}
                >
                  <span className="mr-nav-label">{node.label}</span>
                  {typeof node.countBadge === "number" ? (
                    <span className="mr-nav-sublink-count">{node.countBadge}</span>
                  ) : null}
                </Link>

                {hasBranch && (
                  <button
                    type="button"
                    className="mr-nav-expand-btn"
                    aria-label={`Toggle ${node.label} subcategories`}
                    aria-expanded={isOpen}
                    onClick={() =>
                      setExpandedNodes((prev) => ({
                        ...prev,
                        [node.id]: !isOpen,
                      }))
                    }
                  >
                    {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                )}
              </div>

              {hasBranch && isOpen && (
                <div className="mr-nav-accordion-children">
                  {renderNavBranch(node.children!, level + 1)}
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  const contextValue = useMemo<AdminPortalContextValue>(
    () => ({
      user,
      csrfToken,
      dashboardData,
      categories,
      bookingNewCount,
      refreshPortal,
    }),
    [bookingNewCount, categories, csrfToken, dashboardData, refreshPortal, user],
  );

  const profileActive = location.pathname.startsWith("/admin/profile");

  return (
    <RoleRouteGuard>
      <AdminPortalContext.Provider value={contextValue}>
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
            onClick={() => setMobileOpen(false)}
          />

          <aside className="mr-admin-sidebar" aria-label="Admin navigation sidebar">
            <div className="mr-admin-brand-row">
              <Link to="/admin" className="mr-admin-brand">
                <span className="mr-admin-brand-mark" aria-hidden="true">
                  MR
                </span>
                <span className="mr-admin-brand-copy">
                  <strong>MANA ROVER</strong>
                  <span>Admin Portal</span>
                </span>
              </Link>
              <button
                type="button"
                className="mr-icon-btn mr-mobile-close"
                aria-label="Close navigation drawer"
                onClick={() => setMobileOpen(false)}
              >
                <X size={17} />
              </button>
            </div>

            <nav className="mr-admin-sidebar-scroll" aria-label="Primary admin sections">
              {navGroups.map((group) => {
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
                          const active =
                            isPathMatch(location.pathname, location.search, item) &&
                            !(
                              item.id === "accounts" &&
                              location.search.includes("role=user")
                            );
                          const hasChildren = Boolean(item.children?.length);
                          const nodeExpanded = Boolean(expandedNodes[item.id]);

                          return (
                            <div className="mr-nav-item-wrap" key={item.id}>
                              <div className="mr-nav-row">
                                <Link
                                  to={item.to}
                                  title={collapsed ? item.label : undefined}
                                  className={`mr-nav-link ${active ? "is-active" : ""}`}
                                  aria-current={active && !hasChildren ? "page" : undefined}
                                >
                                  <Icon size={17} strokeWidth={1.9} />
                                  <span className="mr-nav-label">{item.label}</span>
                                  {item.badgeCount ? (
                                    <span className="mr-nav-badge">{item.badgeCount}</span>
                                  ) : null}
                                </Link>

                                {hasChildren && !collapsed && (
                                  <button
                                    type="button"
                                    className="mr-nav-expand-btn"
                                    aria-label={`Toggle ${item.label} submenu`}
                                    aria-expanded={nodeExpanded}
                                    onClick={() =>
                                      setExpandedNodes((prev) => ({
                                        ...prev,
                                        [item.id]: !nodeExpanded,
                                      }))
                                    }
                                  >
                                    {nodeExpanded ? (
                                      <ChevronDown size={14} />
                                    ) : (
                                      <ChevronRight size={14} />
                                    )}
                                  </button>
                                )}
                              </div>

                              {hasChildren && nodeExpanded && !collapsed && (
                                <div className="mr-nav-accordion-children">
                                  {renderNavBranch(item.children!, 1)}
                                </div>
                              )}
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
                to="/admin/profile"
                title={collapsed ? "My Profile" : undefined}
                className={`mr-nav-link ${profileActive ? "is-active" : ""}`}
                aria-current={profileActive ? "page" : undefined}
              >
                <User size={17} strokeWidth={1.9} />
                <span className="mr-nav-label">
                  {user?.full_name || "My Profile"}
                </span>
              </Link>
              <button
                type="button"
                className="mr-nav-link"
                title={collapsed ? "Logout" : undefined}
                disabled={loggingOut}
                onClick={() => void handleLogout()}
              >
                <LogOut size={17} strokeWidth={1.9} />
                <span className="mr-nav-label">
                  {loggingOut ? "Signing out…" : "Logout"}
                </span>
              </button>
            </div>
          </aside>

          <div className="mr-admin-body">
            <header className="mr-admin-topbar">
              <div className="mr-admin-topbar-left">
                <button
                  type="button"
                  className="mr-icon-btn mr-mobile-menu-btn"
                  aria-label="Open admin menu"
                  aria-expanded={mobileOpen}
                  onClick={() => setMobileOpen((prev) => !prev)}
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

                <div className="mr-topbar-search" ref={searchWrapRef}>
                  <div className="mr-topbar-search-field">
                    <Search size={15} />
                    <input
                      ref={searchInputRef}
                      type="search"
                      aria-label="Search admin modules and categories"
                      placeholder="Search modules, pages, or categories…"
                      value={searchQuery}
                      onFocus={() => setSearchOpen(true)}
                      onChange={(event) => {
                        setSearchQuery(event.target.value);
                        setSearchOpen(true);
                      }}
                    />
                    <span className="mr-topbar-search-kbd">/</span>
                  </div>

                  {searchOpen && (
                    <div
                      className="mr-topbar-search-dropdown"
                      role="listbox"
                      aria-label="Admin quick jump results"
                    >
                      {searchHits.length ? (
                        searchHits.map((hit) => (
                          <button
                            key={`${hit.id}-${hit.to}`}
                            type="button"
                            className="mr-topbar-search-hit"
                            onClick={() => {
                              setSearchOpen(false);
                              setSearchQuery("");
                              navigate(hit.to);
                            }}
                          >
                            <span>{hit.label}</span>
                            <small>{hit.meta}</small>
                          </button>
                        ))
                      ) : (
                        <div style={{ padding: "8px 10px", color: "var(--mr-muted)", fontSize: 12.5 }}>
                          No matching admin module or category.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="mr-admin-topbar-right">
                <div className="mr-topbar-menu" ref={quickRef}>
                  <button
                    type="button"
                    className="mr-topbar-action-btn is-red"
                    aria-expanded={quickMenuOpen}
                    onClick={() => {
                      setQuickMenuOpen((prev) => !prev);
                      setNotifOpen(false);
                      setProfileOpen(false);
                    }}
                  >
                    <Plus size={15} />
                    <span className="mr-topbar-action-text">Quick Action</span>
                  </button>

                  {quickMenuOpen && (
                    <div className="mr-topbar-popover" role="menu" aria-label="Quick admin actions">
                      <div className="mr-topbar-popover-head">
                        <strong>Quick Actions</strong>
                        <small>Jump directly to admin workflows</small>
                      </div>
                      <Link className="mr-topbar-popover-item" to="/admin/catalog/categories/new">
                        <span>Create Catalogue Category</span>
                      </Link>
                      {/* Subscription quick action intentionally hidden for now.
                      <Link className="mr-topbar-popover-item" to="/admin/subscriptions/categories/new">
                        <span>Create Subscription Plan</span>
                      </Link>
                      */}
                      <Link className="mr-topbar-popover-item" to="/admin/delivery-dispatch">
                        <span>Delivery Assignment</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/seller-delivery-managers/create">
                        <span>Create Delivery Manager</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/offers">
                        <span>Manage Offers &amp; Coupons</span>
                      </Link>
                    </div>
                  )}
                </div>

                <div className="mr-topbar-menu" ref={notifRef}>
                  <button
                    type="button"
                    className="mr-icon-btn"
                    aria-label="Admin pending queues and alerts"
                    aria-expanded={notifOpen}
                    onClick={() => {
                      setNotifOpen((prev) => !prev);
                      setQuickMenuOpen(false);
                      setProfileOpen(false);
                    }}
                  >
                    <Bell size={17} />
                    {totalNotifCount > 0 && (
                      <span className="mr-notif-dot">
                        {totalNotifCount > 99 ? "99+" : totalNotifCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="mr-topbar-popover" role="menu" aria-label="Pending review queues">
                      <div className="mr-topbar-popover-head">
                        <strong>Pending Review Queues</strong>
                        <small>Live counts across admin modules</small>
                      </div>
                      <Link className="mr-topbar-popover-item" to="/admin/accounts?status=pending">
                        <span>Account Approvals</span>
                        <span className="mr-admin-pill neutral">{pendingAccountsCount}</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/seller-bookings?status=new">
                        <span>New Seller Bookings</span>
                        <span className="mr-admin-pill neutral">{bookingNewCount}</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/seller-verifications">
                        <span>Seller KYC &amp; Bank</span>
                        <span className="mr-admin-pill neutral">{sellerKycPending}</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/delivery-verifications">
                        <span>Delivery KYC &amp; Bank</span>
                        <span className="mr-admin-pill neutral">{deliveryKycPending}</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/location-approvals">
                        <span>Location Change Requests</span>
                      </Link>
                    </div>
                  )}
                </div>

                <div className="mr-topbar-menu" ref={profileRef}>
                  <button
                    type="button"
                    className="mr-profile-trigger"
                    aria-expanded={profileOpen}
                    onClick={() => {
                      setProfileOpen((prev) => !prev);
                      setQuickMenuOpen(false);
                      setNotifOpen(false);
                    }}
                  >
                    <span className="mr-profile-avatar" aria-hidden="true">
                      {userInitials(user?.full_name, user?.email)}
                    </span>
                    <span className="mr-profile-meta">
                      <strong>{user?.full_name || user?.email || "Administrator"}</strong>
                      <span>Administrator</span>
                    </span>
                    <ChevronDown size={14} style={{ color: "var(--mr-muted)" }} />
                  </button>

                  {profileOpen && (
                    <div className="mr-topbar-popover" role="menu" aria-label="Administrator account">
                      <div className="mr-topbar-popover-head">
                        <strong>{user?.full_name || "Administrator"}</strong>
                        <small>{user?.email || "Signed in"}</small>
                      </div>
                      <Link className="mr-topbar-popover-item" to="/admin/profile">
                        <span>My Profile</span>
                      </Link>
                      <Link className="mr-topbar-popover-item" to="/admin/earnings">
                        <span>Earnings &amp; Settlements</span>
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
                  {breadcrumbTrail.map((crumb, idx) => {
                    const isLast = idx === breadcrumbTrail.length - 1;
                    return (
                      <Fragment key={`${crumb.label}-${idx}`}>
                        {idx > 0 && <span aria-hidden="true">/</span>}
                        {isLast || !crumb.to ? (
                          <strong>{crumb.label}</strong>
                        ) : (
                          <Link to={crumb.to}>{crumb.label}</Link>
                        )}
                      </Fragment>
                    );
                  })}
                </nav>

                <div className="mr-admin-route-content">
                  <Outlet />
                </div>
              </div>
            </main>
          </div>
        </div>
      </AdminPortalContext.Provider>
    </RoleRouteGuard>
  );
}

export function AdminLayout() {
  return <AdminPortalShell />;
}

export default AdminLayout;
