import { useEffect, useState } from "react";
import "../styles/instant-delivery-dashboard.css";

const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export const INSTANT_DELIVERY_REFRESH_EVENT = "instant-delivery-availability-updated";

type InstantStatus = {
  success: boolean;
  message?: string;
  csrf_token?: string;
  instant_delivery_enabled?: boolean;
  availability_status?: string;
};

/** Separate from the existing Taking Orders toggle: opt-in only for instant rides. */
export function InstantDeliveryToggleButton({ takingOrders }: { takingOrders: boolean | null }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const res = await fetch(`${API_ROOT}/react/api/delivery/instant-availability`, { credentials: "include", cache: "no-store" });
        if (res.status === 404 || res.status === 405) throw new Error("Instant Delivery availability API is missing. Install the backend route fix and restart FastAPI.");
        const body = (await res.json()) as InstantStatus;
        if (!res.ok || !body.success) throw new Error(body.message || "Instant availability unavailable.");
        if (!mounted) return;
        setEnabled(body.instant_delivery_enabled === true);
        setCsrf(body.csrf_token || "");
      } catch (err) {
        if (mounted) setMessage(err instanceof Error ? err.message : "Unable to load Instant Delivery.");
      }
    };
    void load();
    const listener = () => { void load(); };
    window.addEventListener(INSTANT_DELIVERY_REFRESH_EVENT, listener);
    return () => { mounted = false; window.removeEventListener(INSTANT_DELIVERY_REFRESH_EVENT, listener); };
  }, []);

  async function toggle() {
    if (enabled === null || working) return;
    setWorking(true); setMessage("");
    try {
      const res = await fetch(`${API_ROOT}/react/api/delivery/instant-availability`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ enabled: !enabled }),
      });
      if (res.status === 404 || res.status === 405) throw new Error("Instant Delivery toggle API is unavailable (404/405). Install the backend route fix and restart FastAPI.");
      const body = (await res.json()) as InstantStatus;
      if (!res.ok || !body.success) throw new Error(body.message || "Unable to update Instant Delivery.");
      setEnabled(body.instant_delivery_enabled === true);
      window.dispatchEvent(new Event(INSTANT_DELIVERY_REFRESH_EVENT));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to update Instant Delivery.");
    } finally { setWorking(false); }
  }

  return (
    <div className="instant-toggle-wrap">
      <button type="button" className={`dashboard-button ${enabled ? "primary" : "secondary"}`}
        disabled={working || enabled === null} onClick={() => { void toggle(); }}
        aria-pressed={enabled === true} aria-label="Toggle Instant Delivery availability">
        {working ? "Updating Instant…" : enabled === null ? "Loading Instant Delivery…"
          : enabled ? "⚡ Instant Delivery · ON" : "⚡ Instant Delivery · OFF"}
      </button>
      {enabled && takingOrders === false && (
        <small className="instant-toggle-hint">Taking Orders is OFF. Turn it ON to receive instant requests.</small>
      )}
      {message && <small className="instant-toggle-error" role="alert">{message}</small>}
    </div>
  );
}
