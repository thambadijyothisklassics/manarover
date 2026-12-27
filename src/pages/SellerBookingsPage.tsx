import { OrderCancellationPanel, BookingLifecycleBadge } from "../components/OrderCancellationPanel";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  errorText,
  isAuthenticationError,
  loadSellerBookings,
  type BookingResponse,
} from "../services/nearbyFulfillmentApi";
import {
  loadSellerSubscriptionBookings,
  type SellerSubscriptionOrder,
} from "../services/sellerSubscriptionBookingsApi";
import "../styles/nearby-fulfillment.css";

type NearbyGeneralRequest = {
  id: string;
  order_number: string;
  status: "awaiting_manager_assignment";
  distance_km: number;
  estimated_delivery_date?: string;
  items: { name: string; quantity: number }[];
  seller_actions_allowed: boolean;
  response_status?: string;
};

type CompleteBookingResponse = BookingResponse & {
  nearby_general_requests?: NearbyGeneralRequest[];
  missing_general_booking_links?: number;
};

type DeliveryTimeFilter = "all" | "morning" | "evening" | "both";
type DeliveryTypeFilter =
  | "all"
  | "instant_delivery"
  | "one_day_delivery"
  | "subscription";

type DeliveryWindow = {
  slot?: string;
  slot_key?: string;
  label?: string;
  date?: string;
  start_time?: string;
  end_time?: string;
  time_label?: string;
  start_at?: string;
  end_at?: string;
  timezone?: string;
};

import { BookingOrderItems } from "../components/BookingOrderItems";

type DeliveryItem = Record<string, any> & {
  item_id?: unknown;
  id?: unknown;
  name?: unknown;
  item_name?: unknown;
  quantity?: unknown;
  image_url?: unknown;
  thumbnail_url?: unknown;
  order_created_at?: unknown;
  product_type?: string;
  delivery_type?: string;
  delivery_time_slot?: string;
  selected_delivery_time_slots?: string[];
  customer_selected_delivery_time_slots?: string[];
  promised_delivery_date?: string;
  promised_delivery_time_label?: string;
  promised_delivery_label?: string;
  selected_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_windows?: DeliveryWindow[];
};

type DeliveryBooking = Record<string, any> & {
  id: string;
  subscription_order_id?: string;
  subscription_start_date?: string;
  subscription_end_date?: string;
  subscription_delivery_count?: number;
  subscription_schedule_label?: string;
  booking_kind?: "subscription" | "seller_booking";
  items?: DeliveryItem[];
  product_types?: string[];
  delivery_time_slots?: string[];
  selected_delivery_time_slots?: string[];
  customer_selected_delivery_time_slots?: string[];
  delivery_types?: string[];
  delivery_type?: string;
  promised_delivery_date?: string;
  promised_delivery_time_label?: string;
  promised_delivery_label?: string;
  selected_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_windows?: DeliveryWindow[];
  delivery_schedule_timezone?: string;
  delivery_status?: string;
  fulfillment_summary?: {
    product_types?: string[];
    delivery_time_slots?: string[];
    selected_delivery_time_slots?: string[];
    delivery_types?: string[];
    promised_delivery_date?: string;
    promised_delivery_time_label?: string;
    promised_delivery_label?: string;
    selected_delivery_time_label?: string;
    promised_delivery_start_at?: string;
    promised_delivery_end_at?: string;
  };
};

function title(value: unknown): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function cleanList(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(
      values
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    ),
  );
}

function bookingProductTypes(booking: DeliveryBooking): string[] {
  const values = cleanList(booking.product_types);
  if (values.length) return values;

  return cleanList(
    (booking.items || []).map((item) => item.product_type),
  );
}

