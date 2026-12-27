import { useEffect, useRef, useState } from "react";
import { OrderItemPhoto, OrderPlacedTime, PackingLineStatus, type BookingDisplayItem } from "./BookingOrderItems";
import "../styles/order-packing.css";

export type PackedLine = { index: number; item_id: string; quantity: number };
const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const itemKey = (item: BookingDisplayItem) => String(item.item_id || item.id || "").trim();
const line = (item: BookingDisplayItem, index: number): PackedLine => ({ index, item_id: itemKey(item), quantity: Number(item.quantity) });
export function hasPackedChecklist(booking: Record<string, any>): boolean {
  const saved = booking.packing_checklist;
  const items = booking.items || [];
  return !!saved?.completed_at && Array.isArray(saved.items) && !!items.length && saved.items.length === items.length && items.every((item: BookingDisplayItem, i: number) => {
    const expected = line(item, i);
    const actual = saved.items[i];
    return actual?.index === i && String(actual.item_id || "") === expected.item_id && actual.quantity === expected.quantity;
  });
}
export async function saveBookingPacking(id: string, csrf: string, items: PackedLine[]) {
  if (!csrf) throw new Error("Refresh your session before confirming packing.");
  const response = await fetch(`${base}/react/api/seller/bookings/${encodeURIComponent(id)}/packing-checklist`, {
    method: "POST", credentials: "include", cache: "no-store",
    headers: { Accept: "application/json", "Content-Type": "application/json", "X-CSRF-Token": csrf },
    body: JSON.stringify({ packed_items: items }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success !== true) throw new Error(result.message || `Unable to save packing (${response.status}).`);
  return result;
}

type Props = { label: string; items?: BookingDisplayItem[]; createdAt?: unknown; packed?: boolean; onPack?: (lines: PackedLine[]) => Promise<unknown> };
export function OrderPackingButton({ label, items = [], createdAt, packed = false, onPack }: Props) {
  const [open, setOpen] = useState(false);
  const signature = JSON.stringify(items.map((item, i) => ({ ...line(item, i), name: String(item.name || item.item_name || "") })));
  return <>
    <button className="op-open" type="button" onClick={() => setOpen(true)}>{onPack && !packed ? "Full screen · Pack order" : "Full screen order"}</button>
    {packed && <span className="op-packed-label">✓ Packed</span>}
    {open && <PackingDialog key={signature} label={label} items={items} createdAt={createdAt} packed={packed} onPack={onPack} close={() => setOpen(false)}/>}
  </>;
}
function PackingDialog({ label, items = [], createdAt, packed, onPack, close }: Props & {close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checked, setChecked] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const readOnly = !!packed || confirmed || !onPack;
  const count = items.filter((_, i) => checked[i]).length;
  const valid = items.length > 0 && items.every(item => Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0);
  useEffect(() => { const element = dialog.current; if (!element?.open) element?.showModal(); return () => { if (element?.open) element.close(); }; }, []);
  async function finish() {
    if (!onPack || readOnly || busy || count !== items.length || !valid) return;
    setBusy(true); setError("");
    try { await onPack(items.map(line)); setConfirmed(true); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to mark order packed."); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} className="op-dialog" aria-label={`Full screen order ${label}`} onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <div className="op-shell">
      <header className="op-header"><div><p className="op-eyebrow">ORDER PACKING</p><h1>{label}</h1><OrderPlacedTime value={createdAt}/></div><button type="button" className="op-open" disabled={busy} onClick={close}>Close full screen ×</button></header>
      <div className="op-progress"><strong>{packed || confirmed ? "All items packed" : onPack ? `${count} of ${items.length} product lines verified` : `${items.length} product lines`}</strong><span>{packed || confirmed ? "✓ Complete" : onPack ? "Check every item and its full quantity" : "Order details"}</span></div>
      {onPack && !readOnly && <progress className="op-progressbar" max={Math.max(1, items.length)} value={count}/>}
      <div className="op-list">
        {items.map((item, i) => <label key={`${itemKey(item)}-${i}`} className={`op-item ${checked[i] || packed || confirmed ? "is-checked" : "is-unchecked"}`}>
          <OrderItemPhoto item={item}/><span className="op-item-description"><strong>{String(item.name || item.item_name || "Product")}</strong><small>Product {i + 1}</small></span>
          <span className="op-qty">× {String(item.quantity ?? "—")}</span>
          {onPack && !packed && !confirmed ? <span className="op-check"><input type="checkbox" disabled={busy} checked={!!checked[i]} onChange={e => setChecked(prev => ({...prev, [i]: e.target.checked}))}/><PackingLineStatus checked={!!checked[i]}/></span> : <PackingLineStatus checked={!!packed || confirmed}/>}
        </label>)}
        {!items.length && <p>No items recorded. Packing cannot be confirmed.</p>}
      </div>
      <footer className="op-footer">
        {error && <p role="alert" className="op-error">{error}</p>}
        {!valid && !!items.length && <p role="alert" className="op-error">Invalid quantity in this order. Contact the manager.</p>}
        {onPack && !readOnly && <button type="button" className="op-confirm" disabled={busy || !valid || count !== items.length} onClick={() => void finish()}>{busy ? "Saving checklist…" : count === items.length && valid ? "Mark all items packed" : `Check all items to mark packed (${count}/${items.length})`}</button>}
        {(packed || confirmed) && <p role="status" className="op-success">✓ Packing complete.</p>}
      </footer>
    </div>
  </dialog>;
}
