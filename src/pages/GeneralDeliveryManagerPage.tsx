import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AdminFilterToolbar,
  AdminPagination,
  exportRowsToCsv,
  useDebouncedValue,
  useTableControls,
} from '../components/AdminUi';
import {
  generalDeliveryApi,
  type GeneralOrderRow,
  type NearbyDeliveryPerson,
  type RiderSearchResult,
} from '../services/sellerCatalogApprovalsApi';
import '../styles/seller-catalog-approvals.css';

type DeliverySlot = 'morning' | 'evening';
type Decision = {
  mode: 'scheduled_delivery';
  scheduled_date: string;
  delivery_time_slot: DeliverySlot;
  delivery_person_id: string;
  note: string;
};

function statusTitle(value: string) {
  return value.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function orderDate(row: GeneralOrderRow) {
  const text = row.scheduled_date || row.estimate || '';
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : '';
}
function todayInIndia() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}
function defaultChoice(row: GeneralOrderRow): Decision {
  const slots = row.available_time_slots || ['morning', 'evening'];
  return {
    mode: 'scheduled_delivery',
    scheduled_date: orderDate(row),
    delivery_time_slot: row.delivery_time_slot || slots[0] || 'morning',
    delivery_person_id: '', note: ''
  };
}

export function GeneralDeliveryManagerPage() {
  const [rows, setRows] = useState<GeneralOrderRow[]>([]);
  const [csrf, setCsrf] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [riders, setRiders] = useState<Record<string, RiderSearchResult>>({});
  const [choice, setChoice] = useState<Record<string, Decision>>({});
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [queueFilter, setQueueFilter] = useState<'all' | 'awaiting' | 'ready' | 'scheduled'>('all');

  const load = useCallback(async () => {
    try {
      const result = await generalDeliveryApi.list();
      setRows(result.orders);
      setCsrf(result.csrf_token);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load General Delivery orders.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function update(order: GeneralOrderRow, changes: Partial<Decision>) {
    setChoice(current => ({
      ...current,
      [order.id]: { ...defaultChoice(order), ...current[order.id], ...changes }
    }));
    if ('scheduled_date' in changes || 'delivery_time_slot' in changes || 'mode' in changes) {
      // Prevent assigning a rider from a stale search for another day or time slot.
      setRiders(current => { const next = { ...current }; delete next[order.id]; return next; });
      setChoice(current => ({ ...current, [order.id]: {
        ...defaultChoice(order), ...current[order.id], ...changes, delivery_person_id: ''
      } }));
    }
  }

  async function showAvailableRiders(order: GeneralOrderRow) {
    const selected = choice[order.id] || defaultChoice(order);
    if (!selected.scheduled_date) { setError('Choose a delivery date first.'); return; }
    setBusy(order.id); setError(''); setMessage('');
    try {
      const result = await generalDeliveryApi.deliveryPeople(
        order.id, selected.scheduled_date, selected.delivery_time_slot
      );
      setRiders(current => ({ ...current, [order.id]: result }));
      setChoice(current => ({ ...current, [order.id]: {
        ...selected, ...current[order.id], delivery_person_id: ''
      } }));
    } catch (cause) {
      setRiders(current => { const next = { ...current }; delete next[order.id]; return next; });
      setError(cause instanceof Error ? cause.message : 'Unable to load nearby delivery people.');
    } finally { setBusy(''); }
  }

  async function save(order: GeneralOrderRow) {
    if (!csrf || busy) return;
    const selected = choice[order.id] || defaultChoice(order);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selected.scheduled_date)) {
      setError('Choose a delivery date.'); return;
    }
    if (!selected.delivery_person_id || !riders[order.id]?.candidates.some(
      person => person.delivery_person_id === selected.delivery_person_id
    )) {
      setError('Find and select a free delivery person for the date and slot.'); return;
    }
    const confirmation = `Assign ${selected.delivery_time_slot} on ${selected.scheduled_date} to the selected rider for accepted seller ${order.seller_name || ''}?`;
    if (!window.confirm(confirmation)) return;
    setBusy(order.id); setError(''); setMessage('');
    try {
      await generalDeliveryApi.decide(order.id, selected, csrf);
      setRiders(current => { const next = { ...current }; delete next[order.id]; return next; });
      setMessage('General Delivery assignment saved. The rider and time slot are reserved.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save delivery assignment.');
    } finally { setBusy(''); }
  }

  async function progress(id: string, action: 'dispatched' | 'delivered') {
    if (!csrf || busy || !window.confirm(`Mark this General Delivery order ${action}?`)) return;
    setBusy(id); setError(''); setMessage('');
    try {
      await generalDeliveryApi.status(id, action, csrf);
      setMessage(`Order marked ${action}.`);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update delivery status.');
    } finally { setBusy(''); }
  }

  const isAdmin = useLocation().pathname.startsWith('/admin');
  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (isAdmin && queueFilter === 'awaiting' && row.status !== 'pending_manager') return false;
      if (
        isAdmin &&
        queueFilter === 'ready' &&
        row.status !== 'seller_accepted_pending_rider' &&
        row.status !== 'scheduled'
      ) {
        return false;
      }
      if (
        isAdmin &&
        queueFilter === 'scheduled' &&
        row.status !== 'scheduled' &&
        row.status !== 'dispatched'
      ) {
        return false;
      }
      if (!q) return true;
      return `${row.order_number || row.id} ${row.seller_name || ''} ${row.customer_name || ''} ${
        row.delivery_person_name || ''
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, isAdmin, queueFilter, rows]);

  const awaitingSeller = (isAdmin ? filteredRows : rows).filter(
    (row) => row.status === 'pending_manager',
  );
  const pending = (isAdmin ? filteredRows : rows).filter(
    (row) => row.status === 'seller_accepted_pending_rider' || row.status === 'scheduled',
  );
  const scheduled = (isAdmin ? filteredRows : rows).filter(
    (row) => row.status === 'scheduled' || row.status === 'dispatched',
  );

  const pendingTable = useTableControls({
    rows: pending,
    getRowId: (o) => o.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${queueFilter}`,
  });

  if (isAdmin) {
    return (
      <div className="mr-admin-page">
        <section className="mr-admin-page-head">
          <div>
            <span className="mr-admin-eyebrow">Admin dispatch · General Delivery only</span>
            <h1>RoverMart Orders &amp; Assignment</h1>
            <p>Sellers accept General Delivery requests first. Assign a nearby rider who is free for the customer-selected date and slot.</p>
          </div>
          <div className="mr-admin-actions">
            <Link className="mr-admin-btn secondary" to="/admin/delivery-dispatch">Admin Dispatch</Link>
          </div>
        </section>

        <AdminFilterToolbar
          searchId="gd-search"
          searchLabel="Search orders, sellers, customers, or riders"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Order #, seller, customer, rider…"
          hasActiveFilters={Boolean(searchInput.trim() || queueFilter !== 'all')}
          onReset={() => {
            setSearchInput('');
            setQueueFilter('all');
          }}
          onRefresh={() => void load()}
          onExportCsv={() =>
            exportRowsToCsv(
              'general-orders.csv',
              [
                { header: 'Order #', value: (o) => o.order_number || o.id },
                { header: 'Seller', value: (o) => o.seller_name || '' },
                { header: 'Customer', value: (o) => o.customer_name || '' },
                { header: 'Scheduled Date', value: (o) => o.scheduled_date || orderDate(o) },
                { header: 'Slot', value: (o) => o.delivery_time_slot || '' },
                { header: 'Rider', value: (o) => o.delivery_person_name || '' },
                { header: 'Status', value: (o) => o.status },
              ],
              filteredRows,
            )
          }
          exportDisabled={filteredRows.length === 0}
          summaryText={`Showing ${filteredRows.length} of ${rows.length} order(s)`}
          filters={
            <div className="mr-admin-field" style={{ minWidth: 185 }}>
              <label htmlFor="gd-queue">Queue stage</label>
              <select
                id="gd-queue"
                className="mr-admin-select"
                value={queueFilter}
                onChange={(e) =>
                  setQueueFilter(e.target.value as 'all' | 'awaiting' | 'ready' | 'scheduled')
                }
              >
                <option value="all">All stages</option>
                <option value="awaiting">Awaiting seller</option>
                <option value="ready">Ready for assignment</option>
                <option value="scheduled">Operator scheduled</option>
              </select>
            </div>
          }
        />

        {error && <div className="mr-admin-alert danger" role="alert">{error}</div>}
        {message && <div className="mr-admin-alert success" role="status">{message}</div>}

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Awaiting seller acceptance ({awaitingSeller.length})</h2>
          {awaitingSeller.length ? (
            <div className="mr-admin-list-rows">
              {awaitingSeller.map((order) => (
                <article className="mr-admin-list-row" key={order.id}>
                  <div>
                    <h3>{order.order_number || order.id}</h3>
                    <p>Pending seller response · Expected {orderDate(order) || 'unspecified'}</p>
                  </div>
                  <span className="mr-admin-pill warning">Seller not yet accepted · No rider assignment</span>
                </article>
              ))}
            </div>
          ) : (
            <p className="mr-admin-hint" style={{ margin: 0 }}>No orders waiting for a seller response.</p>
          )}
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Accepted by seller – assign or reschedule rider ({pending.length})</h2>
          {pending.length === 0 ? (
            <p className="mr-admin-hint" style={{ margin: 0 }}>No General Delivery orders available for assignment.</p>
          ) : (
            <div className="mr-admin-stack">
              {pendingTable.pagedRows.map((order) => {
                const selected = choice[order.id] || defaultChoice(order);
                const eligibleRiders: NearbyDeliveryPerson[] = riders[order.id]?.candidates || [];
                const slots: DeliverySlot[] = order.available_time_slots ?? ['morning', 'evening'];
                const riderStats = riders[order.id]?.counts;
                return (
                  <article key={order.id} className="mr-admin-card mr-admin-stack" style={{ background: 'var(--mr-grey)' }}>
                    <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
                      <div>
                        <h3 style={{ margin: 0, fontSize: 15 }}>Order {order.order_number || order.id}</h3>
                        <p>Accepted seller: <strong>{order.seller_name || order.seller_id || 'Shop'}</strong> · Customer: {order.customer_name || 'Customer'} · Expected: {orderDate(order) || 'Not supplied'}</p>
                      </div>
                      <span className="mr-admin-pill red">General Delivery</span>
                    </div>
                    {order.status === 'scheduled' && (
                      <div className="mr-admin-alert info">
                        Currently reserved: {order.delivery_person_name || 'No rider assigned'} · {order.scheduled_date || orderDate(order)} · {order.delivery_time_slot || 'Unspecified slot'}. Recheck availability to change this assignment.
                      </div>
                    )}
                    <div className="mr-admin-tags">
                      {order.general_items.map((line, index) => (
                        <span className="mr-admin-pill neutral" key={index}>
                          {String(line.name || line.item_name || line.item_id || 'Product')} × {String(line.quantity || 1)}
                        </span>
                      ))}
                    </div>
                    <div className="mr-admin-form-grid">
                      <div className="mr-admin-field">
                        <label>Expected delivery date</label>
                        <input className="mr-admin-input" type="date" min={todayInIndia()} value={selected.scheduled_date} onChange={(e) => update(order, { scheduled_date: e.target.value })} />
                      </div>
                      <div className="mr-admin-field">
                        <label>Delivery time slot</label>
                        <select className="mr-admin-select" disabled={slots.length === 0} value={selected.delivery_time_slot} onChange={(e) => update(order, { delivery_time_slot: e.target.value as DeliverySlot })}>
                          {slots.map((slot) => <option value={slot} key={slot}>{statusTitle(slot)}</option>)}
                        </select>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'end' }}>
                        <button type="button" className="mr-admin-btn secondary" disabled={!!busy || slots.length === 0} onClick={() => void showAvailableRiders(order)}>
                          {busy === order.id ? 'Checking availability…' : 'Find available nearby delivery people'}
                        </button>
                      </div>
                      <div className="mr-admin-field">
                        <label>Nearest free delivery person</label>
                        <select className="mr-admin-select" value={selected.delivery_person_id} onChange={(e) => update(order, { delivery_person_id: e.target.value })}>
                          <option value="">Choose a delivery person</option>
                          {eligibleRiders.map((person) => (
                            <option key={person.delivery_person_id} value={person.delivery_person_id}>
                              {person.delivery_person_name} · {person.distance_km} km {person.vehicle_type ? `· ${person.vehicle_type}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    {slots.length === 0 && <div className="mr-admin-alert danger" role="alert">Items have incompatible customer-selected slots. Split the delivery before assigning one rider.</div>}
                    {riderStats && (
                      <small className="mr-admin-hint">
                        {riderStats.available} available within service area · {riderStats.unavailable_or_booked} already busy or booked · {riderStats.outside_radius} outside radius.
                      </small>
                    )}
                    {riders[order.id] && eligibleRiders.length === 0 && (
                      <small className="mr-admin-hint">No rider is currently free for the selected date and slot. Try another slot or day.</small>
                    )}
                    <div className="mr-admin-field">
                      <label>Internal manager note</label>
                      <textarea className="mr-admin-textarea" rows={2} value={selected.note} onChange={(e) => update(order, { note: e.target.value })} />
                    </div>
                    <div className="mr-admin-actions">
                      <button type="button" className="mr-admin-btn primary" disabled={!!busy} onClick={() => void save(order)}>
                        {busy === order.id ? 'Saving…' : 'Assign delivery person'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {pendingTable.totalItems > 0 && (
            <AdminPagination
              totalItems={pendingTable.totalItems}
              page={pendingTable.page}
              pageSize={pendingTable.pageSize}
              onPageChange={pendingTable.setPage}
              onPageSizeChange={pendingTable.setPageSize}
              itemLabel="orders ready for assignment"
            />
          )}
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Operator-scheduled orders ({scheduled.length})</h2>
          {scheduled.length === 0 ? (
            <p className="mr-admin-hint" style={{ margin: 0 }}>No scheduled General Deliveries.</p>
          ) : (
            <div className="mr-admin-list-rows">
              {scheduled.map((order) => (
                <article className="mr-admin-list-row" key={order.id}>
                  <div>
                    <h3>{order.order_number || order.id}</h3>
                    <p>{order.scheduled_date} · {statusTitle(order.delivery_time_slot || 'Unspecified slot')} · {statusTitle(order.status)}</p>
                    <p>Delivery person: <strong>{order.delivery_person_name || 'Not assigned (legacy order)'}</strong></p>
                  </div>
                  <button
                    className="mr-admin-btn primary sm"
                    type="button"
                    disabled={!!busy || !order.delivery_person_id}
                    onClick={() => void progress(order.id, order.status === 'scheduled' ? 'dispatched' : 'delivered')}
                  >
                    {order.status === 'scheduled' ? 'Mark dispatched' : 'Mark delivered'}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    );
  }

  return <main className="sca-page">
    <header className="sca-header">
      <div>
        <span className="sca-eyebrow">Delivery manager · General Delivery only</span>
        <h1>Manual General Delivery assignment</h1>
        <p>Sellers accept General Delivery requests first. The manager then assigns a nearby rider who is free for the customer-selected date and slot. Active or overlapping riders are excluded.</p>
      </div>
      <div className="sca-actions">
        <Link className="sca-btn muted" to="/seller-delivery-manager/delivery-dispatch">Quick Delivery dispatch</Link>
        <Link className="sca-btn muted" to="/admin/delivery-dispatch">Admin Dispatch</Link>
      </div>
    </header>
    {error && <p className="sca-message error" role="alert">{error}</p>}
    {message && <p className="sca-message good" role="status">{message}</p>}

    <section className="sca-card">
      <h2>Awaiting seller acceptance ({awaitingSeller.length})</h2>
      {awaitingSeller.length ? awaitingSeller.map(order => (
        <article className="sca-record" key={order.id}>
          <div><strong>{order.order_number || order.id}</strong>
            <p>Pending seller response · Expected {orderDate(order) || 'unspecified'}</p></div>
          <span className="sca-pill">Seller not yet accepted · No rider assignment</span>
        </article>
      )) : <p>No orders waiting for a seller response.</p>}
    </section>
    <section className="sca-card">
      <h2>Accepted by seller – assign or reschedule rider ({pending.length})</h2>
      {pending.length === 0 ? <p>No General Delivery orders available for assignment.</p> :
        <div className="sca-rows">
          {pending.map(order => {
            const selected = choice[order.id] || defaultChoice(order);
            const eligibleRiders: NearbyDeliveryPerson[] = riders[order.id]?.candidates || [];
            const slots: DeliverySlot[] = order.available_time_slots ?? ['morning', 'evening'];
            const riderStats = riders[order.id]?.counts;
            return <article key={order.id} className="sca-order">
              <div className="sca-order-title">
                <div><strong>Order {order.order_number || order.id}</strong>
                  <p>Accepted seller: <strong>{order.seller_name || order.seller_id || 'Shop'}</strong> · Customer: {order.customer_name || 'Customer'} · Expected: {orderDate(order) || 'Not supplied'}</p>
                </div>
                <span className="sca-pill">General Delivery</span>
              </div>
              {order.status === 'scheduled' && <p style={{ margin: '4px 0 10px' }}>
                Currently reserved: {order.delivery_person_name || 'No rider assigned'} · {order.scheduled_date || orderDate(order)} · {order.delivery_time_slot || 'Unspecified slot'}.
                Recheck availability to change this assignment.
              </p>}
              <div className="sca-order-items">{order.general_items.map((line, index) =>
                <span key={index}>{String(line.name || line.item_name || line.item_id || 'Product')} × {String(line.quantity || 1)}</span>
              )}</div>
              <div className="sca-fields">
                  <label>Expected delivery date
                    <input type="date" min={todayInIndia()} value={selected.scheduled_date}
                      onChange={e => update(order, { scheduled_date: e.target.value })}/>
                  </label>
                  {slots.length === 0 && <p role="alert">Items have incompatible customer-selected slots. Split the delivery before assigning one rider.</p>}
                  <label>Delivery time slot
                    <select disabled={slots.length === 0} value={selected.delivery_time_slot}
                      onChange={e => update(order, { delivery_time_slot: e.target.value as DeliverySlot })}>
                      {slots.map(slot => <option value={slot} key={slot}>{statusTitle(slot)}</option>)}
                    </select>
                  </label>
                  <button type="button" className="sca-btn muted" disabled={!!busy || slots.length === 0}
                    onClick={() => void showAvailableRiders(order)}>
                    {busy === order.id ? 'Checking availability…' : 'Find available nearby delivery people'}
                  </button>
                  <label>Nearest free delivery person
                    <select value={selected.delivery_person_id}
                      onChange={e => update(order, { delivery_person_id: e.target.value })}>
                      <option value="">Choose a delivery person</option>
                      {eligibleRiders.map(person => <option key={person.delivery_person_id}
                        value={person.delivery_person_id}>{person.delivery_person_name} · {person.distance_km} km {person.vehicle_type ? `· ${person.vehicle_type}` : ''}</option>)}
                    </select>
                  </label>
                  {riderStats && <small>{riderStats.available} available within service area · {riderStats.unavailable_or_booked} already busy or booked · {riderStats.outside_radius} outside radius.</small>}
                  {riders[order.id] && eligibleRiders.length === 0 &&
                    <small>No rider is currently free for the selected date and slot. Try another slot or day.</small>}
                </div>
              <label className="sca-full-label">Internal manager note
                <textarea rows={2} value={selected.note} onChange={e => update(order, { note: e.target.value })}/>
              </label>
              <div className="sca-actions">
                <button className="sca-btn primary" disabled={!!busy}
                  onClick={() => void save(order)}>{busy === order.id ? 'Saving…' : 'Assign delivery person'}</button>
              </div>
            </article>;
          })}
        </div>}
    </section>
    <section className="sca-card">
      <h2>Operator-scheduled orders ({scheduled.length})</h2>
      {scheduled.length === 0 ? <p>No scheduled General Deliveries.</p> :
        <div className="sca-rows">
          {scheduled.map(order => <article className="sca-record" key={order.id}>
            <div>
              <strong>{order.order_number || order.id}</strong>
              <p>{order.scheduled_date} · {statusTitle(order.delivery_time_slot || 'Unspecified slot')} · {statusTitle(order.status)}</p>
              <p>Delivery person: <strong>{order.delivery_person_name || 'Not assigned (legacy order)'}</strong></p>
            </div>
            <button className="sca-btn primary" type="button" disabled={!!busy || !order.delivery_person_id}
              onClick={() => void progress(order.id, order.status === 'scheduled' ? 'dispatched' : 'delivered')}>
              {order.status === 'scheduled' ? 'Mark dispatched' : 'Mark delivered'}
            </button>
          </article>)}
        </div>}
    </section>
  </main>;
}
