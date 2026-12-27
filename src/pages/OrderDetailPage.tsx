import { BillInvoicePanel } from "../components/BillInvoicePanel";
import { OpenBoxDelivery } from "../components/OpenBoxDelivery";
import { OrderCancellationPanel, latestCancellation, CancellationBadges, type CaseView } from "../components/OrderCancellationPanel";
import "../styles/perf-orderdetail.css";
import { OrderChatDrawer, type ChatTarget } from "../components/OrderChatDrawer";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";

import {
  ApiRequestError,
  getOrderDetail,
} from "../lib/api";
import { getMyOfflineOrder } from "../services/offlineShopApi";
import { applyCustomerCase, mergeOfflineOrders, isBuyOffline, isShopTakeaway, isOfflineShop, shopPhaseLabel, type UnifiedShopOrder } from "../lib/offlineUnifiedOrders";
import { useLiveOrderTracking } from "../hooks/useLiveOrderTracking";
import { OrderProgressView, OrderStatusBadge } from "../components/OrderProgressView";
import type {
  CommerceOrder,
  OrderDeliveryAddress,
  OrderItem,
} from "../types/commerce";

interface SubscriptionOrderItem extends OrderItem {
  is_subscription?: boolean;
  item_type?: string;
  subscription_plan_code?: string;
  subscription_start_date?: string;
  delivery_schedule_label?: string;
  delivery_count?: number;
  delivery_dates?: string[];
  subscription_combination_name?: string;
  included_catalog_items?: Array<{
    name?: string;
    unit_label?: string;
    quantity?: number;
  }>;
  complimentary_items?: Array<{
    name?: string;
    unit_label?: string;
  }>;
}

interface DeliveryAwareOrderItem extends SubscriptionOrderItem {
  product_type?: string;
  delivery_time_slot?: "morning" | "evening" | "both" | string;
  selected_delivery_time_slots?: Array<"morning" | "evening" | string>;
  customer_selected_delivery_time_slots?: Array<
    "morning" | "evening" | string
  >;
  delivery_type?: "instant_delivery" | "one_day_delivery" | string;
  promised_delivery_date?: string;
  promised_delivery_dates?: string[];
  promised_delivery_slot?: string;
  promised_delivery_slot_id?: string;
  promised_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_windows?: DeliveryWindow[];
  delivery_schedule_timezone?: string;
  delivery_status?: string;
  delivery_tracking_id?: string;
  delivery_delivered_at?: string;
  delivery_admin_note?: string;
}

interface DeliveryWindow {
  slot?: string;
  slot_id?: string;
  label?: string;
  date?: string;
  start_time?: string;
  end_time?: string;
  time_label?: string;
  start_at?: string;
  end_at?: string;
  timezone?: string;
}

const REACT_COMMERCE_API_PREFIX = "/react/api/commerce";

type UnknownRecord = Record<string, unknown>;

type ExtendedCommerceOrder = CommerceOrder & {
  discount?: number;
  coupon_code?: string;
  coupon?: UnknownRecord | null;
  promised_delivery_date?: string;
  promised_delivery_dates?: string[];
  promised_delivery_slot?: string;
  promised_delivery_slot_id?: string;
  promised_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_windows?: DeliveryWindow[];
  delivery_status?: string;
  delivery_type?: string;
  delivery_time_slot?: string;
  selected_delivery_time_slots?: string[];
  customer_selected_delivery_time_slots?: string[];
  delivery_schedule_timezone?: string;
  general_delivery?: {mode?:string;status?:string;scheduled_date?:string} | null;
  original_payment_method?: string;
  cod_collection_method?: string;
  cod_collection_reference?: string;
  online_payment_requested_at?: string;
};

type OrderDetailApiPayload = {
  success?: boolean;
  order: CommerceOrder;
  currency_symbol?: string;
  csrf_token?: string;
  coupon_enabled?: boolean;
  coupon_api_url?: string;
  payment_api_url?: string;
};

type CouponUpdatePayload = {
  success?: boolean;
  message?: string;
  order?: CommerceOrder;
  csrf_token?: string;
  payment_api_url?: string;
};

type PaymentPayload = {
  success?: boolean;
  csrf_token: string;
  razorpay: {
    key_id: string;
    order_id: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
  };
};

type RazorpaySuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type RazorpayFailure = {
  error?: {
    description?: string;
    reason?: string;
  };
};

type RazorpayInstance = {
  open: () => void;
  on?: (
    event: "payment.failed",
    callback: (response: RazorpayFailure) => void,
  ) => void;
};

type RazorpayConstructor = new (
  options: UnknownRecord,
) => RazorpayInstance;

class CommerceRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly csrfToken: string;

  constructor(
    message: string,
    status: number,
    code = "REQUEST_FAILED",
    csrfToken = "",
  ) {
    super(message);
    this.name = "CommerceRequestError";
    this.status = status;
    this.code = code;
    this.csrfToken = csrfToken;
  }
}



function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const baseUrl = String(
    import.meta.env.VITE_API_BASE_URL || "",
  ).replace(/\/$/, "");

  const cleanPath = path.startsWith("/")
    ? path
    : `/${path}`;

  return `${baseUrl}${cleanPath}`;
}

async function readJson<T>(
  response: Response,
): Promise<T> {
  const payload = (await response
    .json()
    .catch(() => ({}))) as T & {
    message?: string;
    code?: string;
    csrf_token?: string;
  };

  if (!response.ok) {
    throw new CommerceRequestError(
      payload.message ||
        `Request failed (${response.status}).`,
      response.status,
      payload.code || "REQUEST_FAILED",
      payload.csrf_token || "",
    );
  }

  return payload;
}

