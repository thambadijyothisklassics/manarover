import { BookingOrderGroups, type BookingDisplayOrder } from "./BookingOrderItems";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import "../styles/instant-delivery-dashboard.css";
import { INSTANT_DELIVERY_REFRESH_EVENT } from "./InstantDeliveryToggleButton";

const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const ACTIVE_STATES = new Set(["assigned", "accepted", "collecting", "collected", "out_for_delivery", "reached_location", "in_progress"]);
const COMPLETED_STATES = new Set(["completed", "delivered"]);

type Offer = {
  order_details?: BookingDisplayOrder[];
  id: string;
  order_reference: string;
  booking_count: number;
  pickup_distance_km?: number;
  estimated_route_km?: number;
  estimated_payout?: number;
  expires_at: string;
};
type InstantBatch = {
  order_details?: BookingDisplayOrder[];
  id: string;
  batch_number: string;
  booking_count: number;
  status: string;
  estimated_route_km?: number;
  payout_amount?: number;
  cod_collection_amount?: number;
  created_at?: string;
};
type OffersPayload = {
  success: boolean;
  message?: string;
  offers?: Offer[];
  my_instant_batches?: InstantBatch[];
  poll_interval_ms?: number;
  csrf_token?: string;
  instant_delivery_enabled?: boolean;
  availability_status?: string;
  batch_id?: string;
  on_active_ride?: boolean;
  active_ride?: { id: string; batch_number?: string; status: string } | null;
};

type Tab = "offers" | "active" | "completed";

