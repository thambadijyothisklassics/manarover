import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Package,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from "lucide-react";

import {
  FulfilmentDonutChart,
  GmvMiniBarChart,
  RevenuePulseChart,
  SettlementBarChart,
  type DailySeriesPoint,
  type DonutSlice,
  type SettlementBarPoint,
} from "../components/AdminCharts";
import { useAdminPortal } from "../components/AdminLayout";
import { BookingNotificationsDashboardCard } from "../components/BookingNotificationsDashboardCard";
import {
  isCoreAuthenticationError,
  loadAdminCatalog,
  loadAdminDashboard,
  type CatalogCategory,
  type CoreAccount,
  type CoreApiResponse,
} from "../services/coreCommerceApi";
import {
  loadDispatchSession,
  type DispatchPageResponse,
} from "../services/deliveryDispatchApi";
import {
  loadAdminAllocations,
  type AllocationResponse,
} from "../services/nearbyFulfillmentApi";
import {
  loadAdminPaymentTransactions,
  type PaymentTransaction,
  type PaymentTransactionsResponse,
} from "../services/paymentTransactionsApi";
import {
  loadAdminEarnings,
  loadAdminSettlements,
  type AdminEarningsSummary,
  type SettlementRecord,
} from "../services/settlementEarningsApi";

type DashboardTab = "overview" | "commerce" | "network" | "finance" | "support";
type DateRangeKey = "7d" | "30d" | "90d";

const RANGE_DAYS: Record<DateRangeKey, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function label(value: unknown): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function numberValue(source: Record<string, any> | undefined, key: string): number {
  return Number(source?.[key] || 0);
}

