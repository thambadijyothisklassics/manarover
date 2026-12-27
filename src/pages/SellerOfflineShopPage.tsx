import { Link } from "react-router-dom";
import { OrderCancellationPanel } from "../components/OrderCancellationPanel";
import { useCallback, useEffect, useState } from "react";
import {
  getSellerOfflineShop, saveSellerOfflineShop, setOfflineShopOpen,
  getOfflineSellerOrders, actOnOfflineSellerOrder,
  type OfflineOrder,
} from "../services/offlineShopApi";
import "../styles/offline-shops.css";
import { BookingOrderItems } from "../components/BookingOrderItems";
import { OrderPackingButton, hasPackedChecklist, type PackedLine } from "../components/OrderPackingButton";

type ShopForm = { name: string; description: string; category: string; address: string;
  landmark: string; public_phone: string; latitude: string; longitude: string;
  opening_time: string; closing_time: string; service_radius_km: string; packing_minutes: string;
  takeaway: boolean; home_delivery: boolean };
const blank: ShopForm = {
  name: "", description: "", category: "General", address: "", landmark: "",
  public_phone: "", latitude: "", longitude: "", opening_time: "09:00",
  closing_time: "21:00", service_radius_km: "10", packing_minutes: "20", takeaway: true, home_delivery: true,
};
const toForm = (p: Record<string, unknown>): ShopForm => ({
  ...blank, ...Object.fromEntries(Object.keys(blank).filter(k => p[k] != null).map(k => [k, p[k]])),
  latitude: String(p.latitude ?? ""), longitude: String(p.longitude ?? ""),
  service_radius_km: String(p.service_radius_km ?? 10),
  packing_minutes: String(p.packing_minutes ?? 20),
} as ShopForm);