function bookingDeliveryTimes(booking: DeliveryBooking): string[] {
  const selectedValues = cleanList(
    booking.customer_selected_delivery_time_slots ||
      booking.selected_delivery_time_slots ||
      booking.fulfillment_summary?.selected_delivery_time_slots,
  ).flatMap((value) =>
    value.toLowerCase() === "both"
      ? ["morning", "evening"]
      : [value.toLowerCase()],
  );
  if (selectedValues.length) return Array.from(new Set(selectedValues));

  const values = cleanList(
    booking.delivery_time_slots ||
      booking.fulfillment_summary?.delivery_time_slots,
  ).flatMap((value) =>
    value.toLowerCase() === "both" ? [] : [value.toLowerCase()],
  );
  if (values.length) return values;

  return Array.from(
    new Set(
      (booking.items || []).flatMap((item) => {
        const selected = cleanList(
          item.customer_selected_delivery_time_slots ||
            item.selected_delivery_time_slots,
        );
        if (selected.length) return selected.map((value) => value.toLowerCase());
        const fallback = String(item.delivery_time_slot || "").toLowerCase();
        if (!fallback) return [];
        return fallback === "both" ? [] : [fallback];
      }),
    ),
  );
}

function bookingDeliveryTypes(booking: DeliveryBooking): string[] {
  const values = cleanList(
    booking.delivery_types ||
      booking.fulfillment_summary?.delivery_types ||
      [booking.delivery_type].filter(Boolean),
  ).map((value) => value.toLowerCase());
  if (values.length) return values;

  return cleanList(
    (booking.items || []).map((item) => item.delivery_type),
  ).map((value) => value.toLowerCase());
}

function bookingHasInstantDelivery(booking: DeliveryBooking): boolean {
  return bookingDeliveryTypes(booking).includes("instant_delivery");
}

function instantDeliverySelectionLabel(booking: DeliveryBooking): string {
  const direct = String(
    booking.selected_delivery_time_label ||
      booking.fulfillment_summary?.selected_delivery_time_label ||
      "",
  ).trim();

  if (direct) return direct;

  const itemLabel = (booking.items || [])
    .map((item) => String(item.selected_delivery_time_label || "").trim())
    .find(Boolean);

  return itemLabel || "10 min - 30 min";
}

function deliveryTimeLabel(value: string): string {
  return value === "both" ? "Morning & Evening" : title(value);
}

function deliveryTypeLabel(value: string): string {
  if (value === "instant_delivery") return "Quick Delivery";
  if (value === "one_day_delivery") return "General Delivery";
  if (value === "subscription") return "Subscription";
  return title(value);
}

