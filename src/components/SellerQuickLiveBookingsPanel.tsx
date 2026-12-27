import { OrderCancellationPanel } from "./OrderCancellationPanel";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  loadSellerBookings,
  submitSellerBookingDecision,
  type BookingResponse,
} from "../services/nearbyFulfillmentApi";
import {
  loadMyOrderAvailability,
  saveMyOrderAvailability,
} from "../services/settlementEarningsApi";
import "../styles/seller-live-bookings.css";

/**
 * Seller Live Bookings uses the *existing* assigned-to-this-seller Quick Buy
 * booking API. It does not expose unassigned/customer orders or create a
 * competing seller allocation system. Accepting a Quick seller booking causes
 * the existing backend to fan out the delivery offer to eligible nearby riders.
 */
import { BookingOrderItems } from "./BookingOrderItems";
import { OrderPackingButton, hasPackedChecklist, saveBookingPacking } from "./OrderPackingButton";

type QuickSellerBooking = Record<string, any> & {
  id: string;
  status?: string;
  delivery_status?: string;
  seller_actions_allowed?: boolean;
  delivery_types?: string[];
  items?: Record<string, any>[];
  parent_order_number?: string;
  order_number?: string;
  payment_method?: string;
  payment_status?: string;
};

type LiveTab = "live" | "new" | "accepted" | "on_delivery" | "completed";
const QUICK_TYPES = new Set(["instant_delivery", "quick_delivery", "quick"]);
const TERMINAL = new Set(["completed", "delivered", "cancelled", "rejected", "replaced"]);
const POLL_MS = 6000;