export function SellerOfflineShopPage() {
  const [showDetails, setShowDetails] = useState(false);
  const [form, setForm] = useState<ShopForm>(blank);
  const [shopStatus, setShopStatus] = useState("not submitted");
  const [open, setOpen] = useState(false);
  const [orders, setOrders] = useState<OfflineOrder[]>([]);
  const [orderFilter, setOrderFilter] = useState<"live" | "completed">("live");
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [payments, setPayments] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    setError("");
    const results = await Promise.allSettled([getSellerOfflineShop(), getOfflineSellerOrders()]);
    if (results[0].status === "fulfilled") {
      const p = results[0].value.shop || {};
      setForm(toForm(p)); setShopStatus(String(p.status || "not submitted")); setOpen(p.is_open === true);
    } else setError(results[0].reason?.message || "Unable to load shop profile.");
    if (results[1].status === "fulfilled") setOrders(results[1].value.orders || []);
    else setError(results[1].reason?.message || "Unable to load shop orders.");
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    let active = true; let busy = false;
    const timer = window.setInterval(async () => {
      if (busy || document.hidden) return; busy = true;
      try { const result = await getOfflineSellerOrders(); if (active) setOrders(result.orders || []); }
      catch { /* Keep the last successful list; manual refresh reports errors. */ } finally { busy = false; }
    }, 6000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  function set<K extends keyof ShopForm>(key: K, value: ShopForm[K]) { setForm(p => ({ ...p, [key]: value })); }
  async function save() {
    setSaving(true); setError("");
    try {
      const result = await saveSellerOfflineShop({ ...form });
      setNotice(result.message); setShopStatus(String(result.shop.status)); setOpen(result.shop.is_open === true); setShowDetails(false);
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  async function toggle() {
    setSaving(true); setError("");
    try { await setOfflineShopOpen(!open); setOpen(!open); setNotice(open ? "Shop is temporarily closed." : "Shop is open for customers."); }
    catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }
  async function handleOrder(id: string, action: string) {
    setSaving(true); setError("");
    try {
      await actOnOfflineSellerOrder(id, action, codes[id] || "", Boolean(payments[id]));
      setNotice(`Order ${action} successful.`); await reload();
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  }

  const closed = (order: OfflineOrder) => ["collected", "completed", "delivered", "rejected", "cancelled"].includes(order.phase) || ["completed", "delivered", "cancelled", "rejected"].includes(order.status);
  const displayed = orders.filter(order => orderFilter === "completed" ? closed(order) : !closed(order));
  async function packOrder(id: string, items: PackedLine[]) {
    await actOnOfflineSellerOrder(id, "ready", "", false, items);
    setNotice("All items packed. Order marked ready."); await reload();
  }
  return <div className="os-page">
    <header className="os-heading"><div><p className="os-eyebrow">Seller portal</p><h1>My Offline Shop</h1>
      <p>Register your local shop and receive nearby customer orders. Your catalogue selection and seller inventory are reused.</p></div>
      <div className="os-actions"><Link className="os-btn os-secondary" to="/seller/bill-lookup">Bill Scan &amp; Customer History</Link><Link className="os-btn os-primary" to="/seller/offline-shop/billing">Buy Offline · Billing</Link><Link className="os-btn os-secondary" to="/seller/offline-shop/barcodes">Barcode labels</Link><Link className="os-btn os-secondary" to="/seller/offline-shop/past-bills">Past Bills</Link><button className="os-btn os-primary" aria-expanded={showDetails} aria-controls="offline-shop-editor" onClick={() => setShowDetails(v => !v)}>{showDetails ? "Close shop details" : "Shop details"}</button><button className="os-btn os-secondary" onClick={() => void reload()}>Refresh</button></div></header>
    {error && <div className="os-alert" role="alert">{error}</div>}
    {notice && <div className="os-notice" role="status">{notice}</div>}
    <div className="os-inline os-shop-toolbar"><span className="os-pill">{shopStatus} · {open ? "Open" : "Closed"}</span>{shopStatus === "approved" && <button className="os-btn os-secondary" disabled={saving} onClick={() => void toggle()}>{open ? "Close shop" : "Open shop"}</button>}</div>
    <div><section id="offline-shop-editor" hidden={!showDetails} className="os-card os-shop-editor"><div className="os-inline"><h2>Shop details</h2><span className="os-pill">{shopStatus}</span></div>
      <div className="os-fields">
        {(["name", "category", "address", "landmark", "public_phone", "description", "latitude", "longitude", "opening_time", "closing_time", "service_radius_km"] as const).map(k => <label key={k}>{k.replaceAll("_", " ")}
          {k === "description" ? <textarea rows={3} value={form[k]} onChange={e => set(k, e.target.value)} /> :
            <input type={k.includes("time") ? "time" : "text"} value={form[k]} onChange={e => set(k, e.target.value)} />}
        </label>)}
        <label className="os-packing-field">Preparation / packing estimate (minutes)
          <input type="number" min={5} max={240} step={5} value={form.packing_minutes} onChange={e => set("packing_minutes", e.target.value)} />
          <small>Customers see this estimate for takeaway and home delivery. Updating it does not require another shop approval.</small>
        </label>
        <button className="os-btn os-secondary" type="button" onClick={() => navigator.geolocation?.getCurrentPosition(
          p => setForm(v => ({ ...v, latitude: String(p.coords.latitude), longitude: String(p.coords.longitude) })),
          () => setError("Location permission was denied."), { enableHighAccuracy: true, timeout: 12000 },
        )}>Use GPS for shop location</button>
        <div className="os-radio"><label><input type="checkbox" checked={form.takeaway} onChange={e => set("takeaway", e.target.checked)} /> Takeaway</label>
          <label><input type="checkbox" checked={form.home_delivery} onChange={e => set("home_delivery", e.target.checked)} /> Home delivery</label></div>
      </div>
      <button type="button" className="os-btn os-primary" disabled={saving} onClick={() => void save()}>{saving ? "Saving…" : "Save & submit for admin approval"}</button>
      <p className="os-hint">Changing approved shop details requires a new review. Admin controls initial approval.</p>
      </section>
    <section><div className="os-inline"><h2>Offline orders</h2><span className="os-pill">{displayed.length} orders</span></div>
      <div className="op-filter"><button type="button" aria-pressed={orderFilter === "live"} onClick={() => setOrderFilter("live")}>Live bookings ({orders.filter(o => !closed(o)).length})</button><button type="button" aria-pressed={orderFilter === "completed"} onClick={() => setOrderFilter("completed")}>Completed / closed ({orders.filter(closed).length})</button></div>
      {displayed.length === 0 && <div className="os-card">No orders in this filter.</div>}
      <div className="os-order-grid">{[...displayed].sort((a,b) => { const priority = (p: string) => p === "placed" ? 0 : p === "preparing" ? 1 : p === "ready" ? 2 : 3; return priority(a.phase)-priority(b.phase) || (priority(a.phase)<3 ? String(a.created_at || "").localeCompare(String(b.created_at || "")) : String(b.created_at || "").localeCompare(String(a.created_at || ""))); }).map(order => <article className={`os-card os-order ${order.phase === "placed" ? "os-needs-response" : ""}`} key={order.id}>
        <p className="os-eyebrow">{order.mode === "buy_offline" ? "Buy Offline" : order.mode === "takeaway" ? "Takeaway" : "Home delivery"} · Order {order.order_number || order.booking_number}</p>
        <div className="os-inline"><h3>{order.customer_name || "Customer"}</h3><span className="os-pill">{order.phase}</span></div>
        <BookingOrderItems items={order.items} createdAt={order.created_at} showPacking checklist={order.packing_checklist}/>
        <OrderCancellationPanel recordId={order.id} role="seller" status={order.status} phase={order.phase} initial={order.order_cancellation} onChanged={reload}/>
        {order.phase === "placed" || order.phase === "preparing" ? <p className="os-prep-meta">Estimated packing time: <strong>{order.packing_minutes ?? 20} min</strong>{order.estimated_ready_at ? ` · Ready around ${new Date(order.estimated_ready_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : " after acceptance"}</p> : null}
        {order.delivery_address?.address_line1 && <p><strong>Address:</strong> {order.delivery_address.address_line1}</p>}
        {order.delivery_address?.phone && <p><strong>Phone:</strong> {order.delivery_address.phone}</p>}
        {order.phase === "placed" && order.order_cancellation?.request_status !== "requested" && <div className="os-actions"><button disabled={saving} className="os-btn os-primary" onClick={() => void handleOrder(order.id, "accept")}>Accept</button><button disabled={saving} className="os-btn os-secondary" onClick={() => void handleOrder(order.id, "reject")}>Reject</button></div>}
        <div className="os-actions"><OrderPackingButton label={order.order_number || order.booking_number || order.id} items={order.items} createdAt={order.created_at} packed={hasPackedChecklist(order)} onPack={order.order_cancellation?.request_status !== "requested" && order.phase === "preparing" && !closed(order) ? lines => packOrder(order.id, lines) : undefined}/></div>
        {order.order_cancellation?.request_status !== "requested" && order.phase === "ready" && order.mode === "takeaway" && <div className="os-inline">
          <input placeholder="6-digit customer code" maxLength={6} inputMode="numeric" value={codes[order.id] || ""} onChange={e => setCodes(v => ({ ...v, [order.id]: e.target.value }))} />
          {order.payment_status !== "paid" ? <label><input type="checkbox" checked={Boolean(payments[order.id])} onChange={e => setPayments(v => ({ ...v, [order.id]: e.target.checked }))} /> Cash collected</label> : <small>✓ Payment already received online</small>}
          <button disabled={saving || (order.payment_status !== "paid" && !payments[order.id]) || (codes[order.id] || "").length !== 6} className="os-btn os-primary" onClick={() => void handleOrder(order.id, "handover")}>Confirm pickup</button></div>}
        {order.phase === "ready" && order.mode === "home_delivery" && <p className="os-notice">Ready for delivery · Waiting for an eligible rider to accept the Quick offer.</p>}
        {order.delivery_batch_id && <small>Rider batch: {order.delivery_batch_id}</small>}
      </article>)}</div>
    </section></div>
  </div>;
}
