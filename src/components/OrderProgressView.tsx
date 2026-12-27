import type { LiveOrderStatus } from "../hooks/useLiveOrderTracking";
import "../styles/order-progress.css";

const pipeline = [
  { key: "placed", label: "Placed" },
  { key: "preparing", label: "Seller accepted" },
  { key: "assigned", label: "Rider assigned" },
  { key: "picked_up", label: "Picked up" },
  { key: "out_for_delivery", label: "On the way" },
  { key: "delivered", label: "Delivered" },
];

const stageRank: Record<string, number> = {
  placed: 0, payment_pending: 0, awaiting_seller: 0,
  preparing: 1, assigned: 2, picked_up: 3,
  out_for_delivery: 4, arrived: 4,
  delivered: 5,
};

function formatTime(value?: string): string {
  if (!value) return "";
  const parsed = new Date(value);
  return Number.isNaN(parsed.valueOf()) ? "" : new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  }).format(parsed);
}

export function OrderStatusBadge({ current, fallback }: { current?: LiveOrderStatus; fallback?: string }) {
  const raw = current?.label || fallback?.replace(/_/g, " ") || "Status pending";
  const saved = String(fallback || "").toLowerCase().replace(/ /g,"_");
  const stage = ["cancelled","canceled","rejected"].includes(saved) ? "cancelled" : current?.stage || (["delivered","completed","collected"].includes(saved) ? "delivered" : "placed");
  return <span className={`order-live-status order-live-status-${stage.replace(/[^a-z_]/g, "")}`} role="status">
    {["cancelled","canceled","rejected"].includes(saved) ? "Cancelled" : ["delivered","completed","collected"].includes(saved) ? "Delivered" : raw}
  </span>;
}

export function OrderProgressView({ current, fallback, compact = false }: {
  current?: LiveOrderStatus; fallback?: string; compact?: boolean;
}) {
  const saved = String(fallback || "").toLowerCase().replace(/ /g,"_");
  const active = ["cancelled","canceled","rejected"].includes(saved) ? "cancelled" : current?.stage || "placed";
  const rank = stageRank[active] ?? -1;
  return <section className={`order-progress ${compact ? "order-progress-compact" : ""}`} aria-label="Live order progress">
    <header className="order-progress-heading">
      <strong>Delivery status</strong>
      <OrderStatusBadge current={current} fallback={fallback} />
    </header>
    {current ? <>
      {rank >= 0 && <ol className="order-progress-steps">
        {pipeline.map((step, index) => <li key={step.key} className={index <= rank ? "reached" : ""}>
          <span className="order-progress-dot" aria-hidden="true">{index < rank ? "✓" : index + 1}</span>
          <span>{step.label}</span>
        </li>)}
      </ol>}
      {current.stage === "partially_delivered" && <p>Part of this order is delivered. Remaining items are still being processed.</p>}
      {current.stage === "pending_confirmation" && <p>Delivery batch is completed; customer order confirmation is pending.</p>}
      {current.seller_booking_count ? <small>
        Seller bookings: {current.seller_booking_count} · Completed: {current.delivered_booking_count ?? 0}
      </small> : null}
      {!compact && current.milestones?.length ? <details className="order-progress-history">
        <summary>View recorded event times</summary>
        <ul>{current.milestones.map((event, idx) => <li key={`${event.label}-${event.at}-${idx}`}>
          {event.label}: {formatTime(event.at) || event.at}
        </li>)}</ul>
      </details> : null}
    </> : <p className="order-progress-fallback">Live delivery events are unavailable; showing the saved order status.</p>}
  </section>;
}