async function postForm<T>(
  path: string,
  values: Record<string, string>,
  csrfToken: string,
): Promise<T> {
  const body = new URLSearchParams({
    ...values,
    csrf_token: csrfToken,
  });

  const response = await fetch(apiUrl(path), {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type":
        "application/x-www-form-urlencoded;charset=UTF-8",
      "X-CSRF-Token": csrfToken,
    },
    body: body.toString(),
  });

  return readJson<T>(response);
}

function getRazorpay(): RazorpayConstructor | undefined {
  return (
    window as Window & {
      Razorpay?: RazorpayConstructor;
    }
  ).Razorpay;
}

async function ensureRazorpay(): Promise<RazorpayConstructor> {
  const existing = getRazorpay();
  if (existing) {
    return existing;
  }

  await new Promise<void>((resolve, reject) => {
    const existingScript = document.getElementById(
      "razorpay-checkout-js",
    ) as HTMLScriptElement | null;

    if (existingScript) {
      existingScript.addEventListener(
        "load",
        () => resolve(),
        { once: true },
      );
      existingScript.addEventListener(
        "error",
        () =>
          reject(
            new Error(
              "Razorpay Checkout could not be loaded.",
            ),
          ),
        { once: true },
      );
      return;
    }

    const script = document.createElement("script");
    script.id = "razorpay-checkout-js";
    script.src =
      "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(
        new Error(
          "Razorpay Checkout could not be loaded.",
        ),
      );
    document.head.appendChild(script);
  });

  const Razorpay = getRazorpay();
  if (!Razorpay) {
    throw new Error(
      "Razorpay Checkout is unavailable.",
    );
  }

  return Razorpay;
}