function cleaned(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

export function isSellerQuickBooking(booking: QuickSellerBooking): boolean {
  const rawTypes = Array.isArray(booking.delivery_types) && booking.delivery_types.length
    ? booking.delivery_types
    : Array.isArray(booking.fulfillment_summary?.delivery_types) && booking.fulfillment_summary.delivery_types.length
      ? booking.fulfillment_summary.delivery_types
      : booking.delivery_type
        ? [booking.delivery_type]
        : (booking.items || []).map((item) => item.delivery_type);
  const types = rawTypes.map(cleaned).filter(Boolean);
  return types.length > 0 && types.every((value: string) => QUICK_TYPES.has(value));
}

function paymentIsEligible(booking: QuickSellerBooking): boolean {
  const method = cleaned(booking.payment_method);
  // COD acceptance is allowed. An online payment must be verified first.
  return !["razorpay", "online", "upi", "card"].includes(method)
    || ["paid", "captured", "success", "completed"].includes(cleaned(booking.payment_status));
}

function isIncoming(booking: QuickSellerBooking): boolean {
  return isSellerQuickBooking(booking)
    && cleaned(booking.status) === "assigned"
    && booking.seller_actions_allowed !== false
    && !booking.delivery_batch_id
    && !hasRiderAssignment(booking)
    && !["completed", "delivered", "out_for_delivery"].includes(cleaned(booking.delivery_status));
}

function hasRiderAssignment(booking: QuickSellerBooking): boolean {
  const assignment = booking.delivery_assignment || {};
  return Boolean(booking.delivery_batch_id || assignment.delivery_batch_id ||
    ["assigned", "accepted", "collecting", "collected", "picked_up", "out_for_delivery", "in_progress", "reached_location"].includes(cleaned(booking.delivery_status)) ||
    ["assigned", "accepted", "in_progress"].includes(cleaned(assignment.status)));
}

function isAcceptedInProgress(booking: QuickSellerBooking): boolean {
  return isSellerQuickBooking(booking)
    && ["accepted", "preparing", "ready_for_pickup"].includes(cleaned(booking.status))
    && !TERMINAL.has(cleaned(booking.delivery_status))
    && !booking.delivered_at && !hasRiderAssignment(booking);
}

function isWithRider(booking: QuickSellerBooking): boolean {
  return isSellerQuickBooking(booking)
    && ["accepted", "preparing", "ready_for_pickup", "assigned", "in_progress"].includes(cleaned(booking.status))
    && !TERMINAL.has(cleaned(booking.delivery_status))
    && !booking.delivered_at && hasRiderAssignment(booking);
}

function bookingLabel(booking: QuickSellerBooking): string {
  return String(booking.booking_number || booking.number || booking.id || "Order");
}

export function SellerQuickLiveBookingsPanel({ dashboard = false }: { dashboard?: boolean }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState("");
  const [offers, setOffers] = useState<QuickSellerBooking[]>([]);
  const [accepted, setAccepted] = useState<QuickSellerBooking[]>([]);
  const [onDelivery, setOnDelivery] = useState<QuickSellerBooking[]>([]);
  const [completed, setCompleted] = useState<QuickSellerBooking[]>([]);
  const [fineAmount, setFineAmount] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const [toggleBusy, setToggleBusy] = useState(false);
  const [rejectId, setRejectId] = useState("");
  const [reason, setReason] = useState("");
  const [fineAcknowledged, setFineAcknowledged] = useState(false);
  const [tab, setTab] = useState<LiveTab>(dashboard ? "new" : "live");
  const [loading, setLoading] = useState(true);
  const live = useRef(false);
  const pending = useRef(false);
  const seen = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    try {
      // Refresh availability before requesting orders. An OFF account never
      // fetches/display new offers, even after another tab changes the switch.
      const availability = await loadMyOrderAvailability();
      if (!live.current) return;
      if (availability.role !== "seller" || !availability.seller_channels) {
        setEnabled(false);
        setError("This page is available to approved sellers only.");
        setOffers([]);
        setAccepted([]);
        setOnDelivery([]); setCompleted([]);
        return;
      }
      const nowEnabled = availability.seller_channels.instant_delivery === true;
      setEnabled(nowEnabled);
      if (availability.csrf_token) setCsrf(availability.csrf_token);
      // Turning off new requests must not hide existing work or history.
      const response: BookingResponse = await loadSellerBookings("all");
      if (!live.current) return;
      const bookings = ((response.bookings || []) as QuickSellerBooking[]).filter(b => !b.offline_shop_order);
      const incoming = (nowEnabled ? bookings.filter(isIncoming) : []).sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")));
      const myAccepted = bookings.filter(isAcceptedInProgress).sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")));
      const riderAssigned = bookings.filter(isWithRider).sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || "")));
      const newEntries = incoming.filter((booking) => !seen.current.has(booking.id));
      incoming.forEach((booking) => seen.current.add(booking.id));
      setOffers(incoming);
      setAccepted(myAccepted);
      setOnDelivery(riderAssigned);
      setCompleted(bookings.filter(b => isSellerQuickBooking(b) && (TERMINAL.has(cleaned(b.status)) || TERMINAL.has(cleaned(b.delivery_status)) || !!b.delivered_at)).sort((a,b) => String(b.created_at || "").localeCompare(String(a.created_at || ""))));
      setFineAmount(Number(response.rejection_fine_default_amount || 0));
      if (response.csrf_token) setCsrf(response.csrf_token);
      setError("");
      if (newEntries.length && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const notification = new Notification("⚡ New seller Quick Commerce booking", {
            body: `${newEntries.length} new booking${newEntries.length === 1 ? "" : "s"} ready for your shop's response.`,
            tag: "seller-quick-live-booking",
          });
          notification.onclick = () => { window.focus(); setTab("new"); };
        } catch { /* Notifications are best-effort; the page is always usable. */ }
      }
    } catch (cause) {
      if (live.current) {
        setError(cause instanceof Error ? cause.message : "Unable to load seller live bookings.");
        // Never continue showing old offers after a failed permission check.
        setOffers([]);
      }
    } finally {
      if (live.current) setLoading(false);
      pending.current = false;
    }
  }, []);

  useEffect(() => {
    live.current = true;
    void refresh();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = window.setInterval(() => { if (!busyId && !toggleBusy) void refresh(); }, POLL_MS);
    const handleAvailability = () => { void refresh(); };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("seller-quick-availability-changed", handleAvailability);
    window.addEventListener("seller-booking-updated", handleAvailability);
    return () => {
      live.current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("seller-quick-availability-changed", handleAvailability);
      window.removeEventListener("seller-booking-updated", handleAvailability);
    };
  }, [refresh, busyId, toggleBusy]);

  async function toggleQuick() {
    if (toggleBusy || !csrf || enabled === null) return;
    setToggleBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await saveMyOrderAvailability(!enabled, csrf, "instant_delivery");
      const next = result.seller_channels?.instant_delivery ?? result.available;
      setEnabled(next);
      if (result.csrf_token) setCsrf(result.csrf_token);
      setNotice(result.message || (next ? "Quick Delivery enabled." : "Quick Delivery disabled."));
      if (!next) setOffers([]);
      window.dispatchEvent(new Event("seller-quick-availability-changed"));
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update Quick Delivery.");
    } finally { setToggleBusy(false); }
  }

  async function respond(booking: QuickSellerBooking, decision: "accepted" | "rejected") {
    if (busyId || !enabled || !csrf || !paymentIsEligible(booking)) return;
    if (decision === "rejected" && (!reason.trim() || !fineAcknowledged)) {
      setError("Provide a rejection reason and acknowledge the seller rejection policy.");
      return;
    }
    setBusyId(booking.id);
    setNotice("");
    setError("");
    try {
      // Server locks the booking, prevents double seller responses and
      // refreshes nearby rider Quick offers when a seller accepts.
      const result = await submitSellerBookingDecision(booking.id, csrf, {
        decision,
        ...(decision === "rejected" ? {
          rejection_reason: reason.trim(), fine_acknowledged: true,
        } : {}),
      });
      if (result.csrf_token) setCsrf(result.csrf_token);
      setNotice(decision === "accepted"
        ? "Booking accepted. Nearby eligible delivery partners can now receive the Quick Commerce offer."
        : "Booking rejected. The order will follow the existing reassignment/review process.");
      setOffers((previous) => previous.filter((row) => row.id !== booking.id));
      setRejectId(""); setReason(""); setFineAcknowledged(false);
      window.dispatchEvent(new Event("seller-booking-updated"));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Booking response could not be saved.");
    } finally {
      setBusyId("");
      void refresh();
    }
  }

  if (dashboard && enabled === false && !loading) {
    return dashboard ? null : (
      <section className="seller-quick-live seller-quick-disabled">
        <p className="seller-quick-eyebrow">⚡ SELLER LIVE BOOKINGS</p>
        <h2>Quick Delivery is OFF</h2>
        <p>Live seller Quick Commerce requests are hidden while your Quick Delivery channel is off. Enable it to view new requests.</p>
        <button className="seller-quick-action primary" type="button" disabled={toggleBusy || !csrf}
          onClick={() => { void toggleQuick(); }}>{toggleBusy ? "Updating…" : "Turn Quick Delivery ON"}</button>
        <Link to="/seller/dashboard" className="seller-quick-action light">Back to Seller Dashboard</Link>
        {error && <p role="alert" className="seller-quick-error">{error}</p>}
      </section>
    );
  }

  if (!dashboard && enabled === null && loading) {
    return <section className="seller-quick-live"><p>Checking Quick Delivery availability…</p></section>;
  }

  const visible = tab === "live" ? [...offers, ...accepted, ...onDelivery].sort((a,b) => String(a.created_at || "").localeCompare(String(b.created_at || ""))) : tab === "new" ? offers : tab === "accepted" ? accepted : tab === "completed" ? completed : onDelivery;
  return (
    <section className={`seller-quick-live${dashboard ? " seller-quick-dashboard" : ""}`} aria-label="Seller Quick Commerce live bookings">
      <div className="seller-quick-header">
        <div>
          <p className="seller-quick-eyebrow">⚡ QUICK BUY · SELLER</p>
          <h2>Live Quick Commerce Bookings</h2>
          <p>Respond to Quick Commerce orders assigned to your Store. Once accepted, an automatic nearby-rider offer is created—no delivery manager required.</p>
        </div>
        <div className="seller-quick-actions">
          {!dashboard && <button type="button" className={`seller-quick-action ${enabled ? "primary" : "light"}`}
            disabled={toggleBusy || !csrf} onClick={() => { void toggleQuick(); }}>
            {toggleBusy ? "Updating…" : enabled ? "Quick Delivery · ON" : "Quick Delivery · OFF"}
          </button>}
          {dashboard && <Link to="/seller/live-bookings" className="seller-quick-action primary">Open Live Bookings</Link>}
          {typeof Notification !== "undefined" && Notification.permission === "default" &&
            <button type="button" className="seller-quick-action light" onClick={() => { void Notification.requestPermission(); }}>Enable alerts</button>}
          <button type="button" className="seller-quick-action light" onClick={() => { void refresh(); }}>Refresh</button>
        </div>
      </div>
      <div className="seller-quick-summary">
        <span><strong>{offers.length}</strong> New requests</span>
        <span><strong>{accepted.length}</strong> Awaiting rider</span>
        <span><strong>{onDelivery.length}</strong> With rider</span>
        <span className="seller-quick-on">● Quick Delivery {enabled ? "ON" : "OFF"}</span>
      </div>
      {notice && <p className="seller-quick-notice" role="status">{notice}</p>}
      {error && <p className="seller-quick-error" role="alert">{error}</p>}
      <div className="seller-quick-tabs" role="group" aria-label="Quick Commerce booking status">
        <button className={tab === "live" ? "selected" : ""} type="button" onClick={() => setTab("live")}>Live bookings ({offers.length + accepted.length + onDelivery.length})</button>
        <button className={tab === "new" ? "selected" : ""} type="button" onClick={() => setTab("new")}>New ({offers.length})</button>
        <button className={tab === "accepted" ? "selected" : ""} type="button" onClick={() => setTab("accepted")}>Awaiting rider ({accepted.length})</button>
        <button className={tab === "on_delivery" ? "selected" : ""} type="button" onClick={() => setTab("on_delivery")}>On delivery ({onDelivery.length})</button>
        <button className={tab === "completed" ? "selected" : ""} type="button" onClick={() => setTab("completed")}>Completed / closed ({completed.length})</button>
      </div>
      {loading ? <p>Loading live Quick Commerce bookings…</p> : (
        <div className="seller-quick-grid">
          {!visible.length && !error && <div className="seller-quick-empty">
            {tab === "completed" ? "No completed or closed Quick Commerce bookings." : "No bookings in this filter. New requests are checked every 6 seconds while Quick Delivery is ON."}
          </div>}
          {visible.slice(0, dashboard ? 4 : undefined).map((booking) => (
            <article className="seller-quick-card" key={booking.id}>
              <div className="seller-quick-card-title">
                <strong>{bookingLabel(booking)}</strong>
                <span className="seller-quick-tag">{isIncoming(booking) ? "Needs seller response" : isAcceptedInProgress(booking) ? "Awaiting rider" : isWithRider(booking) ? "Rider assigned" : String(booking.delivery_status || booking.status || "Closed").replaceAll("_", " ")}</span>
              </div>
              <BookingOrderItems items={booking.items} createdAt={booking.created_at} showPacking checklist={booking.packing_checklist}/>
              <OrderCancellationPanel recordId={booking.id} role="seller" status={booking.status} deliveryStatus={booking.delivery_status} initial={booking.order_cancellation} onChanged={refresh}/>
              <div className="seller-quick-meta">
                <span>Payment: <b>{String(booking.payment_method || "COD").replaceAll("_", " ")}</b></span>
                <span>Status: <b>{String(booking.payment_status || "pending").replaceAll("_", " ")}</b></span>
                {typeof booking.seller_settlement_amount === "number" && <span>Seller amount: <b>₹{booking.seller_settlement_amount.toFixed(2)}</b></span>}
              </div>
              {isIncoming(booking) && !paymentIsEligible(booking) && <p className="seller-quick-warning">Payment verification is pending. Acceptance is disabled until payment succeeds.</p>}
              <div className="seller-quick-card-actions">
                {isIncoming(booking) && <>
                  <button type="button" className="seller-quick-action primary"
                    disabled={!!busyId || !enabled || !csrf || !paymentIsEligible(booking)}
                    onClick={() => { void respond(booking, "accepted"); }}>
                    {busyId === booking.id ? "Saving…" : "Accept booking"}
                  </button>
                  <button type="button" className="seller-quick-action light" disabled={!!busyId}
                    onClick={() => { setRejectId((v) => v === booking.id ? "" : booking.id); setReason(""); setFineAcknowledged(false); }}>
                    Reject
                  </button>
                </>}
                <OrderPackingButton label={bookingLabel(booking)} items={booking.items} createdAt={booking.created_at} packed={hasPackedChecklist(booking)} onPack={booking.order_cancellation?.request_status !== "requested" && (isAcceptedInProgress(booking) || isWithRider(booking)) && ["accepted", "preparing", "ready_for_pickup"].includes(cleaned(booking.status)) && !["collected", "picked_up", "out_for_delivery", "reached_location"].includes(cleaned(booking.delivery_status)) && paymentIsEligible(booking) ? async lines => { await saveBookingPacking(booking.id, csrf, lines); await refresh(); } : undefined}/>
                <Link className="seller-quick-action light" to={`/seller/bookings/${encodeURIComponent(booking.id)}`}>View details</Link>
              </div>
              {isIncoming(booking) && rejectId === booking.id && <div className="seller-quick-reject">
                <label htmlFor={`quick-rejection-${booking.id}`}>Reason for rejecting this assigned booking</label>
                <textarea id={`quick-rejection-${booking.id}`} rows={2} value={reason} onChange={(event) => setReason(event.target.value)}
                  placeholder="Enter a reason (required)" />
                <label className="seller-quick-check"><input type="checkbox" checked={fineAcknowledged}
                  onChange={(event) => setFineAcknowledged(event.target.checked)} />
                  I understand the seller rejection policy{fineAmount > 0 ? ` and potential ₹${fineAmount.toFixed(2)} fine` : ""}.</label>
                <button type="button" className="seller-quick-action danger" disabled={!!busyId || !reason.trim() || !fineAcknowledged}
                  onClick={() => { void respond(booking, "rejected"); }}>Confirm rejection</button>
              </div>}
            </article>
          ))}
        </div>
      )}
      {dashboard && offers.length > 4 && <div className="seller-quick-more"><Link to="/seller/live-bookings">See all {offers.length} requests</Link></div>}
      <p className="seller-quick-footnote">New shows only requests still requiring this seller's response. Once a rider accepts, that order moves from Awaiting rider to On delivery. Unrelated new customer orders remain visible to the shop. Riders with an active ride receive no further offers until completion. Notifications require the page to remain open.</p>
    </section>
  );
}
