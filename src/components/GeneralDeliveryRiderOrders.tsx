import { BookingOrderItems } from "./BookingOrderItems";
import { useCallback, useEffect, useState } from 'react';
import { generalDeliveryApi } from '../services/sellerCatalogApprovalsApi';

const BASE = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
type AssignedGeneralOrder = {
  id: string;
  order_number?: string;
  customer_name?: string;
  seller_id?: string;
  seller_name?: string;
  seller_pickup?: Record<string, unknown>;
  created_at?: string;
  scheduled_date?: string;
  delivery_time_slot?: string;
  status: 'scheduled' | 'dispatched' | 'delivered';
  delivery_address?: Record<string, unknown>;
  general_items?: Array<Record<string, unknown>>;
};
function text(value: unknown): string { return String(value ?? '').trim(); }
function addressLabel(value?: Record<string, unknown>): string {
  if (!value) return '';
  const fields = ['address_line1', 'address_line_1', 'address', 'street', 'area', 'city', 'pincode'];
  return fields.map(field => text(value[field])).filter(Boolean).join(', ');
}

/** Assigned General Delivery orders must be visible to the rider, not only to managers. */
export function GeneralDeliveryRiderOrders() {
  const [orders, setOrders] = useState<AssignedGeneralOrder[]>([]);
  const [csrf, setCsrf] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState(false);
  const load = useCallback(async () => {
    try {
      const r = await fetch(`${BASE}/react/api/delivery/general-orders`, { credentials: 'include', cache: 'no-store' });
      const body = await r.json();
      if (!r.ok || body.success === false) throw new Error(body.message || 'Unable to load assigned General Deliveries.');
      setOrders(body.orders || []);
      setCsrf(body.csrf_token || '');
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load General Deliveries.');
    } finally { setLoaded(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function update(order: AssignedGeneralOrder) {
    const action = order.status === 'scheduled' ? 'dispatched' : 'delivered';
    if (!csrf || busy || !window.confirm(`Mark General Delivery ${order.order_number || order.id} ${action}?`)) return;
    setBusy(order.id); setError('');
    try {
      await generalDeliveryApi.status(order.id, action, csrf);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update delivery.');
    } finally { setBusy(''); }
  }

  if (!loaded) return <section className="dispatch-card"><h2>My General Deliveries</h2><p>Loading assigned orders…</p></section>;
  return <section className="dispatch-card" style={{ marginBottom: 20 }}>
    <h2>My General Deliveries ({orders.filter(order => order.status !== 'delivered').length} active)</h2>
    <p>Orders accepted by sellers and assigned to you by the Delivery Manager. Collect from the accepted shop before completing the customer delivery.</p>
    {error && <p role="alert" style={{ color: '#a32222' }}>{error}</p>}
    {orders.length === 0 ? <p>No General Delivery orders are assigned to you.</p> :
      <div style={{ display: 'grid', gap: 12 }}>
        {orders.map(order => <article key={order.id} style={{ border: '1px solid #dce8df', padding: 14, borderRadius: 12 }}>
          <strong>{order.order_number || order.id}</strong>
          <p>{order.customer_name || 'Customer'} · {order.scheduled_date} · {order.delivery_time_slot || 'Unspecified slot'} · {order.status}</p>
          <p><strong>Pickup shop:</strong> {order.seller_name || text(order.seller_pickup?.business_name) || 'Assigned seller'}</p>
          {!!order.seller_pickup && <p><strong>Pickup:</strong> {addressLabel(order.seller_pickup) || 'Use the saved shop GPS location'}</p>}
          {!!addressLabel(order.delivery_address) && <p><strong>Customer delivery:</strong> {addressLabel(order.delivery_address)}</p>}
          <BookingOrderItems items={order.general_items} createdAt={order.created_at}/>
          {order.status !== 'delivered' && <button className="dispatch-button primary" type="button"
            disabled={!!busy} onClick={() => void update(order)}>
            {busy === order.id ? 'Updating…' : order.status === 'scheduled' ? 'Mark dispatched' : 'Mark delivered'}
          </button>}
        </article>)}
      </div>}
  </section>;
}