/** Differentiate a missing backend route from an empty list of nearby offers. */
async function parseOfferResponse(response: Response, fallback: string): Promise<OffersPayload> {
  let data: OffersPayload | null = null;
  try { data = (await response.json()) as OffersPayload; } catch { /* The backend may return HTML for an unknown route. */ }
  if (response.status === 404) {
    throw new Error("Instant Delivery API is missing (404). Install the Quick Commerce Auto Dispatch backend and restart FastAPI.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error("Delivery-partner session expired or access denied. Sign in with your delivery account.");
  }
  if (!response.ok || !data?.success) {
    throw new Error(data?.message || `${fallback} (HTTP ${response.status})`);
  }
  return data;
}

/** Same component appears on the rider Dashboard and existing My Delivery Bookings page. */
export function QuickDeliveryOffersPanel({ dashboard = false }: { dashboard?: boolean }) {
  const navigate = useNavigate();
  const [offers, setOffers] = useState<Offer[]>([]);
  const [batches, setBatches] = useState<InstantBatch[]>([]);
  const [activeRide, setActiveRide] = useState<{ id: string; batch_number?: string; status: string } | null>(null);
  const [onRide, setOnRide] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [takingOrders, setTakingOrders] = useState(true);
  const [csrf, setCsrf] = useState("");
  const [ready, setReady] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [updatingToggle, setUpdatingToggle] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("offers");
  const knownOrders = useRef(new Set<string>());
  const isMounted = useRef(false);
  const lastRequest = useRef<Promise<void> | null>(null);
  const actionCounter = useRef(0);
  const togglePending = useRef(false);
  const previouslyOnRide = useRef(false);

  const refresh = useCallback(async () => {
    // Avoid out-of-order refresh responses while accept/decline is in progress.
    if (togglePending.current) return;
    if (lastRequest.current) return lastRequest.current;
    const actionAtStart = actionCounter.current;
    const task = (async () => {
      try {
        const res = await fetch(`${API_ROOT}/react/api/delivery/quick-offers`, {
          credentials: "include", cache: "no-store",
        });
        const body = await parseOfferResponse(res, "Instant deliveries cannot be loaded");
        if (!isMounted.current || actionAtStart !== actionCounter.current) return;
        const currentBatches = body.my_instant_batches || [];
        const riding = body.on_active_ride === true || currentBatches.some((batch) => ACTIVE_STATES.has(batch.status));
        const received = riding ? [] : (body.offers || []);
        if (riding && !previouslyOnRide.current) setTab((current) => current === "completed" ? current : "active");
        if (!riding && previouslyOnRide.current) setTab((current) => current === "active" ? "offers" : current);
        previouslyOnRide.current = riding;
        setOnRide(riding);
        setActiveRide(body.active_ride || null);
        const newlySeen = received.filter((offer) => !knownOrders.current.has(offer.order_reference));
        received.forEach((offer) => knownOrders.current.add(offer.order_reference));
        setOffers(received);
        setBatches(currentBatches);
        if (typeof body.instant_delivery_enabled !== "boolean") throw new Error("Backend quick-offers response is missing Instant Delivery status. Update the backend.");
        setEnabled(body.instant_delivery_enabled);
        setTakingOrders(!["offline", "unavailable", "suspended"].includes(body.availability_status || "available"));
        if (body.csrf_token) setCsrf(body.csrf_token);
        setReady(true);
        setError("");
        if (newlySeen.length && body.instant_delivery_enabled === true &&
            typeof Notification !== "undefined" && Notification.permission === "granted") {
          try {
            const notification = new Notification("⚡ Nearby Instant Delivery", {
              body: `${newlySeen.length} new request${newlySeen.length === 1 ? "" : "s"} — first eligible rider to accept gets the booking.`,
              tag: "instant-delivery-new-order",
            });
            notification.onclick = () => { window.focus(); setTab("offers"); };
          } catch { /* Browser notifications are best-effort; cards remain available. */ }
        }
      } catch (err) {
        if (isMounted.current && actionAtStart === actionCounter.current) {
          setError(err instanceof Error ? err.message : "Network error"); setReady(true);
          setOffers([]); // Never display stale offers when availability cannot be checked.
        }
      }
    })();
    lastRequest.current = task;
    try { await task; } finally { if (lastRequest.current === task) lastRequest.current = null; }
  }, []);

  useEffect(() => {
    isMounted.current = true;
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 6000);
    const handleToggle = () => { void refresh(); };
    const handleVisible = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener(INSTANT_DELIVERY_REFRESH_EVENT, handleToggle);
    document.addEventListener("visibilitychange", handleVisible);
    return () => {
      isMounted.current = false;
      window.clearInterval(timer);
      window.removeEventListener(INSTANT_DELIVERY_REFRESH_EVENT, handleToggle);
      document.removeEventListener("visibilitychange", handleVisible);
    };
  }, [refresh]);

  async function toggle() {
    if (togglePending.current || !csrf) return;
    togglePending.current = true;
    actionCounter.current += 1;
    setUpdatingToggle(true); setNotice(""); setError("");
    try {
      const res = await fetch(`${API_ROOT}/react/api/delivery/instant-availability`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ enabled: !enabled }),
      });
      if (res.status === 404 || res.status === 405) throw new Error("Instant Delivery preference endpoint is not registered. Install the delivery backend route fix and restart FastAPI.");
      const data = await parseOfferResponse(res, "Could not change Instant Delivery status");
      setEnabled(data.instant_delivery_enabled === true);
      setNotice(data.message || "Preference saved.");
      window.dispatchEvent(new Event(INSTANT_DELIVERY_REFRESH_EVENT));
    } catch (err) { setError(err instanceof Error ? err.message : "Could not save preference."); }
    finally {
      togglePending.current = false;
      setUpdatingToggle(false);
      await lastRequest.current;
      await refresh();
    }
  }

  async function respond(offer: Offer, action: "accept" | "decline") {
    if (busyId) return;
    actionCounter.current += 1; // Invalidate any in-flight poll before responding.
    setBusyId(offer.id); setNotice(""); setError("");
    try {
      const res = await fetch(`${API_ROOT}/react/api/delivery/quick-offers/${encodeURIComponent(offer.id)}/${action}`, {
        method: "POST", credentials: "include", headers: { "X-CSRF-Token": csrf },
      });
      const body = await parseOfferResponse(res, "Another rider may have accepted this request");
      if (action === "accept" && body.batch_id) {
        setOffers([]);
        setOnRide(true);
        previouslyOnRide.current = true;
        setActiveRide({ id: body.batch_id, status: "assigned" });
        setTab("active");
        setNotice("Ride accepted. Complete it before receiving another Instant Delivery order.");
        window.dispatchEvent(new Event("delivery-batch-updated"));
        navigate(`/delivery/batches/${encodeURIComponent(body.batch_id)}`);
      } else if (action === "decline") {
        setOffers((previous) => previous.filter((item) => item.id !== offer.id));
        setNotice("Offer declined. Other nearby riders can still accept it.");
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Offer is no longer available.");
      await refresh();
    } finally { setBusyId(""); }
  }

  const active = batches.filter((batch) => ACTIVE_STATES.has(batch.status));
  const completed = batches.filter((batch) => COMPLETED_STATES.has(batch.status));
  const displayed = tab === "active" ? active : completed;
  const canReceive = enabled && takingOrders && !onRide;

  return (
    <section className={`instant-panel ${dashboard ? "instant-panel-dashboard" : ""}`} aria-label="Instant Delivery requests">
      <div className="instant-panel-heading">
        <div>
          <span className="instant-eyebrow">⚡ LIVE INSTANT DELIVERIES</span>
          <h2>Nearby Instant Delivery Requests</h2>
          <p>Eligible riders near the pickup receive the same offer. The first valid acceptance wins the booking.</p>
        </div>
        <div className="instant-panel-controls">
          {!dashboard && (
            <button type="button" disabled={!ready || updatingToggle || !csrf}
              className={`instant-toggle-control ${enabled ? "enabled" : "disabled"}`}
              onClick={() => { void toggle(); }} aria-pressed={enabled}>
              {updatingToggle ? "Updating…" : enabled ? "● Instant Delivery ON" : "○ Instant Delivery OFF"}
            </button>
          )}
          {typeof Notification !== "undefined" && Notification.permission === "default" && (
            <button type="button" className="instant-secondary-button"
              onClick={() => { void Notification.requestPermission(); }}>Enable alerts</button>
          )}
          <button type="button" className="instant-secondary-button" onClick={() => { void refresh(); }}>Refresh</button>
        </div>
      </div>

      <div className="instant-summary">
        <span><strong>{onRide ? 0 : offers.length}</strong> available nearby</span>
        <span><strong>{active.length}</strong> my active rides</span>
        <span><strong>{completed.length}</strong> completed</span>
        <span className={`instant-live-state ${canReceive ? "on" : "off"}`}>
          {onRide ? "● Busy · Ride in progress" : canReceive ? "● Receiving offers" : "○ Not receiving offers"}
        </span>
      </div>
      {enabled && !takingOrders && (
        <p className="instant-info">Taking Orders is OFF. Turn it ON on your profile to receive Instant Delivery offers.</p>
      )}
      {!enabled && <p className="instant-info">Turn Instant Delivery ON to start receiving nearby requests.</p>}
      {onRide && <div className="instant-info" role="status">
        <strong>🛵 Active delivery — new requests paused.</strong>{" "}
        Complete your assigned ride before accepting another Quick Commerce booking.
        {activeRide?.id && <>{" "}<Link to={`/delivery/batches/${encodeURIComponent(activeRide.id)}`}>Open current ride{activeRide.batch_number ? ` ${activeRide.batch_number}` : ""}</Link></>}
      </div>}
      {notice && <p className="instant-notice" role="status">{notice}</p>}
      {error && <p className="instant-error" role="alert">{error}</p>}

      <div className="instant-tabs" role="group" aria-label="Instant delivery list filter">
        {!onRide && <button type="button" className={tab === "offers" ? "selected" : ""} onClick={() => setTab("offers")}>Available offers ({offers.length})</button>}
        <button type="button" className={tab === "active" ? "selected" : ""} onClick={() => setTab("active")}>My active ({active.length})</button>
        <button type="button" className={tab === "completed" ? "selected" : ""} onClick={() => setTab("completed")}>Completed ({completed.length})</button>
      </div>

      {!ready && <p className="instant-empty">Loading nearby deliveries…</p>}
      {ready && !onRide && tab === "offers" && (
        <div className="instant-offers-grid">
          {!offers.length && !error && <div className="instant-empty">No Instant Delivery offers for your current location and availability. New requests are checked every 6 seconds while this page is open.</div>}
          {offers.map((offer) => (
            <article className="instant-offer-card" key={offer.id}>
              <div className="instant-offer-title"><strong>Instant Order {offer.order_reference.slice(-15)}</strong><span className="instant-offer-badge">Nearby</span></div>
              <div className="instant-offer-metrics">
                <span>📍 {typeof offer.pickup_distance_km === "number" ? offer.pickup_distance_km.toFixed(2) : "—"} km to pickup</span>
                <span>🛵 {typeof offer.estimated_route_km === "number" ? offer.estimated_route_km.toFixed(2) : "—"} km estimated route</span>
                {typeof offer.estimated_payout === "number" && <span>₹{offer.estimated_payout.toFixed(2)} estimated payout</span>}
                <span>{offer.booking_count} pickup{offer.booking_count === 1 ? "" : "s"}</span>
              </div>
              <BookingOrderGroups orders={offer.order_details}/>
              <p className="instant-offer-expires">Offer expires {new Date(offer.expires_at).toLocaleTimeString("en-IN")}. Assignment is first-come, first-served.</p>
              <div className="instant-offer-actions">
                <button type="button" disabled={!!busyId || updatingToggle || !enabled || !takingOrders} className="instant-primary-button"
                  onClick={() => { void respond(offer, "accept"); }}>{busyId === offer.id ? "Processing…" : "Accept delivery"}</button>
                <button type="button" disabled={!!busyId} className="instant-secondary-button"
                  onClick={() => { void respond(offer, "decline"); }}>Decline</button>
              </div>
            </article>
          ))}
        </div>
      )}
      {ready && (tab !== "offers" || onRide) && (
        <div className="instant-offers-grid">
          {!displayed.length && <div className="instant-empty">{onRide ? "You have an active assigned delivery. Open it above to continue." : `No ${tab === "active" ? "active" : "completed"} Instant Delivery bookings.`}</div>}
          {displayed.map((batch) => (
            <article key={batch.id} className="instant-offer-card">
              <div className="instant-offer-title"><strong>{batch.batch_number || batch.id.slice(-12)}</strong><span className="instant-offer-badge">{batch.status.replaceAll("_", " ")}</span></div>
              <div className="instant-offer-metrics">
                <span>{batch.booking_count} pickup{batch.booking_count === 1 ? "" : "s"}</span>
                <span>₹{Number(batch.payout_amount || 0).toFixed(2)} payout</span>
                <span>₹{Number(batch.cod_collection_amount || 0).toFixed(2)} COD</span>
              </div>
              <BookingOrderGroups orders={batch.order_details}/>
              <Link to={`/delivery/batches/${encodeURIComponent(batch.id)}`} className="instant-details-link">View delivery booking</Link>
            </article>
          ))}
        </div>
      )}
      <p className="instant-footnote">Requests are only sent to approved, available nearby riders. The server rechecks availability before assigning; closed mobile-app push notifications require separate FCM/APNs setup.</p>
    </section>
  );
}
