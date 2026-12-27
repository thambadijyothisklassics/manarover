import { useState } from "react";
import "../styles/booking-order-items.css";
export type BookingDisplayItem = { item_id?: unknown; id?: unknown; name?: unknown; item_name?: unknown; quantity?: unknown; image_url?: unknown; thumbnail_url?: unknown; order_created_at?: unknown };
export type BookingDisplayOrder = { id?: string; order_number?: string; created_at?: unknown; items?: BookingDisplayItem[] };
const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
function imageSource(value: unknown) {
  const url = String(value || "").trim();
  if (/^https?:\/\//i.test(url)) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return `${base}${url}`;
  return "";
}
export function OrderItemPhoto({item}: {item: BookingDisplayItem}) {
  const src = imageSource(item.image_url || item.thumbnail_url);
  const [failed, setFailed] = useState("");
  return src && failed !== src ? <img className="boi-photo" src={src} alt={String(item.name || item.item_name || "Product")} loading="lazy" onError={() => setFailed(src)} /> : <span className="boi-photo boi-placeholder" aria-label="No product image">□</span>;
}
export function OrderPlacedTime({value}: {value?: unknown}) {
  const raw = String(value || "");
  const date = new Date(raw);
  const valid = raw && !Number.isNaN(date.getTime());
  return <div className="boi-time"><strong>Ordered:</strong> {valid ? <time dateTime={date.toISOString()}>{date.toLocaleString("en-IN", {timeZone:"Asia/Kolkata",day:"2-digit",month:"short",year:"numeric",hour:"numeric",minute:"2-digit",hour12:true})} IST</time> : "Time not recorded"}</div>;
}
export type PackingChecklist = { completed_at?: unknown; items?: unknown };
export function isPackedLine(item: BookingDisplayItem, index: number, checklist?: PackingChecklist | null): boolean {
  if (!checklist?.completed_at || !Array.isArray(checklist.items)) return false;
  const quantity = Number(item.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) return false;
  const saved = checklist.items.filter(row => row && row.index === index);
  return saved.length === 1 && String(saved[0].item_id || "").trim() === String(item.item_id || item.id || "").trim() && saved[0].quantity === quantity;
}
export function PackingLineStatus({checked}: {checked: boolean}) {
  return <span className={`boi-pack-status ${checked ? "is-packed" : "is-pending"}`}>{checked ? "✓ Checked" : "✕ Not checked"}</span>;
}
export function BookingOrderItems({items, createdAt, showPacking = false, checklist}: {items?: BookingDisplayItem[]; createdAt?: unknown; showPacking?: boolean; checklist?: PackingChecklist | null}) {
  const count = (items || []).filter((item,i) => isPackedLine(item,i,checklist)).length;
  return <div className="boi-wrap"><OrderPlacedTime value={createdAt}/>{showPacking && <div className="boi-pack-summary"><PackingLineStatus checked={!!items?.length && count === items.length}/><span>{count}/{items?.length || 0} product lines checked</span></div>}{!!items?.length && <div className="boi-items">{items.map((item,i) => <div className={`boi-item ${showPacking ? (isPackedLine(item,i,checklist) ? "boi-packed" : "boi-pending") : ""}`} key={`${String(item.item_id || item.id || item.name)}-${i}`}><OrderItemPhoto item={item}/><strong>{String(item.name || item.item_name || "Item")}</strong><span className="boi-quantity">× {String(item.quantity ?? "—")}</span>{showPacking && <PackingLineStatus checked={isPackedLine(item,i,checklist)}/>}</div>)}</div>}</div>;
}
export function BookingOrderGroups({orders}: {orders?: BookingDisplayOrder[]}) {
  if (!orders?.length) return null;
  return <div className="boi-groups">{orders.map((order,i) => <div key={`${order.id || order.order_number}-${i}`}><small>{order.order_number || "Order"}</small><BookingOrderItems items={order.items} createdAt={order.created_at}/></div>)}</div>;
}