function money(value: unknown, currency = "₹"): string {
  return `${currency}${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function statusPillTone(value: unknown): string {
  const normalized = String(value || "").trim().toLowerCase();
  if (
    ["approved", "completed", "active", "verified", "paid", "delivered", "successful", "settled"].some(
      (item) => normalized.includes(item),
    )
  ) {
    return "success";
  }
  if (
    ["pending", "submitted", "processing", "placed", "accepted", "assigned", "out_for_delivery", "transit", "not_started", "not configured"].some(
      (item) => normalized.includes(item),
    )
  ) {
    return "warning";
  }
  if (
    ["rejected", "disabled", "blocked", "failed", "deleted", "cancel", "refund"].some(
      (item) => normalized.includes(item),
    )
  ) {
    return "danger";
  }
  return "neutral";
}

function istDateKey(input: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(input);
}

function parseTimestamp(value: unknown): Date | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function shortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

function formatDateTime(value: unknown): string {
  const parsed = parseTimestamp(value);
  if (!parsed) return "—";
  return parsed.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

function orderAmount(order: Record<string, any>): number {
  const raw =
    order.total_amount ??
    order.grand_total ??
    order.payable_amount ??
    order.final_amount ??
    order.amount ??
    order.seller_payable_amount ??
    0;
  return Number(raw) || 0;
}

function channelLabel(order: Record<string, any>): string {
  if (order.catalogue_channel === "farmer") return "Farm Direct";
  if (order.delivery_type === "instant_delivery") return "Quick Commerce";
  if (order.delivery_type === "one_day_delivery") return "RoverMart";
  return order.delivery_mode ? label(order.delivery_mode) : "Order";
}

function orderFulfilmentBucket(
  order: Record<string, any>,
): "delivered" | "transit" | "pending" | "exception" {
  const st = String(order.status || "").toLowerCase();
  const ful = String(order.fulfillment_status || order.delivery_status || "").toLowerCase();
  if (st.includes("cancel") || st.includes("refund") || ful.includes("cancel") || ful.includes("fail")) {
    return "exception";
  }
  if (ful === "delivered" || st === "delivered" || st === "completed") {
    return "delivered";
  }
  if (
    ful.includes("transit") ||
    ful.includes("out_for_delivery") ||
    ful.includes("picked") ||
    ful.includes("dispatched") ||
    st === "dispatched"
  ) {
    return "transit";
  }
  return "pending";
}

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, refreshPortal, dashboardData } = useAdminPortal();

  const [tab, setTab] = useState<DashboardTab>("overview");
  const [range, setRange] = useState<DateRangeKey>("30d");
  const [liveStatusFilter, setLiveStatusFilter] = useState<string>("all");

  const [data, setData] = useState<CoreApiResponse | null>(dashboardData);
  const [dispatch, setDispatch] = useState<DispatchPageResponse | null>(null);
  const [dispatchAvailable, setDispatchAvailable] = useState(false);
  const [allocations, setAllocations] = useState<AllocationResponse | null>(null);
  const [allocationsAvailable, setAllocationsAvailable] = useState(true);

  const [transactionsResp, setTransactionsResp] =
    useState<PaymentTransactionsResponse | null>(null);
  const [transactionsAvailable, setTransactionsAvailable] = useState(true);

  const [earningsSummary, setEarningsSummary] =
    useState<AdminEarningsSummary | null>(null);
  const [sellerSettlements, setSellerSettlements] = useState<SettlementRecord[]>([]);
  const [deliverySettlements, setDeliverySettlements] = useState<SettlementRecord[]>([]);
  const [financeAvailable, setFinanceAvailable] = useState(true);

  const [supportSummary, setSupportSummary] = useState<Record<string, any> | null>(null);
  const [supportAvailable, setSupportAvailable] = useState<boolean | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const currentMonth = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }, []);

  const loadAll = useCallback(
    async (quiet = false) => {
      if (quiet) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const secondaryRequests = Promise.allSettled([
          loadDispatchSession(),
          loadAdminCatalog(),
          loadAdminAllocations(),
          loadAdminPaymentTransactions({ limit: 500 }),
          loadAdminEarnings(currentMonth),
          loadAdminSettlements("seller", currentMonth),
          loadAdminSettlements("delivery", currentMonth),
        ]);

        const dashboardPayload: CoreApiResponse = {
          ...(await loadAdminDashboard()),
        };
        setData(dashboardPayload);
        if (!quiet) setLoading(false);

        const [
          dispatchRes,
          catalogRes,
          allocationsRes,
          txRes,
          earningsRes,
          sellerSettRes,
          deliverySettRes,
        ] = await secondaryRequests;

        if (catalogRes.status === "fulfilled") {
          dashboardPayload.categories = catalogRes.value.categories || [];
          dashboardPayload.catalog_summary =
            catalogRes.value.summary || dashboardPayload.catalog_summary;
          setData({ ...dashboardPayload });
        }

        if (dispatchRes.status === "fulfilled") {
          setDispatch(dispatchRes.value);
          setDispatchAvailable(true);
        } else {
          setDispatch(null);
          setDispatchAvailable(false);
        }

        if (allocationsRes.status === "fulfilled") {
          setAllocations(allocationsRes.value);
          setAllocationsAvailable(true);
        } else {
          setAllocations(null);
          setAllocationsAvailable(false);
        }

        if (txRes.status === "fulfilled") {
          setTransactionsResp(txRes.value);
          setTransactionsAvailable(true);
        } else {
          setTransactionsResp(null);
          setTransactionsAvailable(false);
        }

        if (earningsRes.status === "fulfilled") {
          setEarningsSummary(earningsRes.value.summary || null);
          setFinanceAvailable(true);
        } else {
          setEarningsSummary(null);
          setFinanceAvailable(false);
        }

        setSellerSettlements(
          sellerSettRes.status === "fulfilled"
            ? sellerSettRes.value.rows.flatMap((row) =>
                row.settlement_history?.length
                  ? row.settlement_history
                  : row.settlement
                    ? [row.settlement]
                    : [],
              )
            : [],
        );
        setDeliverySettlements(
          deliverySettRes.status === "fulfilled"
            ? deliverySettRes.value.rows.flatMap((row) =>
                row.settlement_history?.length
                  ? row.settlement_history
                  : row.settlement
                    ? [row.settlement]
                    : [],
              )
            : [],
        );
      } catch (requestError) {
        if (isCoreAuthenticationError(requestError)) {
          navigate(`/react/login?next=${encodeURIComponent(location.pathname)}`, {
            replace: true,
          });
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load the administrator dashboard.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [currentMonth, location.pathname, navigate],
  );

  useEffect(() => {
    if (dashboardData) {
      setData((current) => current || dashboardData);
      setLoading(false);
    }
  }, [dashboardData]);

  useEffect(() => {
    void loadAll(false);
    const refresh = () => void loadAll(true);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("admin-dashboard-updated", refresh);
    window.addEventListener("seller-booking-updated", refresh);
    window.addEventListener("delivery-batch-updated", refresh);
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("admin-dashboard-updated", refresh);
      window.removeEventListener("seller-booking-updated", refresh);
      window.removeEventListener("delivery-batch-updated", refresh);
    };
  }, [loadAll]);

  // Lazy-fetch Support overview only when Support tab is selected.
  useEffect(() => {
    if (tab !== "support" || supportAvailable !== null) return;
    let cancelled = false;
    fetch("/react/api/complaint-management/dashboard", {
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then(async (r) => {
        const body = await r.json().catch(() => ({}));
        if (!r.ok || body.success === false) throw new Error(body.message || "Unavailable");
        if (!cancelled) {
          setSupportSummary(body);
          setSupportAvailable(true);
        }
      })
      .catch(() => {
        if (!cancelled) setSupportAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, [supportAvailable, tab]);

  const pendingAccounts = (data?.pending_accounts || []) as CoreAccount[];
  const approvedSellers = (data?.approved_sellers || []) as CoreAccount[];
  const approvedDeliveryPeople = (data?.approved_delivery_people || []) as CoreAccount[];
  const managers = (data?.seller_delivery_managers || []) as CoreAccount[];
  const categories = (data?.categories || []) as CatalogCategory[];

  const accountSummary = (data?.account_summary || {}) as Record<string, any>;
  const catalogSummary = (data?.catalog_summary || {}) as Record<string, any>;
  const sellerVerification = (data?.seller_verification_summary || {}) as Record<string, any>;
  const deliveryVerification = (data?.delivery_verification_summary || {}) as Record<string, any>;
  const sellerRazorpay = (data?.seller_razorpay_summary || {}) as Record<string, any>;
  const fulfillment = (data?.nearby_fulfillment_summary || {}) as Record<string, any>;
  const features = (data?.features || {}) as Record<string, boolean>;
  const currency = String(data?.currency_symbol || "₹");
  const dispatchSummary = dispatch?.summary || {};

  // Build ordered date buckets for GMV & Revenue charts in Asia/Kolkata.
  const rangeDays = RANGE_DAYS[range];
  const dateBuckets = useMemo(() => {
    const today = new Date();
    const keys: string[] = [];
    const prevKeys: string[] = [];
    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      keys.push(istDateKey(d));
    }
    for (let i = rangeDays * 2 - 1; i >= rangeDays; i--) {
      const d = new Date(today.getTime() - i * 86400000);
      prevKeys.push(istDateKey(d));
    }
    return { keys, prevKeys, keySet: new Set(keys), prevSet: new Set(prevKeys) };
  }, [rangeDays]);

  const orders = useMemo(() => allocations?.orders || [], [allocations?.orders]);
  const transactions = useMemo(
    () => (transactionsResp?.transactions || []) as PaymentTransaction[],
    [transactionsResp?.transactions],
  );

  // 1. GMV calculations strictly from non-cancelled order records (if loaded).
  const gmvMetrics = useMemo(() => {
    const byDate = new Map<string, number>();
    let currentGmv = 0;
    let previousGmv = 0;
    let hasCurrentOrders = false;
    let hasPrevOrders = false;

    orders.forEach((order) => {
      if (orderFulfilmentBucket(order) === "exception") return;
      const dt = parseTimestamp(order.created_at || order.placed_at || order.updated_at);
      const amt = orderAmount(order);
      if (!dt) return;
      const key = istDateKey(dt);
      if (dateBuckets.keySet.has(key)) {
        hasCurrentOrders = true;
        currentGmv += amt;
        byDate.set(key, (byDate.get(key) || 0) + amt);
      } else if (dateBuckets.prevSet.has(key)) {
        hasPrevOrders = true;
        previousGmv += amt;
      }
    });

    const points: DailySeriesPoint[] = dateBuckets.keys.map((key) => ({
      dateKey: key,
      label: shortDateLabel(key),
      value: byDate.get(key) || 0,
    }));

    const deltaPct =
      hasPrevOrders && previousGmv > 0
        ? ((currentGmv - previousGmv) / previousGmv) * 100
        : null;

    return {
      currentGmv,
      previousGmv,
      deltaPct,
      hasCurrentOrders,
      points,
    };
  }, [dateBuckets, orders]);

  // 2. Revenue pulse strictly from captured/successful transactions.
  const revenuePulse = useMemo(() => {
    const curMap = new Map<string, number>();
    const prevMap = new Map<string, number>();
    let curTotal = 0;
    let prevTotal = 0;
    let prevHasData = false;

    transactions.forEach((tx) => {
      const statusGrp = String(tx.status_group || tx.status || "").toLowerCase();
      if (!["success", "successful", "captured", "paid"].some((s) => statusGrp.includes(s))) {
        return;
      }
      const dt = parseTimestamp(tx.paid_at || tx.event_at || tx.created_at || tx.order_created_at);
      if (!dt) return;
      const key = istDateKey(dt);
      const amt = Number(tx.amount || 0);
      if (dateBuckets.keySet.has(key)) {
        curTotal += amt;
        curMap.set(key, (curMap.get(key) || 0) + amt);
      } else if (dateBuckets.prevSet.has(key)) {
        prevHasData = true;
        prevTotal += amt;
        prevMap.set(key, (prevMap.get(key) || 0) + amt);
      }
    });

    const points: DailySeriesPoint[] = dateBuckets.keys.map((key, idx) => {
      const prevKey = dateBuckets.prevKeys[idx];
      return {
        dateKey: key,
        label: shortDateLabel(key),
        value: curMap.get(key) || 0,
        previousValue: prevKey ? prevMap.get(prevKey) || 0 : 0,
      };
    });

    const truncated =
      Number(transactionsResp?.count || 0) > transactions.length && transactions.length > 0;

    return {
      points,
      curTotal,
      prevTotal,
      prevHasData,
      truncated,
      totalRecords: Number(transactionsResp?.count || transactions.length),
    };
  }, [dateBuckets, transactions, transactionsResp?.count]);

  // 3. Orders Today & Fulfilment Rate + Donut slices (filtered by selected range).
  const fulfilmentStats = useMemo(() => {
    const todayKey = istDateKey(new Date());
    let todayCount = 0;
    let delivered = 0;
    let transit = 0;
    let pending = 0;
    let exception = 0;

    orders.forEach((order) => {
      const dt = parseTimestamp(order.created_at || order.placed_at || order.updated_at);
      const key = dt ? istDateKey(dt) : "";
      if (key === todayKey) todayCount += 1;
      if (key && !dateBuckets.keySet.has(key)) return;

      const bucket = orderFulfilmentBucket(order);
      if (bucket === "delivered") delivered += 1;
      else if (bucket === "transit") transit += 1;
      else if (bucket === "exception") exception += 1;
      else pending += 1;
    });

    const totalInRange = delivered + transit + pending + exception;
    const eligible = delivered + transit + pending;
    const rate = eligible > 0 ? Math.round((delivered / eligible) * 100) : null;

    const slices: DonutSlice[] = [
      { key: "delivered", label: "Delivered", value: delivered, color: "#16A34A" },
      { key: "transit", label: "In Transit", value: transit, color: "#CF293D" },
      { key: "pending", label: "Pending", value: pending, color: "#D97706" },
      { key: "exception", label: "Cancelled", value: exception, color: "#60616A" },
    ];

    return {
      todayCount,
      delivered,
      transit,
      pending,
      exception,
      totalInRange,
      eligible,
      rate,
      slices,
    };
  }, [dateBuckets, orders]);

  // Low-stock actual item names for dashboard quick view.
  const lowStockPreview = useMemo(() => {
    const rows: Array<{ id: string; name: string; stock: number; categoryName: string }> = [];
    categories.forEach((cat) => {
      (cat.items || []).forEach((item) => {
        if (item.is_active !== false && Number(item.stock_quantity || 0) <= 5) {
          rows.push({
            id: item.id,
            name: item.name,
            stock: Number(item.stock_quantity || 0),
            categoryName: cat.name,
          });
        }
      });
    });
    return rows.sort((a, b) => a.stock - b.stock).slice(0, 4);
  }, [categories]);

  // Filtered Live Orders table.
  const filteredLiveOrders = useMemo(() => {
    const sorted = [...orders].sort((a, b) => {
      const ta = parseTimestamp(a.created_at || a.placed_at)?.getTime() || 0;
      const tb = parseTimestamp(b.created_at || b.placed_at)?.getTime() || 0;
      return tb - ta;
    });
    if (liveStatusFilter === "all") return sorted.slice(0, 7);
    return sorted
      .filter((o) => orderFulfilmentBucket(o) === liveStatusFilter)
      .slice(0, 7);
  }, [liveStatusFilter, orders]);

  // Settlement snapshot bars built cleanly from real settlement records + current month summary.
  const settlementSnapshot = useMemo(() => {
    const allSettlements = [...sellerSettlements, ...deliverySettlements];
    const completedAmount = allSettlements
      .filter((s) => String(s.status || "").toLowerCase() === "paid")
      .reduce((sum, s) => sum + Number(s.net_amount || 0), 0);

    const byDay = new Map<string, { seller: number; delivery: number }>();
    allSettlements.forEach((s) => {
      const dt = parseTimestamp(s.paid_at || s.created_at);
      if (!dt) return;
      const key = istDateKey(dt);
      const cur = byDay.get(key) || { seller: 0, delivery: 0 };
      if (s.role === "seller") cur.seller += Number(s.net_amount || 0);
      else cur.delivery += Number(s.net_amount || 0);
      byDay.set(key, cur);
    });

    const sortedDays = [...byDay.keys()].sort().slice(-6);
    let bars: SettlementBarPoint[] = sortedDays.map((key, idx) => {
      const entry = byDay.get(key)!;
      return {
        key,
        label: shortDateLabel(key),
        sellerAmount: entry.seller,
        deliveryAmount: entry.delivery,
        totalAmount: entry.seller + entry.delivery,
        isCurrent: idx === sortedDays.length - 1,
      };
    });

    if (!bars.length && earningsSummary) {
      const sNet = Number(earningsSummary.seller_net_payable || 0);
      const dNet = Number(earningsSummary.delivery_net_payable || 0);
      const comm = Number(earningsSummary.platform_commission_total || 0);
      if (sNet > 0 || dNet > 0 || comm > 0) {
        bars = [
          {
            key: "seller-payable",
            label: "Sellers",
            sellerAmount: sNet,
            deliveryAmount: 0,
            totalAmount: sNet,
            isCurrent: true,
          },
          {
            key: "delivery-payable",
            label: "Delivery",
            sellerAmount: 0,
            deliveryAmount: dNet,
            totalAmount: dNet,
          },
          {
            key: "platform-comm",
            label: "Commission",
            sellerAmount: comm,
            deliveryAmount: 0,
            totalAmount: comm,
          },
        ];
      }
    }

    return {
      completedAmount,
      completedCount: allSettlements.filter(
        (s) => String(s.status || "").toLowerCase() === "paid",
      ).length,
      pendingAmount: Number(
        fulfillment.pending_settlement_amount ??
          Number(earningsSummary?.seller_net_payable || 0) +
            Number(earningsSummary?.delivery_net_payable || 0),
      ),
      sellerEarnings: Number(earningsSummary?.seller_net_payable || 0),
      deliveryEarnings: Number(earningsSummary?.delivery_net_payable || 0),
      bars,
    };
  }, [
    deliverySettlements,
    earningsSummary,
    fulfillment.pending_settlement_amount,
    sellerSettlements,
  ]);

  // Preserve ALL 13 existing dashboard metrics cleanly grouped in Approvals & Checks.
  const thirteenMetrics = useMemo(
    () => ({
      network: [
        {
          label: "Total accounts",
          value: numberValue(accountSummary, "total"),
          to: "/admin/accounts",
        },
        {
          label: "Pending approvals",
          value: pendingAccounts.length,
          to: "/admin/accounts?status=pending",
        },
        {
          label: "Approved sellers",
          value: approvedSellers.length,
          to: "/admin/accounts?role=seller&status=approved",
        },
        {
          label: "Approved delivery accounts",
          value: approvedDeliveryPeople.length,
          to: "/admin/accounts?role=delivery&status=approved",
        },
      ],
      verification: [
        {
          label: "Seller KYC reviews",
          value: numberValue(sellerVerification, "kyc_pending_review"),
          to: "/admin/seller-verifications",
        },
        {
          label: "Seller bank reviews",
          value: numberValue(sellerVerification, "bank_pending_review"),
          to: "/admin/seller-verifications",
        },
        {
          label: "Verified sellers",
          value: numberValue(sellerVerification, "completed"),
          to: "/admin/seller-verifications",
        },
        {
          label: "Delivery KYC reviews",
          value: numberValue(deliveryVerification, "kyc_pending_review"),
          to: "/admin/delivery-verifications",
        },
        {
          label: "Delivery bank reviews",
          value: numberValue(deliveryVerification, "bank_pending_review"),
          to: "/admin/delivery-verifications",
        },
        {
          label: "Verified delivery people",
          value: numberValue(deliveryVerification, "completed"),
          to: "/admin/delivery-verifications",
        },
      ],
      catalogue: [
        {
          label: "Juice categories",
          value: numberValue(catalogSummary, "category_count"),
          to: "/admin/catalog",
        },
        {
          label: "Catalogue items",
          value: numberValue(catalogSummary, "item_count"),
          to: "/admin/catalog",
        },
        {
          label: "Low-stock items",
          value: numberValue(catalogSummary, "low_stock_count"),
          to: "/admin/catalog",
        },
      ],
    }),
    [
      accountSummary,
      approvedDeliveryPeople.length,
      approvedSellers.length,
      catalogSummary,
      deliveryVerification,
      pendingAccounts.length,
      sellerVerification,
    ],
  );

  // Nested category hierarchy helper when backend sets parent_id.
  const nestedCatalogTree = useMemo(() => {
    const byId = new Map(categories.map((c) => [c.id, c]));
    const roots = categories.filter((c) => !c.parent_id || !byId.has(c.parent_id));
    const childMap = new Map<string, CatalogCategory[]>();
    categories.forEach((c) => {
      if (c.parent_id && byId.has(c.parent_id)) {
        const list = childMap.get(c.parent_id) || [];
        list.push(c);
        childMap.set(c.parent_id, list);
      }
    });
    return { roots, childMap };
  }, [categories]);

  if (loading && !data) {
    return (
      <section className="mr-admin-initial" aria-busy="true" aria-label="Preparing dashboard">
        <header className="mr-admin-page-head">
          <div>
            <span className="mr-admin-eyebrow">Platform Administration</span>
            <h1>Admin Dashboard</h1>
            <p>Preparing your live commerce overview.</p>
          </div>
        </header>
        <div className="mr-admin-initial-grid" aria-hidden="true">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="mr-admin-initial-card" key={index} />
          ))}
        </div>
      </section>
    );
  }

  if (error || !data) {
    return (
      <section className="mr-admin-empty" role="alert">
        <h2>Administrator dashboard unavailable</h2>
        <p>{error || "Unable to load administrator data."}</p>
        <button
          className="mr-admin-btn primary"
          type="button"
          onClick={() => void loadAll(false)}
        >
          Try Again
        </button>
      </section>
    );
  }

  return (
    <>
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Platform Administration</span>
          <h1>
            {user?.full_name ? `Welcome back, ${user.full_name}` : "Admin Dashboard"}
          </h1>
          <p>
            Monitor live orders, captured payments, seller &amp; rider verifications,
            dispatch batches, and settlements from one workspace.
          </p>
        </div>

        <div className="mr-admin-actions">
          <div className="mr-dash-range" role="group" aria-label="Analytics date range">
            {(["7d", "30d", "90d"] as const).map((r) => (
              <button
                key={r}
                type="button"
                className={`mr-admin-btn sm ${range === r ? "primary" : "secondary"}`}
                aria-pressed={range === r}
                onClick={() => setRange(r)}
              >
                {r === "7d" ? "7 Days" : r === "30d" ? "30 Days" : "90 Days"}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="mr-admin-btn secondary sm"
            disabled={refreshing}
            onClick={() => {
              void loadAll(true);
              void refreshPortal();
            }}
          >
            <RefreshCw size={14} />
            <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
          </button>
        </div>
      </section>

      <div className="mr-dash-controls">
        <div className="mr-admin-tabs" role="tablist" aria-label="Dashboard sections">
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "commerce", label: "Commerce" },
              { id: "network", label: "Network" },
              { id: "finance", label: "Finance" },
              { id: "support", label: "Support" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={`mr-admin-tab ${tab === item.id ? "is-active" : ""}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary sm" to="/admin/seller-verifications">
            Seller KYC
          </Link>
          <Link className="mr-admin-btn secondary sm" to="/admin/catalog">
            Catalogue
          </Link>
          <Link className="mr-admin-btn primary sm" to="/admin/delivery-dispatch">
            Delivery Assignment
          </Link>
        </div>
      </div>

      {tab === "overview" && (
        <>
          {/* ROW 1: RED GMV CARD + WIDE REVENUE PULSE CHART */}
          <section className="mr-dash-row-1" aria-label="Gross Merchandise Value and Revenue Pulse">
            <article className="mr-dash-gmv-card">
              <div className="mr-dash-gmv-top">
                <div>
                  <div className="mr-dash-gmv-label">Gross Merchandise Value</div>
                  <div className="mr-dash-gmv-value">
                    {allocationsAvailable
                      ? money(gmvMetrics.currentGmv, currency)
                      : "Unavailable"}
                  </div>
                  <div className="mr-dash-gmv-meta">
                    <span>
                      Last {rangeDays} days · Non-cancelled orders
                    </span>
                    {gmvMetrics.deltaPct !== null && (
                      <span className="mr-dash-gmv-pill">
                        {gmvMetrics.deltaPct >= 0 ? "+" : ""}
                        {gmvMetrics.deltaPct.toFixed(1)}% vs prior {rangeDays}d
                      </span>
                    )}
                  </div>
                </div>
                <TrendingUp size={20} style={{ opacity: 0.9, flexShrink: 0 }} aria-hidden="true" />
              </div>

              <GmvMiniBarChart
                points={gmvMetrics.points}
                currency={currency}
                unavailable={!allocationsAvailable}
              />
            </article>

            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Revenue Pulse</h2>
                  <p>
                    Captured payments over the last {rangeDays} days{" "}
                    {transactionsAvailable ? (
                      <>
                        · <strong>{money(revenuePulse.curTotal, currency)}</strong> captured
                        {revenuePulse.prevHasData
                          ? ` vs ${money(revenuePulse.prevTotal, currency)} prior`
                          : ""}
                      </>
                    ) : null}
                  </p>
                </div>
                <Link className="mr-admin-btn secondary sm" to="/admin/payment-transactions">
                  <span>All Payments</span>
                  <ArrowUpRight size={14} />
                </Link>
              </div>

              <RevenuePulseChart
                points={revenuePulse.points}
                currency={currency}
                unavailableMessage={
                  transactionsAvailable
                    ? undefined
                    : "Unable to load payment transactions right now."
                }
              />

              {revenuePulse.truncated && (
                <div className="mr-admin-hint" style={{ marginTop: 8 }}>
                  Showing latest {transactions.length} of {revenuePulse.totalRecords} records;
                  totals reflect loaded transactions.
                </div>
              )}
            </article>
          </section>

          {/* ROW 2: ORDERS TODAY, FULFILMENT RATE, LOW-STOCK ITEMS, FULFILMENT DONUT */}
          <section className="mr-dash-row-2" aria-label="Operational health indicators">
            <article className="mr-dash-kpi-card">
              <div className="mr-dash-kpi-top">
                <span style={{ fontSize: 13, fontWeight: 500, color: "var(--mr-muted)" }}>
                  Orders Today
                </span>
                <span className="mr-dash-kpi-icon" aria-hidden="true">
                  <ShoppingBag size={17} />
                </span>
              </div>
              <div>
                <div className="mr-dash-kpi-val">
                  {allocationsAvailable ? fulfilmentStats.todayCount : "—"}
                </div>
                <div className="mr-dash-kpi-sub">
                  {allocationsAvailable
                    ? `${fulfilmentStats.pending} awaiting · ${fulfilmentStats.transit} in transit`
                    : "Order feed unavailable"}
                </div>
              </div>
              <Link to="/admin/order-allocations" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--mr-red)" }}>
                View order allocations →
              </Link>
            </article>

            <article className="mr-dash-kpi-card">
              <div className="mr-dash-kpi-top">
                <span style={{ fontSize: 13, fontWeight: 500, color: "var(--mr-muted)" }}>
                  Fulfilment Rate
                </span>
                <span className="mr-dash-kpi-icon" aria-hidden="true">
                  <CheckCircle2 size={17} />
                </span>
              </div>
              <div>
                <div className="mr-dash-kpi-val">
                  {allocationsAvailable && fulfilmentStats.rate !== null
                    ? `${fulfilmentStats.rate}%`
                    : "—"}
                </div>
                <div className="mr-dash-kpi-sub">
                  {allocationsAvailable
                    ? fulfilmentStats.eligible > 0
                      ? `${fulfilmentStats.delivered} delivered / ${fulfilmentStats.eligible} eligible (${rangeDays}d)`
                      : `No eligible orders in ${rangeDays}d`
                    : "Fulfilment data unavailable"}
                </div>
              </div>
              <Link to="/admin/order-tracking" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--mr-red)" }}>
                Open delivery tracking →
              </Link>
            </article>

            <article className="mr-dash-kpi-card">
              <div className="mr-dash-kpi-top">
                <span style={{ fontSize: 13, fontWeight: 500, color: "var(--mr-muted)" }}>
                  Low-Stock Items
                </span>
                <span className="mr-dash-kpi-icon" aria-hidden="true">
                  <AlertTriangle size={17} />
                </span>
              </div>
              <div>
                <div className="mr-dash-kpi-val">
                  {numberValue(catalogSummary, "low_stock_count")}
                </div>
                <div className="mr-dash-kpi-sub">
                  {lowStockPreview.length
                    ? lowStockPreview
                        .slice(0, 2)
                        .map((i) => `${i.name} (${i.stock})`)
                        .join(", ")
                    : `${numberValue(catalogSummary, "item_count")} total items active`}
                </div>
              </div>
              <Link to="/admin/catalog" style={{ fontSize: 12.5, fontWeight: 600, color: "var(--mr-red)" }}>
                Review inventory →
              </Link>
            </article>

            <article className="mr-dash-kpi-card">
              <div className="mr-dash-kpi-top" style={{ marginBottom: 4 }}>
                <span style={{ fontSize: 14, fontWeight: 600, color: "var(--mr-ink)" }}>
                  Fulfilment Health
                </span>
                <span className="mr-admin-pill neutral">{rangeDays}d</span>
              </div>

              <FulfilmentDonutChart
                slices={fulfilmentStats.slices}
                centerValue={
                  fulfilmentStats.rate !== null ? `${fulfilmentStats.rate}%` : "0"
                }
                centerCaption={
                  fulfilmentStats.rate !== null ? "Delivered" : "No orders"
                }
                unavailable={!allocationsAvailable}
              />
            </article>
          </section>

          {/* ROW 3: LIVE ORDERS TABLE, APPROVALS & CHECKS (ALL 13 METRICS), SETTLEMENT SNAPSHOT */}
          <section className="mr-dash-row-3" aria-label="Live operations and checks">
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Live Orders</h2>
                  <p>Recent master orders and seller allocation status</p>
                </div>
                <div className="mr-admin-actions">
                  <select
                    aria-label="Filter live orders by status"
                    className="mr-admin-select"
                    style={{ width: "auto", minHeight: 32, padding: "4px 10px", fontSize: 12.5 }}
                    value={liveStatusFilter}
                    onChange={(event) => setLiveStatusFilter(event.target.value)}
                  >
                    <option value="all">All statuses</option>
                    <option value="pending">Pending</option>
                    <option value="transit">In Transit</option>
                    <option value="delivered">Delivered</option>
                    <option value="exception">Cancelled</option>
                  </select>
                  <Link className="mr-admin-btn secondary sm" to="/admin/order-allocations">
                    View All
                  </Link>
                </div>
              </div>

              {!allocationsAvailable ? (
                <div className="mr-admin-empty">
                  <h3>Live orders unavailable</h3>
                  <p>Unable to load order allocation records from the backend.</p>
                </div>
              ) : filteredLiveOrders.length ? (
                <div className="mr-admin-table-wrap">
                  <table className="mr-admin-table">
                    <thead>
                      <tr>
                        <th>Order</th>
                        <th>Customer</th>
                        <th>Channel</th>
                        <th>Value</th>
                        <th>Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLiveOrders.map((order) => {
                        const displayStatus =
                          String(order.status || "").toLowerCase() === "cancelled"
                            ? "cancelled"
                            : order.fulfillment_status || order.status || "pending";
                        return (
                          <tr key={order.id}>
                            <td>
                              <strong>{order.order_number || order.id}</strong>
                              <small>{formatDateTime(order.created_at || order.placed_at)}</small>
                            </td>
                            <td>
                              {order.customer_name || order.user_email || "Customer"}
                              <small>
                                {order.seller_booking_count || 0} booking(s)
                              </small>
                            </td>
                            <td>
                              <span className="mr-admin-pill neutral">
                                {channelLabel(order)}
                              </span>
                            </td>
                            <td style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                              {orderAmount(order) > 0
                                ? money(orderAmount(order), currency)
                                : "—"}
                            </td>
                            <td>
                              <span className={`mr-admin-pill ${statusPillTone(displayStatus)}`}>
                                {label(displayStatus)}
                              </span>
                            </td>
                            <td>
                              <Link
                                className="mr-admin-btn secondary sm"
                                to={`/admin/order-allocations/${order.id}`}
                              >
                                Review
                              </Link>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mr-admin-empty">
                  <h3>No matching orders</h3>
                  <p>No orders match the current filter.</p>
                </div>
              )}
            </article>

            {/* ALL 13 EXISTING METRICS */}
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Approvals &amp; Checks</h2>
                  <p>All 13 live account, KYC, bank &amp; catalogue indicators</p>
                </div>
              </div>

              <div className="mr-dash-checks-group">
                <div className="mr-dash-checks-block">
                  <div className="mr-dash-checks-block-title">Account Network</div>
                  <div className="mr-dash-checks-list">
                    {thirteenMetrics.network.map((m) => (
                      <div className="mr-dash-check-row" key={m.label}>
                        <Link to={m.to}>{m.label}</Link>
                        <strong>{m.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mr-dash-checks-block">
                  <div className="mr-dash-checks-block-title">Verification &amp; Approvals</div>
                  <div className="mr-dash-checks-list">
                    {thirteenMetrics.verification.map((m) => (
                      <div className="mr-dash-check-row" key={m.label}>
                        <Link to={m.to}>{m.label}</Link>
                        <strong>{m.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mr-dash-checks-block">
                  <div className="mr-dash-checks-block-title">Catalogue &amp; Inventory</div>
                  <div className="mr-dash-checks-list">
                    {thirteenMetrics.catalogue.map((m) => (
                      <div className="mr-dash-check-row" key={m.label}>
                        <Link to={m.to}>{m.label}</Link>
                        <strong>{m.value}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </article>

            {/* SETTLEMENT SNAPSHOT */}
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Settlement Snapshot</h2>
                  <p>Month-to-date seller &amp; delivery payouts</p>
                </div>
                <Link className="mr-admin-btn secondary sm" to="/admin/earnings">
                  Open Centre
                </Link>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div
                  style={{
                    background: "var(--mr-red-soft)",
                    border: "1px solid #f8cfd3",
                    borderRadius: 10,
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "var(--mr-muted)" }}>Pending Settlement</div>
                  <strong style={{ fontSize: 17, color: "var(--mr-red)", fontVariantNumeric: "tabular-nums" }}>
                    {money(settlementSnapshot.pendingAmount, currency)}
                  </strong>
                </div>
                <div
                  style={{
                    background: "var(--mr-grey)",
                    border: "1px solid var(--mr-border)",
                    borderRadius: 10,
                    padding: "10px 12px",
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "var(--mr-muted)" }}>
                    Completed ({settlementSnapshot.completedCount})
                  </div>
                  <strong style={{ fontSize: 17, color: "var(--mr-ink)", fontVariantNumeric: "tabular-nums" }}>
                    {money(settlementSnapshot.completedAmount, currency)}
                  </strong>
                </div>
              </div>

              <SettlementBarChart
                bars={settlementSnapshot.bars}
                currency={currency}
                unavailable={!financeAvailable}
              />

              <div
                style={{
                  display: "grid",
                  gap: 6,
                  marginTop: 12,
                  paddingTop: 12,
                  borderTop: "1px solid var(--mr-border)",
                  fontSize: 12.5,
                }}
              >
                <div className="mr-dash-check-row">
                  <Link to="/admin/settlements/sellers">Seller Net Payable</Link>
                  <strong>{money(settlementSnapshot.sellerEarnings, currency)}</strong>
                </div>
                <div className="mr-dash-check-row">
                  <Link to="/admin/settlements/delivery">Delivery Net Payable</Link>
                  <strong>{money(settlementSnapshot.deliveryEarnings, currency)}</strong>
                </div>
              </div>
            </article>
          </section>

          {/* MANUAL DELIVERY DISPATCH SUMMARY */}
          <article className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Manual Order Delivery Assignment</h2>
                <p>
                  Compare nearby delivery people, manage route drafts, create combined
                  batches, and track payout completion.
                </p>
              </div>
              <div className="mr-admin-actions">
                {Number(dispatchSummary.new_batch_count || 0) > 0 && (
                  <span className="mr-admin-pill red">
                    {Number(dispatchSummary.new_batch_count || 0)} new batch
                    {Number(dispatchSummary.new_batch_count || 0) === 1 ? "" : "es"}
                  </span>
                )}
                <Link className="mr-admin-btn primary sm" to="/admin/delivery-dispatch">
                  Open Delivery Assignment
                </Link>
              </div>
            </div>

            {dispatchAvailable ? (
              <>
                <div className="mr-admin-stat-strip">
                  <div className="mr-admin-stat-tile">
                    <span>Ready Customer Orders</span>
                    <strong>{Number(dispatchSummary.ready_order_count || 0)}</strong>
                  </div>
                  <div className="mr-admin-stat-tile">
                    <span>Open Route Drafts</span>
                    <strong>{Number(dispatchSummary.open_draft_count || 0)}</strong>
                  </div>
                  <div className="mr-admin-stat-tile">
                    <span>Eligible Delivery People</span>
                    <strong>{Number(dispatchSummary.eligible_delivery_people || 0)}</strong>
                  </div>
                  <div className="mr-admin-stat-tile">
                    <span>Active Batches</span>
                    <strong>{Number(dispatchSummary.active_batches || 0)}</strong>
                  </div>
                  <div className="mr-admin-stat-tile is-red">
                    <span>Pending Payout</span>
                    <strong>{money(dispatchSummary.pending_payout_amount, currency)}</strong>
                  </div>
                </div>

                {(dispatchSummary.recent_batches || []).length > 0 && (
                  <div className="mr-admin-table-wrap" style={{ marginTop: 14 }}>
                    <table className="mr-admin-table">
                      <thead>
                        <tr>
                          <th>Batch</th>
                          <th>Delivery Partner</th>
                          <th>Workload</th>
                          <th>Status</th>
                          <th>Payout</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(dispatchSummary.recent_batches || []).slice(0, 5).map((batch) => (
                          <tr key={batch.id}>
                            <td>
                              <strong>{batch.batch_number}</strong>
                            </td>
                            <td>{batch.delivery_person_name || "Delivery partner"}</td>
                            <td>
                              {Number(batch.order_count || 0)} order(s) ·{" "}
                              {Number(batch.pickup_count || 0)} pickup(s)
                            </td>
                            <td>
                              <span className={`mr-admin-pill ${statusPillTone(batch.status)}`}>
                                {label(batch.status)}
                              </span>
                            </td>
                            <td style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
                              {money(batch.payout_amount, currency)}
                            </td>
                            <td>
                              <Link
                                className="mr-admin-btn secondary sm"
                                to={`/admin/delivery-dispatch/batches/${batch.id}`}
                              >
                                Open
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <div className="mr-admin-empty">
                <p>Delivery-dispatch summary is currently unavailable.</p>
              </div>
            )}
          </article>
        </>
      )}

      {tab === "commerce" && (
        <>
          <BookingNotificationsDashboardCard role="admin" />

          <article className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Storefront Catalogue</h2>
                <p>
                  Parent categories and nested subcategories supported by backend IDs,
                  stock levels, and quick/general/farm delivery modes.
                </p>
              </div>
              <div className="mr-admin-actions">
                <Link className="mr-admin-btn secondary sm" to="/admin/catalog/categories/new">
                  Add Category
                </Link>
                <Link className="mr-admin-btn secondary sm" to="/admin/seller-catalog-approvals">
                  Catalogue Approvals
                </Link>
                <Link className="mr-admin-btn primary sm" to="/admin/catalog">
                  Open Catalogue Manager
                </Link>
              </div>
            </div>

            <div className="mr-admin-stat-strip" style={{ marginBottom: 16 }}>
              <div className="mr-admin-stat-tile">
                <span>Total Categories</span>
                <strong>{numberValue(catalogSummary, "category_count")}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Active Categories</span>
                <strong>{numberValue(catalogSummary, "active_category_count")}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Total Items</span>
                <strong>{numberValue(catalogSummary, "item_count")}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Active Items</span>
                <strong>{numberValue(catalogSummary, "active_item_count")}</strong>
              </div>
              <div className="mr-admin-stat-tile is-red">
                <span>Low Stock</span>
                <strong>{numberValue(catalogSummary, "low_stock_count")}</strong>
              </div>
            </div>

            {nestedCatalogTree.roots.length ? (
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>Category / Subcategories</th>
                      <th>Channel</th>
                      <th>Items</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {nestedCatalogTree.roots.slice(0, 8).map((cat) => {
                      const children = nestedCatalogTree.childMap.get(cat.id) || [];
                      return (
                        <tr key={cat.id}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                              <Package size={15} style={{ color: "var(--mr-red)" }} />
                              <strong>{cat.name}</strong>
                            </div>
                            <small>/{cat.slug}</small>
                            {children.length > 0 && (
                              <div style={{ marginTop: 6, paddingLeft: 16, display: "grid", gap: 3 }}>
                                {children.map((sub) => (
                                  <small key={sub.id} style={{ color: "var(--mr-charcoal)" }}>
                                    ↳ {sub.name} ({sub.items?.length || 0} items)
                                  </small>
                                ))}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className="mr-admin-pill neutral">
                              {cat.catalogue_channel === "farmer"
                                ? "Farm Direct"
                                : cat.delivery_type === "instant_delivery"
                                  ? "Quick Commerce"
                                  : "RoverMart"}
                            </span>
                          </td>
                          <td>{cat.items?.length || 0}</td>
                          <td>
                            <span className={`mr-admin-pill ${cat.is_active ? "success" : "danger"}`}>
                              {cat.is_active ? "Active" : "Inactive"}
                            </span>
                          </td>
                          <td>
                            <Link
                              className="mr-admin-btn secondary sm"
                              to={`/admin/catalog/categories/${cat.id}/edit`}
                            >
                              Edit
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mr-admin-empty">
                <p>No categories found yet.</p>
              </div>
            )}
          </article>

        </>
      )}

      {tab === "network" && (
        <>
          <article className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Account Operations &amp; Pending Approvals</h2>
                <p>Approve, disable, or inspect customer, seller, and rider accounts.</p>
              </div>
              <Link className="mr-admin-btn primary sm" to="/admin/accounts">
                Open All Accounts
              </Link>
            </div>

            <div className="mr-admin-stat-strip" style={{ marginBottom: 16 }}>
              <div className="mr-admin-stat-tile">
                <span>Approved</span>
                <strong>{numberValue(accountSummary, "approved")}</strong>
              </div>
              <div className="mr-admin-stat-tile is-red">
                <span>Pending Approval</span>
                <strong>{numberValue(accountSummary, "pending")}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Disabled</span>
                <strong>{numberValue(accountSummary, "disabled")}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Blocked</span>
                <strong>{numberValue(accountSummary, "blocked")}</strong>
              </div>
            </div>

            {pendingAccounts.length ? (
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Role</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pendingAccounts.slice(0, 8).map((acc) => (
                      <tr key={acc.id}>
                        <td>
                          <strong>{acc.full_name}</strong>
                          <small>{acc.email}</small>
                        </td>
                        <td>{label(acc.role)}</td>
                        <td>
                          <span className="mr-admin-pill warning">Pending</span>
                        </td>
                        <td>
                          <Link
                            className="mr-admin-btn secondary sm"
                            to={`/admin/accounts/${acc.id}`}
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mr-admin-empty">
                <p>No accounts are currently waiting for approval.</p>
              </div>
            )}
          </article>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: 16,
            }}
          >
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Seller KYC &amp; Bank Verification</h2>
                  <p>Review Aadhaar DigiLocker and payout bank accounts.</p>
                </div>
                <Link className="mr-admin-btn primary sm" to="/admin/seller-verifications">
                  Open Reviews
                </Link>
              </div>
              <div className="mr-admin-stat-strip" style={{ marginBottom: 14 }}>
                <div className="mr-admin-stat-tile">
                  <span>Approved</span>
                  <strong>{numberValue(sellerVerification, "total")}</strong>
                </div>
                <div className="mr-admin-stat-tile is-red">
                  <span>KYC Pending</span>
                  <strong>{numberValue(sellerVerification, "kyc_pending_review")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Bank Pending</span>
                  <strong>{numberValue(sellerVerification, "bank_pending_review")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Completed</span>
                  <strong>{numberValue(sellerVerification, "completed")}</strong>
                </div>
              </div>
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <tbody>
                    {approvedSellers.slice(0, 5).map((seller) => (
                      <tr key={seller.id}>
                        <td>
                          <strong>{seller.full_name}</strong>
                          <small>{seller.business_name || seller.email}</small>
                        </td>
                        <td>
                          <span
                            className={`mr-admin-pill ${statusPillTone(
                              seller.seller_verification_status,
                            )}`}
                          >
                            {label(seller.seller_verification_status)}
                          </span>
                        </td>
                        <td>
                          <Link
                            className="mr-admin-btn secondary sm"
                            to={`/admin/seller-verifications/${seller.id}`}
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>

            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Delivery KYC &amp; Bank Verification</h2>
                  <p>Review identity, vehicle &amp; payout details.</p>
                </div>
                <Link className="mr-admin-btn primary sm" to="/admin/delivery-verifications">
                  Open Reviews
                </Link>
              </div>
              <div className="mr-admin-stat-strip" style={{ marginBottom: 14 }}>
                <div className="mr-admin-stat-tile">
                  <span>Approved</span>
                  <strong>{numberValue(deliveryVerification, "total")}</strong>
                </div>
                <div className="mr-admin-stat-tile is-red">
                  <span>KYC Pending</span>
                  <strong>{numberValue(deliveryVerification, "kyc_pending_review")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Bank Pending</span>
                  <strong>{numberValue(deliveryVerification, "bank_pending_review")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Completed</span>
                  <strong>{numberValue(deliveryVerification, "completed")}</strong>
                </div>
              </div>
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <tbody>
                    {approvedDeliveryPeople.slice(0, 5).map((dp) => (
                      <tr key={dp.id}>
                        <td>
                          <strong>{dp.full_name}</strong>
                          <small>
                            {dp.vehicle_type || dp.email}
                            {dp.vehicle_number ? ` · ${dp.vehicle_number}` : ""}
                          </small>
                        </td>
                        <td>
                          <span
                            className={`mr-admin-pill ${statusPillTone(
                              dp.delivery_verification_status,
                            )}`}
                          >
                            {label(dp.delivery_verification_status)}
                          </span>
                        </td>
                        <td>
                          <Link
                            className="mr-admin-btn secondary sm"
                            to={`/admin/delivery-verifications/${dp.id}`}
                          >
                            Review
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          </div>

          <article className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Seller Delivery Managers ({managers.length})</h2>
                <p>
                  {Number(data.manager_new_booking_count || 0)} active manager booking
                  notification(s).
                </p>
              </div>
              <Link
                className="mr-admin-btn primary sm"
                to="/admin/seller-delivery-managers/create"
              >
                Create Delivery Manager
              </Link>
            </div>
            {managers.length ? (
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>Manager</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {managers.slice(0, 6).map((m) => (
                      <tr key={m.id}>
                        <td>
                          <strong>{m.full_name}</strong>
                          <small>{m.email}</small>
                        </td>
                        <td>
                          <span className="mr-admin-pill success">Approved</span>
                        </td>
                        <td>
                          <Link className="mr-admin-btn secondary sm" to={`/admin/accounts/${m.id}`}>
                            Open
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mr-admin-empty">
                <p>No Seller Delivery Managers created yet.</p>
              </div>
            )}
          </article>
        </>
      )}

      {tab === "finance" && (
        <>
          <article className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Earnings &amp; Settlement Centre ({currentMonth})</h2>
                <p>
                  Manage seller commissions, read-only earnings, COD reconciliation,
                  and scheduled settlements.
                </p>
              </div>
              <div className="mr-admin-actions">
                <Link className="mr-admin-btn secondary sm" to="/admin/seller-commissions">
                  Commission Settings
                </Link>
                <Link className="mr-admin-btn secondary sm" to="/admin/payments/sellers">
                  Seller Payouts
                </Link>
                <Link className="mr-admin-btn secondary sm" to="/admin/payments/delivery">
                  Delivery Payouts
                </Link>
                <Link className="mr-admin-btn primary sm" to="/admin/earnings">
                  Open Earnings
                </Link>
              </div>
            </div>

            {earningsSummary ? (
              <div className="mr-admin-stat-strip">
                <div className="mr-admin-stat-tile">
                  <span>Seller Gross</span>
                  <strong>{money(earningsSummary.seller_gross, currency)}</strong>
                </div>
                <div className="mr-admin-stat-tile is-red">
                  <span>Platform Commission</span>
                  <strong>{money(earningsSummary.platform_commission_total, currency)}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Seller Net Payable</span>
                  <strong>{money(earningsSummary.seller_net_payable, currency)}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Delivery Net Payable</span>
                  <strong>{money(earningsSummary.delivery_net_payable, currency)}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>COD Cash Due</span>
                  <strong>{money(earningsSummary.delivery_due_to_platform, currency)}</strong>
                </div>
              </div>
            ) : (
              <div className="mr-admin-empty">
                <p>Earnings summary unavailable for {currentMonth}.</p>
              </div>
            )}
          </article>

          {features.seller_razorpay_enabled && (
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Razorpay Gateway Configuration Review</h2>
                  <p>Monitor seller payment gateway credentials, test mode, and live status.</p>
                </div>
                <Link className="mr-admin-btn primary sm" to="/admin/seller-payment-gateways">
                  Open Gateway Reviews
                </Link>
              </div>
              <div className="mr-admin-stat-strip">
                <div className="mr-admin-stat-tile">
                  <span>Configured</span>
                  <strong>{numberValue(sellerRazorpay, "configured")}</strong>
                </div>
                <div className="mr-admin-stat-tile is-red">
                  <span>Tests Pending</span>
                  <strong>{numberValue(sellerRazorpay, "pending_test")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Verified</span>
                  <strong>{numberValue(sellerRazorpay, "verified")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Live Active</span>
                  <strong>{numberValue(sellerRazorpay, "active_live")}</strong>
                </div>
              </div>
            </article>
          )}

          {features.nearby_fulfillment_enabled && (
            <article className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Seller Allocation &amp; Settlement Progress</h2>
                  <p>Track master orders, split bookings, and pending settlement totals.</p>
                </div>
                <Link className="mr-admin-btn primary sm" to="/admin/order-allocations">
                  Open Order Allocations
                </Link>
              </div>
              <div className="mr-admin-stat-strip">
                <div className="mr-admin-stat-tile">
                  <span>Allocated Orders</span>
                  <strong>{numberValue(fulfillment, "allocated_orders")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Split Orders</span>
                  <strong>{numberValue(fulfillment, "split_orders")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Payment Pending</span>
                  <strong>{numberValue(fulfillment, "payment_pending_orders")}</strong>
                </div>
                <div className="mr-admin-stat-tile">
                  <span>Settlements Pending</span>
                  <strong>{numberValue(fulfillment, "pending_settlements")}</strong>
                </div>
                <div className="mr-admin-stat-tile is-red">
                  <span>Pending Amount</span>
                  <strong>{money(fulfillment.pending_settlement_amount, currency)}</strong>
                </div>
              </div>
            </article>
          )}
        </>
      )}

      {tab === "support" && (
        <article className="mr-admin-card">
          <div className="mr-admin-card-head">
            <div>
              <h2>Complaints &amp; Customer Enquiries</h2>
              <p>Customer, seller, and delivery tickets plus Contact Us enquiries.</p>
            </div>
            <div className="mr-admin-actions">
              <Link className="mr-admin-btn secondary sm" to="/admin/enquiries">
                Open Enquiries
              </Link>
              <Link className="mr-admin-btn primary sm" to="/admin/complaints">
                Open Complaints Console
              </Link>
            </div>
          </div>

          {supportAvailable === null ? (
            <div className="mr-admin-loading-space" aria-hidden="true" />
          ) : supportAvailable && supportSummary?.summary ? (
            <div className="mr-admin-stat-strip">
              <div className="mr-admin-stat-tile is-red">
                <span>Open Tickets</span>
                <strong>{Number(supportSummary.summary.open_tickets || 0)}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Resolved Tickets</span>
                <strong>{Number(supportSummary.summary.resolved_tickets || 0)}</strong>
              </div>
              <div className="mr-admin-stat-tile is-red">
                <span>New Contact Enquiries</span>
                <strong>{Number(supportSummary.summary.new_contacts || 0)}</strong>
              </div>
              <div className="mr-admin-stat-tile">
                <span>Total Contact Enquiries</span>
                <strong>{Number(supportSummary.summary.total_contacts || 0)}</strong>
              </div>
            </div>
          ) : (
            <div className="mr-admin-empty">
              <h3>Support queue summary unavailable here</h3>
              <p>Open the dedicated Complaints or Enquiries screen directly to inspect tickets.</p>
              <div className="mr-admin-actions">
                <Link className="mr-admin-btn primary sm" to="/admin/complaints">
                  Go to Complaints
                </Link>
                <Link className="mr-admin-btn secondary sm" to="/admin/enquiries">
                  Go to Enquiries
                </Link>
              </div>
            </div>
          )}
        </article>
      )}
    </>
  );
}