function money(
  symbol: string,
  value: number | undefined,
): string {
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

function humanize(value: string | undefined): string {
  const cleanValue = String(value || "pending")
    .trim()
    .replace(/[-_]+/g, " ");

  return cleanValue.replace(
    /\b\w/g,
    (letter) => letter.toUpperCase(),
  );
}

function deliveryTimeLabel(value: string): string {
  if (value === "both") return "Morning & Evening";
  if (value === "morning") return "Morning";
  if (value === "evening") return "Evening";
  return humanize(value);
}

function deliveryTypeLabel(value: string): string {
  if (value === "instant_delivery") return "Quick Delivery";
  if (value === "one_day_delivery") return "General Delivery";
  return humanize(value);
}

function selectedDeliveryTimeSlots(
  item: DeliveryAwareOrderItem,
): string[] {
  const supplied = Array.isArray(
    item.customer_selected_delivery_time_slots,
  )
    ? item.customer_selected_delivery_time_slots
    : Array.isArray(item.selected_delivery_time_slots)
      ? item.selected_delivery_time_slots
      : [];
  const selected = supplied.filter(
    (slot) => slot === "morning" || slot === "evening",
  );
  if (selected.length) return [...new Set(selected)];
  if (item.delivery_time_slot === "both") return ["morning", "evening"];
  if (
    item.delivery_time_slot === "morning" ||
    item.delivery_time_slot === "evening"
  ) {
    return [item.delivery_time_slot];
  }
  return [];
}

function formatPromisedDeliveryDate(
  value: string | undefined,
): string {
  const clean = String(value || "").trim();
  if (!clean) return "Date not scheduled";

  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = match
    ? new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        12,
      )
    : new Date(clean);

  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function formatDeliveryClock(
  value: string | undefined,
): string {
  const clean = String(value || "").trim();
  if (!clean) return "";

  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return "";

  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function formatConfiguredClock(
  value: string | undefined,
): string {
  const match = String(value || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "";

  const suffix = hours >= 12 ? "PM" : "AM";
  const displayHours = hours % 12 || 12;
  return `${displayHours}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function primaryDeliveryWindow(
  item: DeliveryAwareOrderItem,
): DeliveryWindow | undefined {
  return Array.isArray(item.promised_delivery_windows)
    ? item.promised_delivery_windows.find(
        (window) => window && typeof window === "object",
      )
    : undefined;
}

function promisedDeliveryDate(
  item: DeliveryAwareOrderItem,
): string {
  return (
    String(item.promised_delivery_date || "").trim() ||
    String(primaryDeliveryWindow(item)?.date || "").trim()
  );
}

function promisedDeliveryWindowLabel(
  item: DeliveryAwareOrderItem,
): string {
  const windows = Array.isArray(item.promised_delivery_windows)
    ? item.promised_delivery_windows.filter(
        (window) => window && typeof window === "object",
      )
    : [];

  if (windows.length) {
    const labels = windows
      .map((window) => {
        const timeLabel = String(window.time_label || "").trim();
        const start =
          formatDeliveryClock(window.start_at) ||
          formatConfiguredClock(window.start_time);
        const end =
          formatDeliveryClock(window.end_at) ||
          formatConfiguredClock(window.end_time);
        const time =
          timeLabel ||
          (start && end ? `${start} – ${end}` : start || end);
        if (!time) return "";

        return windows.length > 1 && window.slot
          ? `${deliveryTimeLabel(window.slot)}: ${time}`
          : time;
      })
      .filter(Boolean);

    if (labels.length) return [...new Set(labels)].join(" · ");
  }

  const storedLabel = String(
    item.promised_delivery_time_label || "",
  ).trim();
  if (storedLabel) return storedLabel;

  const window = primaryDeliveryWindow(item);

  const start =
    formatDeliveryClock(
      item.promised_delivery_start_at || window?.start_at,
    ) || formatConfiguredClock(window?.start_time);
  const end =
    formatDeliveryClock(
      item.promised_delivery_end_at || window?.end_at,
    ) || formatConfiguredClock(window?.end_time);

  if (start && end) return `${start} – ${end}`;
  return start || end;
}

function formatDeliveryDateTime(
  value: string | undefined,
): string {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function itemFulfillmentDetails(item: OrderItem) {
  const deliveryItem = item as DeliveryAwareOrderItem;
  const deliveryTimes = selectedDeliveryTimeSlots(deliveryItem);
  const deliveryDate = promisedDeliveryDate(deliveryItem);
  const deliveryWindow = promisedDeliveryWindowLabel(deliveryItem);

  return [
    {
      label: "Product type",
      value: deliveryItem.product_type
        ? humanize(deliveryItem.product_type)
        : "",
    },
    {
      label: "Selected delivery time",
      value: deliveryTimes
        .map((value) => `✓ ${deliveryTimeLabel(value)}`)
        .join(" · "),
    },
    {
      label: "Delivery speed",
      value: deliveryItem.delivery_type
        ? deliveryTypeLabel(deliveryItem.delivery_type)
        : "",
    },
    {
      label: "Estimated delivery date",
      value: deliveryDate
        ? formatPromisedDeliveryDate(deliveryDate)
        : "",
    },
    {
      label: "Estimated time (IST)",
      value: deliveryWindow,
    },
    {
      label: "Delivery status",
      value: deliveryItem.delivery_status
        ? humanize(deliveryItem.delivery_status)
        : "",
    },
    {
      label: "Delivered at",
      value: formatDeliveryDateTime(
        deliveryItem.delivery_delivered_at,
      ),
    },
    {
      label: "Delivery note",
      value: String(deliveryItem.delivery_admin_note || "").trim(),
    },
  ].filter((detail) => detail.value);
}

function formatPlacedDate(value: string | undefined): string {
  if (!value) {
    return "Date unavailable";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function hasCoordinates(
  address: OrderDeliveryAddress | undefined,
): boolean {
  return (
    address?.latitude !== null &&
    address?.latitude !== undefined &&
    address?.longitude !== null &&
    address?.longitude !== undefined
  );
}

function orderItemUrl(
  item: OrderItem,
): string {
  const subscription = item as SubscriptionOrderItem;
  if (
    subscription.is_subscription ||
    subscription.item_type === "subscription"
  ) {
    return `/subscriptions/item/${encodeURIComponent(
      String(item.item_id || ""),
    )}`;
  }

  const categorySlug = String(
    item.category_slug || "",
  ).trim();

  const itemSlug = String(
    item.slug || "",
  ).trim();

  if (!categorySlug || !itemSlug) {
    return "";
  }

  return `/item/${encodeURIComponent(
    categorySlug,
  )}/${encodeURIComponent(itemSlug)}`;
}

function OrderItemMedia({
  item,
}: {
  item: OrderItem;
}) {
  const [imageFailed, setImageFailed] =
    useState(false);

  const imageUrl = String(
    item.image_url || "",
  ).trim();

  const detailUrl =
    orderItemUrl(item);

  const content =
    imageUrl && !imageFailed ? (
      <img
        src={imageUrl}
        alt={item.name}
        loading="lazy"
        onError={() =>
          setImageFailed(true)
        }
      />
    ) : (
      <span
        className="order-detail-item-placeholder"
        aria-hidden="true"
      >
        🥤
      </span>
    );

  if (detailUrl) {
    return (
      <Link
        className="order-detail-item-media"
        to={detailUrl}
        aria-label={`Open ${item.name}`}
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="order-detail-item-media">
      {content}
    </div>
  );
}

export function OrderDetailPage() {
  const [chatTarget, setChatTarget] = useState<ChatTarget | null>(null);
  const { orderId = "" } = useParams<{
    orderId: string;
  }>();

  const navigate = useNavigate();
  const location = useLocation();

  const [rawOrder, setOrder] =
    useState<CommerceOrder | null>(null);
  const [observedCases,setObservedCases]=useState<Record<string,CaseView>>({});
  const observeCase=useCallback((view:CaseView)=>setObservedCases(old=>({...old,[view.order_id]:view})),[]);
  const observed=rawOrder?observedCases[rawOrder.id]:undefined;
  const order=useMemo(()=>rawOrder?applyCustomerCase(rawOrder,observed):null,[rawOrder,observed]);
  const { statuses: liveStatuses, refresh: refreshStatuses, connectionError: trackingError, connected: liveConnected } = useLiveOrderTracking();

  const [currencySymbol, setCurrencySymbol] =
    useState("₹");

  const [loading, setLoading] =
    useState(true);

  const [pageError, setPageError] =
    useState("");

  const [csrfToken, setCsrfToken] =
    useState("");

  const [couponApiPath, setCouponApiPath] =
    useState("");

  const [paymentApiPath, setPaymentApiPath] =
    useState("");

  const [couponInput, setCouponInput] =
    useState("");

  const [couponMessage, setCouponMessage] =
    useState("");

  const [couponError, setCouponError] =
    useState("");

  const [updatingCoupon, setUpdatingCoupon] =
    useState(false);

  const [openingPayment, setOpeningPayment] =
    useState(false);

  const loadOrder = useCallback(async (silent = false) => {
    if (!orderId.trim()) {
      setPageError("Order ID is missing.");
      setLoading(false);
      return;
    }

    if (!silent) { setLoading(true); setPageError(""); }

    try {
      const [payload, shopResult] = await Promise.all([getOrderDetail(orderId), getMyOfflineOrder(orderId).catch(() => null)]);

      const details =
        payload as OrderDetailApiPayload;
      const loadedOrder = mergeOfflineOrders([details.order], shopResult?.order ? [shopResult.order] : [])[0] as ExtendedCommerceOrder;

      setOrder(loadedOrder);
      if (silent) return;
      setCurrencySymbol(
        details.currency_symbol || "₹",
      );
      setCsrfToken(
        details.csrf_token || "",
      );
      setCouponApiPath(
        details.coupon_api_url ||
          `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
            orderId,
          )}/coupon`,
      );
      setPaymentApiPath(
        details.payment_api_url ||
          `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
            orderId,
          )}/payment`,
      );
      setCouponInput(
        String(loadedOrder.coupon_code || ""),
      );
    } catch (error) {
      if (
        error instanceof ApiRequestError &&
        error.status === 401
      ) {
        const next = encodeURIComponent(
          `${location.pathname}${location.search}`,
        );

        navigate(
          `${error.loginUrl || "/react/login"}?next=${next}`,
          {
            replace: true,
          },
        );

        return;
      }

      setPageError(
        error instanceof Error
          ? error.message
          : "Unable to load order details.",
      );
    } finally {
      if (!silent) setLoading(false);
    }
  }, [
    location.pathname,
    location.search,
    navigate,
    orderId,
  ]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  useEffect(() => {
    if (!orderId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadOrder(true);
    }, 25000);
    return () => window.clearInterval(timer);
  }, [orderId, loadOrder]);

  const paymentCanContinue = useMemo(() => {
    if (!order) {
      return false;
    }

    const method = String(order.payment_method || "").toLowerCase();
    const paymentStatus = String(order.payment_status || "").toLowerCase();
    const orderStatus = String(order.status || "").toLowerCase();

    return (
      !isOfflineShop(order) &&
      ["razorpay", "cash_on_delivery"].includes(method) &&
      paymentStatus !== "paid" &&
      paymentStatus !== "cancelled" &&
      orderStatus !== "cancelled"
    );
  }, [order]);

  const isPendingCod = useMemo(() => {
    if (!order) return false;
    return (
      String(order.payment_method || "").toLowerCase() === "cash_on_delivery" &&
      String(order.payment_status || "").toLowerCase() !== "paid" &&
      String(order.status || "").toLowerCase() !== "cancelled"
    );
  }, [order]);

  const paymentEndedWithoutSuccess =
    useMemo(() => {
      if (!order) {
        return false;
      }

      return [
        "failed",
        "cancelled",
      ].includes(
        String(
          order.payment_status || "",
        ).toLowerCase(),
      );
    }, [order]);

  const canEditCoupon =
    paymentCanContinue &&
    String(order?.payment_method || "").toLowerCase() === "razorpay";

  const currentCouponCode = String(
    (order as ExtendedCommerceOrder | null)
      ?.coupon_code || "",
  );

  const discountAmount = Number(
    (order as ExtendedCommerceOrder | null)
      ?.discount || 0,
  );

  function handleCommerceError(
    error: unknown,
    fallback: string,
  ): string {
    if (error instanceof CommerceRequestError) {
      if (error.csrfToken) {
        setCsrfToken(error.csrfToken);
      }

      if (error.status === 401) {
        const next = encodeURIComponent(
          `${location.pathname}${location.search}`,
        );

        navigate(
          `/react/login?next=${next}`,
          { replace: true },
        );
      }

      return error.message;
    }

    return error instanceof Error
      ? error.message
      : fallback;
  }

  async function updateCoupon(
    code: string,
  ) {
    if (!order) {
      return;
    }

    if (!csrfToken) {
      setCouponError(
        "The security token is unavailable. Refresh the page and try again.",
      );
      return;
    }

    setUpdatingCoupon(true);
    setCouponMessage("");
    setCouponError("");
    setPageError("");

    try {
      const endpoint =
        couponApiPath ||
        `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
          order.id,
        )}/coupon`;

      const payload =
        await postForm<CouponUpdatePayload>(
          endpoint,
          {
            coupon_code: code
              .trim()
              .toUpperCase(),
          },
          csrfToken,
        );

      if (payload.order) {
        setOrder(payload.order);
        setCouponInput(
          String(
            (
              payload.order as ExtendedCommerceOrder
            ).coupon_code || "",
          ),
        );
      }

      if (payload.csrf_token) {
        setCsrfToken(payload.csrf_token);
      }

      if (payload.payment_api_url) {
        setPaymentApiPath(
          payload.payment_api_url,
        );
      }

      const appliedCode = String(
        (
          payload.order as
            | ExtendedCommerceOrder
            | undefined
        )?.coupon_code || "",
      );

      setCouponMessage(
        payload.message ||
          (appliedCode
            ? `Coupon ${appliedCode} applied successfully.`
            : "Coupon removed successfully."),
      );
    } catch (error) {
      setCouponError(
        handleCommerceError(
          error,
          "Unable to update the coupon.",
        ),
      );
    } finally {
      setUpdatingCoupon(false);
    }
  }

  async function reportPaymentFailure(
    reason: string,
    token: string,
  ) {
    try {
      await postForm(
        `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
          orderId,
        )}/razorpay/failed`,
        { reason },
        token,
      );
    } catch {
      // Reporting is best effort. The Razorpay error is still shown.
    }
  }

  async function continuePayment() {
    if (!order || !paymentCanContinue) {
      return;
    }

    setOpeningPayment(true);
    setPageError("");
    setCouponError("");

    try {
      const endpoint =
        paymentApiPath ||
        `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
          order.id,
        )}/payment`;

      const response = await fetch(
        apiUrl(endpoint),
        {
          credentials: "include",
        },
      );

      const payment =
        await readJson<PaymentPayload>(
          response,
        );

      if (payment.csrf_token) {
        setCsrfToken(payment.csrf_token);
      }

      const expectedAmount = Math.round(
        Number(order.total || 0) * 100,
      );
      const gatewayAmount = Number(
        payment.razorpay.amount || 0,
      );

      if (
        expectedAmount > 0 &&
        gatewayAmount !== expectedAmount
      ) {
        throw new Error(
          "The Razorpay amount does not match the displayed order total. Apply the coupon again before continuing.",
        );
      }

      const Razorpay =
        await ensureRazorpay();

      const instance = new Razorpay({
        key: payment.razorpay.key_id,
        amount: gatewayAmount,
        currency: payment.razorpay.currency,
        name: payment.razorpay.name,
        description:
          payment.razorpay.description,
        order_id:
          payment.razorpay.order_id,
        prefill:
          payment.razorpay.prefill,
        theme: {
          color: "var(--order-detail-olive)",
        },
        retry: {
          enabled: true,
          max_count: 2,
        },
        modal: {
          ondismiss: () => {
            setOpeningPayment(false);
            setCouponMessage(
              "Payment window closed. You can retry this order.",
            );
          },
        },
        handler: (
          result: RazorpaySuccess,
        ) => {
          void (async () => {
            try {
              const verification =
                await postForm<{
                  success?: boolean;
                  message?: string;
                  order?: CommerceOrder;
                  csrf_token?: string;
                }>(
                  `${REACT_COMMERCE_API_PREFIX}/orders/${encodeURIComponent(
                    order.id,
                  )}/razorpay/verify`,
                  {
                    razorpay_payment_id:
                      result.razorpay_payment_id,
                    razorpay_order_id:
                      result.razorpay_order_id,
                    razorpay_signature:
                      result.razorpay_signature,
                  },
                  payment.csrf_token,
                );

              if (verification.csrf_token) {
                setCsrfToken(
                  verification.csrf_token,
                );
              }

              if (verification.order) {
                setOrder(verification.order);
              } else {
                await loadOrder();
              }

              setCouponMessage(
                verification.message ||
                  "Payment verified successfully.",
              );
            } catch (error) {
              setPageError(
                handleCommerceError(
                  error,
                  "Payment verification failed.",
                ),
              );
            } finally {
              setOpeningPayment(false);
            }
          })();
        },
      });

      instance.on?.(
        "payment.failed",
        (failure) => {
          const reason =
            failure.error?.description ||
            failure.error?.reason ||
            "Razorpay payment attempt failed.";

          void reportPaymentFailure(
            reason,
            payment.csrf_token,
          ).finally(() => {
            setOpeningPayment(false);
            setPageError(reason);
            void loadOrder();
          });
        },
      );

      instance.open();
    } catch (error) {
      setOpeningPayment(false);
      setPageError(
        handleCommerceError(
          error,
          isPendingCod
            ? "Unable to start online payment for this COD order."
            : "Unable to continue Razorpay payment.",
        ),
      );
    }
  }

  return (
    <>
      

      <OrderChatDrawer open={Boolean(chatTarget)} target={chatTarget} onClose={() => setChatTarget(null)} />

      <main className="react-order-detail-page">
        {loading ? (
          <section className="order-detail-loading">
            Loading order details…
          </section>
        ) : pageError && !order ? (
          <section
            className="order-detail-alert"
            role="alert"
          >
            {pageError}
          </section>
        ) : order ? (
          <>
            <section className="order-detail-heading">
              <div>
                <span className="order-detail-eyebrow">
                  Order details
                </span>

                <h1>{order.order_number} {(order as unknown as {bulk_order?:boolean}).bulk_order && <small>· Bulk order</small>}</h1>

                <p>
                  Placed on{" "}
                  {formatPlacedDate(
                    order.created_at,
                  )}
                </p>
              </div>

              <div className="order-detail-heading-actions">
                {!isShopTakeaway(order) && !["cancelled","delivered","completed"].includes(String(order.status).toLowerCase()) && liveStatuses[order.id]?.stage!=="delivered" && <button type="button" className="order-detail-button order-detail-button-primary"
                  onClick={() => setChatTarget({ orderId: order.id, title: `Order ${order.order_number || order.id}` })}>
                  💬 Chat with delivery partner
                </button>}
                <button type="button" className="order-detail-button order-detail-button-secondary"
                  onClick={() => { void loadOrder(true); void refreshStatuses(); }}>
                  Refresh Status
                </button>
                <Link
                  className="order-detail-button order-detail-button-primary"
                  to={`/support/tickets/new?orderId=${encodeURIComponent(
                    order.id,
                  )}&orderNumber=${encodeURIComponent(
                    String(order.order_number || order.id),
                  )}&issueType=delivery_issue`}
                >
                  Report Delivery / Order Issue
                </Link>

                <Link className="order-detail-button order-detail-button-secondary" to="/orders">
                  Back to Orders
                </Link>
              </div>
            </section>

            <BillInvoicePanel audience="customer" id={order.id} />
            <section className="order-detail-alert" aria-label="Refund and settlement status" style={{padding:14}}><CancellationBadges value={latestCancellation(order.order_cancellation,liveStatuses[order.id]?.order_cancellation,observed?.case)}/><p><strong>Payment status:</strong> {humanize(order.order_cancellation?.refund_status==="refunded"?"refunded":observed?.payment_status??order.payment_status)}</p>{!!(observed?.settlement_statuses??order.settlement_statuses)?.length && <p><strong>Seller settlement:</strong> {(observed?.settlement_statuses??order.settlement_statuses??[]).map(humanize).join(" · ")}</p>}</section>{!isBuyOffline(order) && order.status!=="cancelled" && <OpenBoxDelivery id={order.id} role="customer"/>}<OrderCancellationPanel recordId={order.id} kind="order" role="customer" status={order.status} deliveryStatus={liveStatuses[order.id]?.stage} phase={(order as UnifiedShopOrder).offline_shop_phase} initial={latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case)} defaultOpen={!!order.order_cancellation} onObserved={observeCase} onChanged={()=>{void loadOrder(true);void refreshStatuses();}}/>
            {isShopTakeaway(order) ? <p className="order-detail-alert" role="status">🏪 {isBuyOffline(order) ? "In-store purchase" : "Takeaway"} · {shopPhaseLabel(order)}</p>
              : <OrderProgressView current={latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case)?.request_status === "approved" ? {...liveStatuses[order.id],order_id:order.id,stage:"cancelled",label:"Cancelled"} : liveStatuses[order.id]} fallback={humanize(order.status)} />}
            {isOfflineShop(order) && <section className="offline-order-detail-summary" aria-label="Offline shop status"
              style={{ padding: "18px", margin: "12px 0", border: "1px solid #e2e4e8", borderRadius: 14, background: "#fff" }}>
              <h2 style={{ margin: "0 0 8px" }}>{isBuyOffline(order) ? "🏪 Buy Offline · Completed at counter" : isShopTakeaway(order) ? "🏪 Collect from shop" : "🛵 Quick delivery from offline shop"}</h2>
              <p><strong>Order ID:</strong> {order.order_number}</p>
              <p><strong>Status:</strong> {shopPhaseLabel(order)}</p>
              {!isBuyOffline(order) && <p><strong>Shop packing time:</strong> about {(order as UnifiedShopOrder).packing_minutes ?? 20} minutes after acceptance</p>}
              {(order as UnifiedShopOrder).estimated_ready_at && <p><strong>Expected ready around:</strong> {new Date(String((order as UnifiedShopOrder).estimated_ready_at)).toLocaleString("en-IN")}</p>}
              {isShopTakeaway(order) && !isBuyOffline(order) && <>
                {(order as UnifiedShopOrder).offline_shop_pickup_code && <p style={{ padding: 10, background: "#fcebec", borderRadius: 10 }}>
                  <strong>Six-digit pickup code: </strong>
                  <span style={{ fontSize: 22, letterSpacing: 3, fontWeight: 800 }}>{(order as UnifiedShopOrder).offline_shop_pickup_code}</span>
                  <small style={{ display: "block" }}>Show this code to the seller only when collecting your packed order.</small>
                </p>}
                {(order as UnifiedShopOrder).offline_shop_phase === "ready" && <strong>Your order is packed and ready to collect.</strong>}
              </>}

            </section>}
            {trackingError ? <p role="status" style={{fontSize:12,color:"#60616a"}}>
              Live status temporarily unavailable: {trackingError}
            </p> : <p style={{fontSize:12,color:"#60616a"}}>
              {liveConnected ? "● Real-time delivery updates connected" : "Delivery tracking refreshes automatically"}
            </p>}
            {!isShopTakeaway(order) && <button type="button" className="order-detail-button order-detail-button-secondary"
              style={{ margin: "16px 0" }} onClick={() => setChatTarget({ orderId: order.id, title: `Order ${order.order_number || order.id}` })}>
              Open customer–delivery conversation
            </button>}

            {pageError ? (
              <section
                className="order-detail-alert"
                role="alert"
                style={{ marginBottom: 18 }}
              >
                {pageError}
              </section>
            ) : null}

            <div className="order-detail-layout">
              <section className="order-detail-card order-detail-main-card">
                <h2>
                  Purchased Items
                  {order.item_count
                    ? ` (${order.item_count})`
                    : ""}
                </h2>

                <div className="order-detail-items">
                  {order.items?.length ? (
                    order.items.map(
                      (item, index) => {
                        const subscription =
                          item as SubscriptionOrderItem;
                        const isSubscription = Boolean(
                          subscription.is_subscription ||
                            subscription.item_type === "subscription",
                        );
                        const detailUrl =
                          orderItemUrl(item);
                        const fulfillmentDetails =
                          itemFulfillmentDetails(item);

                        const unitPrice =
                          Number(
                            item.price || 0,
                          );

                        return (
                          <article
                            className="order-detail-item"
                            key={
                              item.item_id ||
                              `${item.name}-${index}`
                            }
                          >
                            <OrderItemMedia
                              item={item}
                            />

                            <div className="order-detail-item-copy">
                              <span className="order-detail-item-category">
                                {item.category_name ||
                                  "Fresh product"}
                              </span>

                              {detailUrl ? (
                                <Link
                                  className="order-detail-item-name"
                                  to={detailUrl}
                                >
                                  {item.name}
                                </Link>
                              ) : (
                                <strong className="order-detail-item-name">
                                  {item.name}
                                </strong>
                              )}

                              <p>
                                {item.size ||
                                  "Fresh serving"}
                                {item.unit_label
                                  ? ` · ${item.unit_label}`
                                  : ""}
                              </p>

                              <div className="order-detail-item-pills">
                                {isSubscription ? (
                                  <span className="order-detail-item-pill">
                                    Subscription
                                  </span>
                                ) : null}
                                <span className="order-detail-item-pill">
                                  Quantity {item.quantity}
                                </span>

                                {item.sku ? (
                                  <span className="order-detail-item-pill">
                                    SKU {item.sku}
                                  </span>
                                ) : null}
                              </div>

                              {isSubscription ? (
                                <div className="order-detail-subscription">
                                  <div className="order-detail-subscription-row">
                                    <span>Plan</span>
                                    <strong>
                                      {String(
                                        subscription.subscription_plan_code ||
                                          "subscription",
                                      ).replace("_", " ")}
                                    </strong>
                                  </div>
                                  <div className="order-detail-subscription-row">
                                    <span>Delivery dates</span>
                                    <strong>
                                      {subscription.delivery_count ||
                                        subscription.delivery_dates?.length ||
                                        0}
                                    </strong>
                                  </div>
                                  <div className="order-detail-subscription-row">
                                    <span>Starts</span>
                                    <strong>
                                      {subscription.subscription_start_date ||
                                        subscription.delivery_dates?.[0] ||
                                        "—"}
                                    </strong>
                                  </div>
                                  {subscription
                                    .subscription_combination_name ? (
                                    <div className="order-detail-subscription-row">
                                      <span>Combination</span>
                                      <strong>
                                        {
                                          subscription.subscription_combination_name
                                        }
                                      </strong>
                                    </div>
                                  ) : null}
                                  {subscription.included_catalog_items?.length ? (
                                    <div>
                                      <div className="order-detail-subscription-row">
                                        <span>Included items</span>
                                      </div>
                                      <div className="order-detail-subscription-list">
                                        {subscription.included_catalog_items.map(
                                          (included, includedIndex) => (
                                            <span
                                              className="order-detail-subscription-chip"
                                              key={`included-${included.name}-${includedIndex}`}
                                            >
                                              {included.name}
                                              {included.unit_label
                                                ? ` · ${included.unit_label}`
                                                : ""}
                                              {Number(
                                                included.quantity || 1,
                                              ) > 1
                                                ? ` × ${included.quantity}`
                                                : ""}
                                            </span>
                                          ),
                                        )}
                                      </div>
                                    </div>
                                  ) : null}
                                  {subscription.complimentary_items?.length ? (
                                    <div>
                                      <div className="order-detail-subscription-row">
                                        <span>Complimentary items</span>
                                      </div>
                                      <div className="order-detail-subscription-list">
                                        {subscription.complimentary_items.map(
                                          (
                                            complimentary,
                                            complimentaryIndex,
                                          ) => (
                                            <span
                                              className="order-detail-subscription-chip"
                                              key={`complimentary-${complimentary.name}-${complimentaryIndex}`}
                                            >
                                              {complimentary.name}
                                              {complimentary.unit_label
                                                ? ` · ${complimentary.unit_label}`
                                                : ""}
                                            </span>
                                          ),
                                        )}
                                      </div>
                                    </div>
                                  ) : null}
                                  {subscription.delivery_dates?.length ? (
                                    <details>
                                      <summary>
                                        View all delivery dates
                                      </summary>
                                      <div className="order-detail-subscription-list">
                                        {subscription.delivery_dates.map(
                                          (date, dateIndex) => (
                                            <span
                                              className="order-detail-subscription-chip"
                                              key={`${date}-${dateIndex}`}
                                            >
                                              {dateIndex + 1}. {date}
                                            </span>
                                          ),
                                        )}
                                      </div>
                                    </details>
                                  ) : null}
                                </div>
                              ) : null}
                            </div>

                            {fulfillmentDetails.length ? (
                              <dl
                                className="order-detail-fulfillment"
                                aria-label={`${item.name} product and delivery details`}
                              >
                                {fulfillmentDetails.map((detail) => (
                                  <div key={detail.label}>
                                    <dt>{detail.label}</dt>
                                    <dd>{detail.value}</dd>
                                  </div>
                                ))}
                              </dl>
                            ) : null}

                            <div className="order-detail-item-price">
                              <strong className="order-detail-item-subtotal">
                                {money(
                                  currencySymbol,
                                  item.subtotal,
                                )}
                              </strong>

                              <small>
                                {item.quantity} ×{" "}
                                {money(
                                  currencySymbol,
                                  unitPrice,
                                )}
                              </small>

                              {item.item_id ? (
                                <Link
                                  className="order-detail-item-report"
                                  to={`/support/tickets/new?orderId=${encodeURIComponent(
                                    order.id,
                                  )}&orderNumber=${encodeURIComponent(
                                    String(order.order_number || order.id),
                                  )}&itemId=${encodeURIComponent(
                                    String(item.item_id),
                                  )}&itemName=${encodeURIComponent(
                                    String(item.name || "Item"),
                                  )}&issueType=item_fault`}
                                >
                                  Raise a Complaint
                                </Link>
                              ) : null}
                            </div>
                          </article>
                        );
                      },
                    )
                  ) : (
                    <article className="order-detail-empty-item">
                      No products are attached to this
                      order.
                    </article>
                  )}
                </div>

                <h2 className="order-detail-address-heading">
                  {isBuyOffline(order) ? "Shop Address" : isShopTakeaway(order) ? "Shop Pickup Address" : "Delivery Address"}
                </h2>

                <div className="order-detail-address">
                  <strong>
                    {order.delivery_address
                      ?.recipient_name ||
                      order.customer_name ||
                      "Customer"}
                  </strong>

                  <p>
                    {order.delivery_address
                      ?.address_line1 ||
                      "Address unavailable"}

                    {order.delivery_address
                      ?.address_line2
                      ? `, ${order.delivery_address.address_line2}`
                      : ""}
                  </p>

                  {order.delivery_address
                    ?.landmark ? (
                    <p>
                      Landmark:{" "}
                      {
                        order.delivery_address
                          .landmark
                      }
                    </p>
                  ) : null}

                  <p>
                    {order.delivery_address
                      ?.city || ""}
                    {order.delivery_address
                      ?.city &&
                    order.delivery_address?.state
                      ? ", "
                      : ""}
                    {order.delivery_address
                      ?.state || ""}
                    {order.delivery_address
                      ?.postal_code
                      ? ` — ${order.delivery_address.postal_code}`
                      : ""}
                  </p>

                  {order.delivery_address
                    ?.phone ? (
                    <p>
                      Phone:{" "}
                      {
                        order.delivery_address
                          .phone
                      }
                    </p>
                  ) : null}

                  {hasCoordinates(
                    order.delivery_address,
                  ) ? (
                    <span className="order-detail-gps">
                      GPS:{" "}
                      {
                        order.delivery_address
                          .latitude
                      }
                      ,{" "}
                      {
                        order.delivery_address
                          .longitude
                      }
                    </span>
                  ) : null}
                </div>
              </section>

              <aside className="order-detail-card order-detail-summary">
                <OrderStatusBadge current={latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case)?.request_status === "approved" ? {...liveStatuses[order.id],order_id:order.id,stage:"cancelled",label:"Cancelled"} : liveStatuses[order.id]}
                  fallback={humanize(order.status)} />

                {((order as ExtendedCommerceOrder).general_delivery?.status) && (
                  <section className="order-detail-alert" style={{marginBottom: 14, padding: 12}}>
                    <strong>General Delivery: </strong>
                    {String((order as ExtendedCommerceOrder).general_delivery?.status || '').replaceAll('_',' ')}
                    {((order as ExtendedCommerceOrder).general_delivery?.scheduled_date) && (
                      <span> · Expected {String((order as ExtendedCommerceOrder).general_delivery?.scheduled_date)}</span>
                    )}
                    <p>{(order as ExtendedCommerceOrder).general_delivery?.status === 'pending_manager'
                      ? 'The delivery manager will confirm a nearby shop or your scheduled delivery date.'
                      : (order as ExtendedCommerceOrder).general_delivery?.mode === 'scheduled_delivery'
                        ? 'Your order is being handled through scheduled General Delivery.'
                        : 'A nearby seller shop has been assigned.'}</p>
                  </section>
                )}
                <h2>Payment Summary</h2>

                {canEditCoupon ? (
                  <section
                    className="order-detail-coupon"
                    aria-label="Apply coupon to unpaid order"
                  >
                    <div className="order-detail-coupon-head">
                      <strong>Coupon Code</strong>

                      <span>
                        Apply, change, or remove a coupon before retrying payment
                      </span>
                    </div>

                    <div className="order-detail-coupon-form">
                      <input
                        type="text"
                        value={couponInput}
                        placeholder="Enter coupon"
                        autoComplete="off"
                        disabled={
                          updatingCoupon ||
                          openingPayment
                        }
                        onChange={(event) => {
                          setCouponInput(
                            event.target.value.toUpperCase(),
                          );
                          setCouponError("");
                          setCouponMessage("");
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.key === "Enter" &&
                            couponInput.trim()
                          ) {
                            event.preventDefault();
                            void updateCoupon(
                              couponInput,
                            );
                          }
                        }}
                      />

                      <button
                        className="order-detail-button order-detail-button-secondary"
                        type="button"
                        disabled={
                          updatingCoupon ||
                          openingPayment ||
                          !couponInput.trim()
                        }
                        onClick={() =>
                          void updateCoupon(
                            couponInput,
                          )
                        }
                      >
                        {updatingCoupon
                          ? "Updating…"
                          : currentCouponCode
                            ? "Update"
                            : "Apply"}
                      </button>
                    </div>

                    {currentCouponCode ? (
                      <div className="order-detail-coupon-current">
                        <span>
                          {currentCouponCode} applied
                        </span>

                        <button
                          className="order-detail-button order-detail-button-secondary"
                          type="button"
                          disabled={
                            updatingCoupon ||
                            openingPayment
                          }
                          onClick={() =>
                            void updateCoupon("")
                          }
                        >
                          Remove
                        </button>
                      </div>
                    ) : null}

                    {couponMessage ? (
                      <p className="order-detail-coupon-message">
                        {couponMessage}
                      </p>
                    ) : null}

                    {couponError ? (
                      <p className="order-detail-coupon-message error">
                        {couponError}
                      </p>
                    ) : null}
                  </section>
                ) : null}

                <div className="order-detail-summary-line">
                  <span>Subtotal</span>

                  <strong>
                    {money(
                      currencySymbol,
                      order.subtotal,
                    )}
                  </strong>
                </div>

                <div className="order-detail-summary-line">
                  <span>Delivery</span>

                  <strong>
                    {Number(
                      order.delivery_fee || 0,
                    ) > 0
                      ? money(
                          currencySymbol,
                          order.delivery_fee,
                        )
                      : "Free"}
                  </strong>
                </div>

                {discountAmount > 0 ? (
                  <div className="order-detail-summary-line order-detail-summary-discount">
                    <span>
                      Coupon discount
                      {currentCouponCode
                        ? ` (${currentCouponCode})`
                        : ""}
                    </span>

                    <strong>
                      -{money(
                        currencySymbol,
                        discountAmount,
                      )}
                    </strong>
                  </div>
                ) : null}

                <div className="order-detail-summary-line order-detail-summary-grand">
                  <span>Total</span>

                  <strong>
                    {money(
                      currencySymbol,
                      order.total,
                    )}
                  </strong>
                </div>

                <div className="order-detail-payment-meta">
                  <p>
                    <strong>
                      Payment Method
                    </strong>

                    <span>
                      {humanize(
                        order.payment_method ||
                          "cash_on_delivery",
                      )}
                    </span>
                  </p>

                  <p>
                    <strong>
                      Payment Status
                    </strong>

                    <span>
                      {humanize(
                        (latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case))?.refund_status === "refunded" ? "refunded" : observed?.payment_status || liveStatuses[order.id]?.payment_status || order.payment_status ||
                          "pending",
                      )}
                    </span>
                  </p>
                </div>

                {isPendingCod ? (
                  <section className="order-detail-cod-online">
                    <strong>Cash on Delivery or Pay Online</strong>
                    <p>
                      You can still pay this COD order online from this page.
                      If online payment succeeds, the delivery person will not
                      collect cash and no COD cash amount will be deducted from
                      their earnings.
                    </p>
                  </section>
                ) : null}

                {paymentCanContinue ? (
                  <button
                    className="order-detail-button order-detail-button-primary order-detail-button-full"
                    type="button"
                    disabled={
                      openingPayment ||
                      updatingCoupon
                    }
                    onClick={() =>
                      void continuePayment()
                    }
                  >
                    {openingPayment
                      ? "Opening Razorpay…"
                      : isPendingCod
                        ? "Pay Online Now"
                        : "Continue Razorpay Payment"}
                  </button>
                ) : null}

                {paymentEndedWithoutSuccess ? (
                  <p className="order-detail-warning">
                    Payment was not completed and
                    reserved seller inventory was
                    released. Place a new order to
                    try again.
                  </p>
                ) : null}
              </aside>
            </div>
          </>
        ) : (
          <section className="order-detail-empty">
            <h2>Order not found</h2>

            <p>
              The requested order is unavailable.
            </p>

            <Link
              className="order-detail-button order-detail-button-primary"
              to="/"
            >
              Return to Juice Shop
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