function formatDeliveryDate(value: unknown): string {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const dateOnly = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = dateOnly
    ? new Date(
        Number(dateOnly[1]),
        Number(dateOnly[2]) - 1,
        Number(dateOnly[3]),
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

function formatDeliveryClock(value: unknown): string {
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

function formatConfiguredClock(value: unknown): string {
  const match = String(value || "")
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return "";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${
    hour >= 12 ? "PM" : "AM"
  }`;
}

function deliveryWindowTime(window: DeliveryWindow): string {
  const exactStart = formatDeliveryClock(window.start_at);
  const exactEnd = formatDeliveryClock(window.end_at);

  if (exactStart || exactEnd) {
    return exactStart && exactEnd
      ? `${exactStart} – ${exactEnd}`
      : exactStart || exactEnd;
  }

  const savedLabel = String(window.time_label || "").trim();
  if (savedLabel) return savedLabel;

  const start = formatConfiguredClock(window.start_time);
  const end = formatConfiguredClock(window.end_time);
  return start && end ? `${start} – ${end}` : start || end;
}

function bookingDeliveryWindows(booking: DeliveryBooking): DeliveryWindow[] {
  const direct = Array.isArray(booking.promised_delivery_windows)
    ? booking.promised_delivery_windows.filter(Boolean)
    : [];
  const itemWindows = (booking.items || []).flatMap((item) =>
    Array.isArray(item.promised_delivery_windows)
      ? item.promised_delivery_windows.filter(Boolean)
      : [],
  );
  const windows = direct.length ? direct : itemWindows;

  if (windows.length) {
    const seen = new Set<string>();
    return windows.filter((window) => {
      const key = [
        window.slot,
        window.date,
        window.start_at || window.start_time,
        window.end_at || window.end_time,
      ].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const date =
    booking.promised_delivery_date ||
    booking.fulfillment_summary?.promised_delivery_date;
  const timeLabel =
    booking.promised_delivery_label ||
    booking.promised_delivery_time_label ||
    booking.fulfillment_summary?.promised_delivery_label ||
    booking.fulfillment_summary?.promised_delivery_time_label;
  const startAt =
    booking.promised_delivery_start_at ||
    booking.fulfillment_summary?.promised_delivery_start_at;
  const endAt =
    booking.promised_delivery_end_at ||
    booking.fulfillment_summary?.promised_delivery_end_at;

  return date || timeLabel || startAt || endAt
    ? [
        {
          date,
          time_label: timeLabel,
          start_at: startAt,
          end_at: endAt,
          timezone: booking.delivery_schedule_timezone || "Asia/Kolkata",
        },
      ]
    : [];
}

function deliveryEstimateLabel(window: DeliveryWindow): string {
  const date = formatDeliveryDate(window.date || window.start_at);
  const time = deliveryWindowTime(window);
  const rawSlot = String(window.slot || window.slot_key || "").toLowerCase();
  const slot =
    rawSlot && rawSlot !== "instant" ? deliveryTimeLabel(rawSlot) : "";
  return [slot, date, time ? `${time} IST` : ""].filter(Boolean).join(" · ");
}

/** Adapt a seller-owned subscription order for a combined, read-only list.
 * The detail link continues to use the existing subscription API and page.
 */
function subscriptionBookingRow(order: SellerSubscriptionOrder): DeliveryBooking {
  const record = order as SellerSubscriptionOrder & Record<string, unknown>;
  const firstUpcomingDate = (order.delivery_dates || []).find((value) =>
    value >= new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }),
  );
  return {
    id: `subscription:${order.id}`,
    subscription_order_id: order.id,
    booking_kind: "subscription",
    booking_number: order.booking_id || order.id,
    customer_name: order.customer?.name || "Customer",
    item_count: Number(order.quantity || 1),
    items: [{ name: order.item_name, product_type: "Subscription", quantity: order.quantity || 1 }],
    product_types: ["Subscription"],
    delivery_types: ["subscription"],
    payment_status: order.payment_status || "pending",
    payment_method: typeof record.payment_method === "string" ? record.payment_method : "",
    status: order.status || "scheduled",
    delivery_status: order.status || "scheduled",
    subscription_start_date: order.start_date,
    subscription_end_date: order.end_date,
    subscription_delivery_count: order.delivery_count,
    subscription_schedule_label: order.delivery_schedule_label,
    promised_delivery_date: firstUpcomingDate || order.start_date,
    created_at: typeof record.created_at === "string" ? record.created_at : order.start_date,
  };
}

export function SellerBookingsPage() {
  const [data, setData] = useState<CompleteBookingResponse | null>(null);
  const [subscriptionOrders, setSubscriptionOrders] = useState<SellerSubscriptionOrder[]>([]);
  const [subscriptionError, setSubscriptionError] = useState("");
  const [status, setStatus] = useState("all");
  const [productType, setProductType] = useState("all");
  const [deliveryTime, setDeliveryTime] =
    useState<DeliveryTimeFilter>("all");
  const [deliveryType, setDeliveryType] =
    useState<DeliveryTypeFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [respondingId, setRespondingId] = useState("");
  const [responseMessage, setResponseMessage] = useState("");

  async function respondToGeneral(orderId: string, decision: "accepted" | "rejected") {
    if (respondingId || !data?.csrf_token) return;
    const note = decision === "rejected" ? window.prompt("Reason for declining this General Delivery request?") : "";
    if (decision === "rejected" && (!note || !note.trim())) return;
    if (decision === "accepted" && !window.confirm("Accept this General Delivery request? The manager will assign a delivery person after your acceptance.")) return;
    setRespondingId(orderId); setError(""); setResponseMessage("");
    try {
      const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
      const response = await fetch(`${base}/react/api/seller/general-orders/${encodeURIComponent(orderId)}/decision`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": data.csrf_token },
        body: JSON.stringify({ decision, note: note || "" })
      });
      const result = await response.json();
      if (!response.ok || result.success === false) throw new Error(result.message || "Unable to respond to General Delivery request.");
      setResponseMessage(decision === "accepted" ? "Accepted. The order is now in the manager's rider-assignment queue." : "Request declined.");
      await load("all");
    } catch (cause) { setError(errorText(cause, "Unable to save response.")); }
    finally { setRespondingId(""); }
  }

  async function load(nextStatus = status) {
    setLoading(true);
    setError("");

    try {
      // Normal + manager-held seller orders are loaded by the seller API.
      // Subscriptions have their own seller-scoped API and detail route.
      const main = await loadSellerBookings(nextStatus);
      setData(main);
      try {
        const subscriptions = await loadSellerSubscriptionBookings("all");
        setSubscriptionOrders(subscriptions.orders || []);
        setSubscriptionError("");
      } catch (subscriptionError) {
        setSubscriptionOrders([]);
        if (isAuthenticationError(subscriptionError)) {
          window.location.assign("/");
          return;
        }
        setSubscriptionError(errorText(subscriptionError, "Unable to load subscription orders."));
      }
    } catch (requestError) {
      if (isAuthenticationError(requestError)) {
        window.location.assign("/");
        return;
      }
      setError(errorText(requestError, "Unable to load bookings."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load("all");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bookings = useMemo(() => {
    const sellerOrders = ((data?.bookings || []) as DeliveryBooking[]).filter((booking) => {
      const completed = ["completed", "delivered"].includes(String(booking.status || "").toLowerCase()) ||
        ["completed", "delivered"].includes(String(booking.delivery_status || "").toLowerCase());
      if (status === "completed") return completed;
      if (status === "cancelled") return String(booking.status || "").toLowerCase() === "cancelled";
      if (status === "all" || status === "active") {
        return !completed && !["cancelled", "rejected", "expired"].includes(String(booking.status || "").toLowerCase());
      }
      return true;
    });
    const subscriptions = subscriptionOrders
      .filter((order) => {
        const state = String(order.status || "").toLowerCase();
        if (status === "all") return !["completed", "cancelled", "expired"].includes(state);
        if (status === "active") return !["cancelled", "completed", "expired"].includes(state);
        if (status === "payment_waiting") return !["paid", "captured"].includes(String(order.payment_status || "").toLowerCase());
        return state === status;
      })
      .map(subscriptionBookingRow);
    return [...sellerOrders, ...subscriptions].sort((left, right) =>
      String(right.created_at || "").localeCompare(String(left.created_at || "")),
    );
  }, [data, subscriptionOrders, status]);

  const productTypeOptions = useMemo(
    () =>
      Array.from(
        new Set(
          bookings.flatMap((booking) => bookingProductTypes(booking)),
        ),
      ).sort((left, right) => left.localeCompare(right)),
    [bookings],
  );

  const visibleBookings = useMemo(
    () =>
      bookings.filter((booking) => {
        if (
          productType !== "all" &&
          !bookingProductTypes(booking).some(
            (value) => value.toLowerCase() === productType.toLowerCase(),
          )
        ) {
          return false;
        }

        if (deliveryTime !== "all") {
          const timeSlots = new Set(bookingDeliveryTimes(booking));
          const matchesTime =
            deliveryTime === "both"
              ? timeSlots.has("morning") && timeSlots.has("evening")
              : timeSlots.has(deliveryTime);

          if (!matchesTime) return false;
        }

        if (
          deliveryType !== "all" &&
          !bookingDeliveryTypes(booking).includes(deliveryType)
        ) {
          return false;
        }

        return true;
      }),
    [bookings, deliveryTime, deliveryType, productType],
  );

  function clearDeliveryFilters() {
    setProductType("all");
    setDeliveryTime("all");
    setDeliveryType("all");
  }

  const hasDeliveryFilters =
    productType !== "all" ||
    deliveryTime !== "all" ||
    deliveryType !== "all";

  return (
    <main className="fulfillment-page">
      <div className="fulfillment-container">
        <section className="fulfillment-heading">
          <div>
            <span className="fulfillment-eyebrow">Seller bookings</span>
            <h1>Bookings and Payments</h1>
            <p>
              Review assigned orders, product and delivery settings,
              customer payment status, and settlement details.
            </p>
          </div>
          <Link className="fulfillment-button secondary" to="/seller/bill-lookup">Bill Scan &amp; Customer History</Link>
          <Link
            className="fulfillment-button secondary"
            to="/seller/inventory"
          >
            Inventory
          </Link>
        </section>

        <section className="fulfillment-filter" aria-label="Booking filters">
          <label>
            <span>Status</span>
            <select
              value={status}
              onChange={(event) => {
                const next = event.target.value;
                setStatus(next);
                void load(next);
              }}
            >
              {(
                data?.allowed_filters || [
                  "all",
                  "completed",
                  "new",
                  "active",
                  "assigned",
                  "accepted",
                  "rejected",
                  "cancelled",
                ]
              ).map((filter) => (
                <option key={filter} value={filter}>
                  {filter === "all" ? "Ongoing (All Delivery Types)" : title(filter)}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Product type</span>
            <select
              value={productType}
              onChange={(event) => setProductType(event.target.value)}
            >
              <option value="all">All product types</option>
              {productTypeOptions.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label>
            <span>Delivery time</span>
            <select
              value={deliveryTime}
              onChange={(event) =>
                setDeliveryTime(event.target.value as DeliveryTimeFilter)
              }
            >
              <option value="all">All delivery times</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
              <option value="both">Morning & Evening (Both)</option>
            </select>
          </label>

          <label>
            <span>Delivery type</span>
            <select
              value={deliveryType}
              onChange={(event) =>
                setDeliveryType(event.target.value as DeliveryTypeFilter)
              }
            >
              <option value="all">All delivery types</option>
              <option value="instant_delivery">Quick Delivery</option>
              <option value="one_day_delivery">General Delivery</option>
              <option value="subscription">Subscription</option>
            </select>
          </label>

          {hasDeliveryFilters && (
            <button
              className="fulfillment-button secondary small"
              type="button"
              onClick={clearDeliveryFilters}
            >
              Clear Filters
            </button>
          )}
        </section>

        <p className="fulfillment-filter-count" aria-live="polite">
          Showing {visibleBookings.length} of {bookings.length} booking(s)
          {status === "all" && (
            <> · Quick {bookings.filter(bookingHasInstantDelivery).length}
              {" · "}General {bookings.filter((row) => bookingDeliveryTypes(row).includes("one_day_delivery")).length}
              {" · "}Subscriptions {bookings.filter((row) => Boolean(row.subscription_order_id)).length}
              {" · "}Nearby General awaiting manager {data?.nearby_general_requests?.length || 0}</>
          )}
        </p>

        {error && <div className="fulfillment-notice error">{error}</div>}
        {responseMessage && <div className="fulfillment-notice" role="status">{responseMessage}</div>}
        {subscriptionError && (
          <div className="fulfillment-notice error">
            Subscription bookings could not be loaded: {subscriptionError}
          </div>
        )}

        {!loading && status === "all" && (deliveryType === "all" || deliveryType === "one_day_delivery") && (
          <section className="fulfillment-list" aria-label="General Delivery awaiting manager assignment"
            style={{ marginTop: "16px", marginBottom: "22px" }}>
            <div className="fulfillment-card" style={{ padding: "20px" }}>
              <h2 style={{ marginTop: 0 }}>General Delivery requests – Seller response needed</h2>
              <p>Accept an eligible request to reserve your shop's stock. Only after seller acceptance will the Delivery Manager assign a free delivery person and time slot. Requests are claimed on a first-accepted basis.</p>
              {(data?.nearby_general_requests || []).length === 0 ? (
                <p>No nearby unassigned General Delivery requests currently match your shop's
                  location and inventory. Check with the Delivery Manager if an order is expected.
                </p>
              ) : (
                (data?.nearby_general_requests || []).map((request, index) => (
                  <article className="fulfillment-card booking-card"
                    key={`${request.order_number}-${index}`}
                    style={{ marginTop: "12px", padding: "16px" }}>
                    <div>
                      <span className="fulfillment-eyebrow">General Delivery · Seller acceptance pending</span>
                      <h3 style={{ margin: "6px 0" }}>{request.order_number}</h3>
                      <BookingOrderItems items={request.items} createdAt={(request as {created_at?: string}).created_at}/>
                      <p>Approx. {request.distance_km} km away
                        {request.estimated_delivery_date
                          ? ` · Expected ${formatDeliveryDate(request.estimated_delivery_date)}`
                          : ""}
                      </p>
                    </div>
                    <div className="booking-meta">
                      <span className="fulfillment-status">Awaiting seller response</span>
                      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                        <button type="button" className="fulfillment-button primary small"
                          disabled={Boolean(respondingId) || !request.seller_actions_allowed}
                          onClick={() => void respondToGeneral(request.id, "accepted")}> {respondingId === request.id ? "Saving…" : "Accept order"}</button>
                        <button type="button" className="fulfillment-button secondary small"
                          disabled={Boolean(respondingId) || !request.seller_actions_allowed}
                          onClick={() => void respondToGeneral(request.id, "rejected")}>Decline</button>
                      </div>
                    </div>
                  </article>
                ))
              )}
              {Number(data?.missing_general_booking_links || 0) > 0 && (
                <div className="fulfillment-notice error" style={{ marginTop: "12px" }}>
                  {data?.missing_general_booking_links} General Delivery order(s) reference your
                  seller account but have no active seller booking record. Ask the administrator
                  to review the historical assignment; the system will not silently create a
                  booking or change inventory.
                </div>
              )}
            </div>
          </section>
        )}

        {loading ? (
          <div className="fulfillment-loading">Loading bookings…</div>
        ) : (
          <section className="fulfillment-list">
            {visibleBookings.map((booking) => {
              const productTypes = bookingProductTypes(booking);
              const deliveryTimes = bookingDeliveryTimes(booking);
              const deliveryTypes = bookingDeliveryTypes(booking);
              const instantDelivery = bookingHasInstantDelivery(booking);
              const selectedDeliveryLabel = instantDelivery
                ? instantDeliverySelectionLabel(booking)
                : deliveryTimes.length
                  ? deliveryTimes
                      .map((value) => `✓ ${deliveryTimeLabel(value)}`)
                      .join(" · ")
                  : "Not selected";
              const deliveryEstimates = bookingDeliveryWindows(booking)
                .map(deliveryEstimateLabel)
                .filter(Boolean);

              if (booking.subscription_order_id) {
                return (
                  <article className="fulfillment-card booking-card" key={booking.id}>
                    <div>
                      <span className="fulfillment-eyebrow">Subscription · {booking.booking_number}</span>
                      <h2>{booking.customer_name}</h2>
                      <p>{booking.items?.[0]?.name || "Subscription items"} · Quantity {booking.item_count || 1}</p>
                      <BookingOrderItems items={booking.items} createdAt={booking.created_at} showPacking checklist={booking.packing_checklist}/>
                    <div className="booking-delivery-meta">
                        <span>{booking.subscription_schedule_label || "Recurring delivery"}</span>
                        <span>
                          Schedule: {formatDeliveryDate(booking.subscription_start_date)}
                          {booking.subscription_end_date ? ` – ${formatDeliveryDate(booking.subscription_end_date)}` : ""}
                        </span>
                        <span>{booking.subscription_delivery_count || 0} planned deliveries</span>
                      </div>
                    </div>
                    <div className="booking-meta">
                      <BookingLifecycleBadge status={booking.status} deliveryStatus={booking.delivery_status}/>
                      <span className="fulfillment-status">{title(booking.status)}</span>
                      <span>{title(booking.payment_status)}</span>
                      <Link className="fulfillment-button secondary small"
                        to={`/seller/subscription-bookings/${booking.subscription_order_id}`}>
                        View schedule
                      </Link>
                    </div>
                  </article>
                );
              }

              return (
                <article
                  className="fulfillment-card booking-card"
                  key={booking.id}
                >
                  <div>
                    <span className="fulfillment-eyebrow">
                      {booking.booking_number || booking.id} {(booking as unknown as {bulk_order?:boolean}).bulk_order && <small>· Dealer bulk</small>}
                    </span>
                    <h2>{booking.customer_name || "Customer order"}</h2>
                    <p>
                      {booking.item_count || 0} item(s) ·{" "}
                      {booking.payment_method || "—"}
                    </p>

                    <BookingOrderItems items={booking.items} createdAt={booking.created_at} showPacking checklist={booking.packing_checklist}/>
                    <OrderCancellationPanel recordId={booking.id} role="seller" status={booking.status} deliveryStatus={booking.delivery_status} initial={booking.order_cancellation} onChanged={()=>load(status)}/>
                    <div className="booking-delivery-meta">
                      <span>{productTypes.join(", ") || "Products"}</span>
                      <span aria-label="Customer selected delivery time">
                        Customer selected: {selectedDeliveryLabel}
                      </span>
                      <span>
                        {deliveryTypes.map(deliveryTypeLabel).join(", ") ||
                          "Delivery speed not recorded"}
                      </span>
                      {deliveryEstimates.slice(0, 2).map((estimate) => (
                        <span key={estimate}>
                          {instantDelivery
                            ? "Promised delivery"
                            : "Estimated delivery"}: {estimate}
                        </span>
                      ))}
                      {deliveryEstimates.length > 2 && (
                        <span>
                          +{deliveryEstimates.length - 2} more delivery
                          window(s)
                        </span>
                      )}
                      {!deliveryEstimates.length && (
                        <span>
                          {instantDelivery
                            ? "Promised delivery"
                            : "Estimated delivery"}: Schedule pending
                        </span>
                      )}
                      <span>
                        Delivery status: {title(
                          booking.delivery_status || "scheduled",
                        )}
                      </span>
                      {booking.status === "awaiting_manager" && (
                        <span>
                          Seller acceptance required. After accepting, the Delivery Manager will assign a rider. No dispatch until then.
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="booking-meta">
                    <span className="fulfillment-status">
                      {booking.status === "awaiting_manager"
                        ? "Awaiting seller acceptance"
                        : title(booking.status)}
                    </span>
                    <span>{title(booking.payment_status)}</span>
                    {booking.status === "awaiting_manager" ? (
                      <strong>Pending your response</strong>
                    ) : (
                      <strong>
                        {data?.currency_symbol || "₹"}
                        {Number(
                          booking.seller_payable_amount ?? booking.subtotal ?? 0,
                        ).toFixed(2)}
                      </strong>
                    )}
                    {booking.status === "awaiting_manager" && booking.parent_order_id && (
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="fulfillment-button primary small" type="button"
                          disabled={!!respondingId} onClick={() => void respondToGeneral(String(booking.parent_order_id), "accepted")}>Accept order</button>
                        <button className="fulfillment-button secondary small" type="button"
                          disabled={!!respondingId} onClick={() => void respondToGeneral(String(booking.parent_order_id), "rejected")}>Decline</button>
                      </div>
                    )}
                    <Link
                      className="fulfillment-button secondary small"
                      to={`/seller/bookings/${booking.id}`}
                    >
                      View
                    </Link>
                    <Link
                      className="fulfillment-button secondary small"
                      to={`/seller/bookings/${booking.id}#support`}
                    >
                      Raise Issue
                    </Link>
                  </div>
                </article>
              );
            })}

            {!visibleBookings.length && (
              <div className="fulfillment-empty">
                No bookings match the selected filters.
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
