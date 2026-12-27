import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AdminFilterToolbar,
  AdminPagination,
  exportRowsToCsv,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  loadGeneralTransfers, loadGeneralTransfer, updateGeneralTransfer,
  type GeneralTransfer, type TransferPartner, type TransferStage,
} from "../services/generalCollectionApi";
import "../styles/general-collection-transfers.css";
import { BookingOrderItems } from "../components/BookingOrderItems";

type Audience = "seller" | "manager" | "admin";
const paths: Record<Audience, string> = {
  seller: "/seller/collection-transfers",
  manager: "/seller-delivery-manager/collection-transfers",
  admin: "/admin/collection-transfers",
};
const stageLabels: Record<TransferStage, string> = {
  awaiting_manager_request: "Awaiting collection request",
  collection_requested: "Requested from supplier",
  in_transit: "Sent to partner store",
  received_at_partner: "Accepted at partner store · ready for dispatch",
  ready_at_source: "Direct pickup location confirmed",
  partner_declined: "Receiving partner declined · manager action needed",
};
const stage = (value: string) => stageLabels[value as TransferStage] || value.replaceAll("_", " ");
const dateLabel = (v?: string | null) => v ? new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "—";

export function GeneralCollectionTransfersPage({ audience }: { audience: Audience }) {
  const [rows, setRows] = useState<GeneralTransfer[]>([]);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    try { const r = await loadGeneralTransfers(); setRows(r.transfers || []); setNotice(""); }
    catch (err) { setNotice(err instanceof Error ? err.message : "Unable to load transfers."); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  const shown = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (!q) return true;
      return `${r.booking_number || r.booking_id} ${r.source_seller_name} ${r.partner?.name || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, filter, rows]);
  const transferTable = useTableControls({
    rows: shown,
    getRowId: (t) => t.booking_id,
    initialPageSize: 10,
    resetKey: `${filter}:${debouncedSearch}`,
  });
  if (audience === "admin") {
    return (
      <div className="mr-admin-page">
        <section className="mr-admin-page-head">
          <div>
            <span className="mr-admin-eyebrow">RoverMart · Seller to partner Store</span>
            <h1>Partner-store collection requests</h1>
            <p>When the supplying seller is already near the customer, the rider collects directly there. Otherwise use another partner seller and track the transfer and receipt before dispatch.</p>
          </div>
          <div className="mr-admin-actions">
            <button type="button" className="mr-admin-btn secondary" onClick={() => void refresh()} disabled={busy}>
              {busy ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </section>

        {notice && <div className="mr-admin-alert danger" role="alert">{notice}</div>}

        <AdminFilterToolbar
          searchId="gct-search"
          searchLabel="Search booking or seller"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Booking #, supplier seller, or receiving partner…"
          hasActiveFilters={Boolean(searchInput.trim() || filter !== "all")}
          onReset={() => {
            setSearchInput("");
            setFilter("all");
          }}
          onRefresh={() => void refresh()}
          refreshing={busy}
          onExportCsv={() =>
            exportRowsToCsv(
              `collection-transfers-${filter}.csv`,
              [
                { header: "Booking #", value: (t) => t.booking_number || t.booking_id },
                { header: "Supplier Seller", value: (t) => t.source_seller_name },
                { header: "Receiving Partner", value: (t) => t.partner?.name || "Direct / Pending" },
                { header: "Status", value: (t) => stage(t.status) },
                { header: "Packed", value: (t) => (t.packing_complete ? "Yes" : "No") },
              ],
              shown,
            )
          }
          exportDisabled={shown.length === 0}
          summaryText={`Showing ${shown.length} of ${rows.length} booking(s)`}
          filters={
            <div className="mr-admin-field" style={{ minWidth: 230 }}>
              <label htmlFor="gct-status">Transfer status</label>
              <select
                id="gct-status"
                className="mr-admin-select"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="all">All transfers</option>
                {Object.entries(stageLabels).map(([key, value]) => (
                  <option key={key} value={key}>
                    {value}
                  </option>
                ))}
              </select>
            </div>
          }
        />

        <section className="mr-admin-card-grid">
          {transferTable.pagedRows.map((item) => (
            <article className="mr-admin-card mr-admin-stack" key={item.booking_id}>
              <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
                <div>
                  <h3>{item.booking_number || item.booking_id.slice(0, 8)}</h3>
                  <p>{item.direct_pickup ? `${item.source_seller_name} · direct pickup` : `${item.source_seller_name} → ${item.partner?.name || "Receiving seller pending"}`}</p>
                </div>
                <span className={`mr-admin-pill ${item.status === "received_at_partner" || item.status === "ready_at_source" ? "success" : item.status === "partner_declined" ? "danger" : "warning"}`}>
                  {stage(item.status)}
                </span>
              </div>
              <BookingOrderItems items={item.items} createdAt={item.created_at} />
              <p className="mr-admin-hint" style={{ margin: 0 }}>{item.packing_complete ? "✓ Supplier packing confirmed" : "Waiting for supplier packing checklist"}</p>
              <small className="mr-admin-hint">Last updated: {dateLabel(item.updated_at || item.created_at)}</small>
              <div className="mr-admin-actions">
                <Link className="mr-admin-btn primary sm" to={`${paths[audience]}/${item.booking_id}`}>
                  Manage collection request
                </Link>
              </div>
            </article>
          ))}
        </section>
        {transferTable.totalItems > 0 && (
          <AdminPagination
            totalItems={transferTable.totalItems}
            page={transferTable.page}
            pageSize={transferTable.pageSize}
            onPageChange={transferTable.setPage}
            onPageSizeChange={transferTable.setPageSize}
            itemLabel="collection transfers"
          />
        )}
        {!busy && shown.length === 0 && (
          <div className="mr-admin-empty">
            <h3>No eligible RoverMart seller transfers found</h3>
            <p>Supplier bookings appear after the seller accepts the order.</p>
          </div>
        )}
        <p className="mr-admin-hint">
          <Link to="/admin/delivery-dispatch" style={{ color: "var(--mr-red)", fontWeight: 600 }}>Return to delivery dispatch</Link> after packing and collection are confirmed for all selected bookings.
        </p>
      </div>
    );
  }
  return <main className="gct-shell">
    <header className="gct-head">
      <div><span className="gct-eyebrow">RoverMart · Seller to partner Store</span>
        <h1>{audience === "seller" ? "My collection transfers" : "Partner-store collection requests"}</h1>
        <p>When the supplying seller is already near the customer, the rider collects directly there. Otherwise use another partner seller and track the transfer and receipt before dispatch.</p>
      </div>
      <button type="button" onClick={() => void refresh()} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button>
    </header>
    {notice && <div className="gct-error" role="alert">{notice}</div>}
    <section className="gct-controls">
      <label>Transfer status
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All transfers</option>
          {Object.entries(stageLabels).map(([key, value]) => <option key={key} value={key}>{value}</option>)}
        </select>
      </label>
      <strong>{shown.length} booking(s)</strong>
    </section>
    <section className="gct-list">
      {shown.map((item) => <article className="gct-card" key={item.booking_id}>
        <div className="gct-card-title">
          <div><strong>{item.booking_number || item.booking_id.slice(0, 8)}</strong><p>{item.direct_pickup ? `${item.source_seller_name} · direct pickup` : `${item.source_seller_name} → ${item.partner?.name || "Receiving seller pending"}`}</p></div>
          <span className={`gct-stage ${item.status}`}>{stage(item.status)}</span>
        </div>
        <BookingOrderItems items={item.items} createdAt={item.created_at}/>
        <p>{item.packing_complete ? "✓ Supplier packing confirmed" : "Waiting for supplier packing checklist"}</p>
        <small>Last updated: {dateLabel(item.updated_at || item.created_at)}</small>
        <div className="gct-actions"><Link to={`${paths[audience]}/${item.booking_id}`}>{audience === "seller" ? "View / Confirm transfer" : "Manage collection request"}</Link></div>
      </article>)}
      {!busy && shown.length === 0 && <p className="gct-empty">No eligible RoverMart seller transfers found. Supplier bookings appear after the seller accepts the order.</p>}
    </section>
    {audience !== "seller" && <p className="gct-foot"><Link to="/seller-delivery-manager/delivery-dispatch">Return to delivery dispatch</Link> after packing and collection are confirmed for all selected bookings.</p>}
  </main>;
}

export function GeneralCollectionTransferDetailPage({ audience }: { audience: Audience }) {
  const { bookingId = "" } = useParams();
  const [item, setItem] = useState<GeneralTransfer | null>(null);
  const [partners, setPartners] = useState<TransferPartner[]>([]);
  const [csrf, setCsrf] = useState("");
  const [viewerId, setViewerId] = useState("");
  const [partnerId, setPartnerId] = useState("");
  const [reason, setReason] = useState("");
  const [acknowledge, setAcknowledge] = useState(false);
  const [checkedReceiptItems, setCheckedReceiptItems] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const manager = audience !== "seller";
  const refresh = useCallback(async () => {
    if (!bookingId) return;
    try {
      const response = await loadGeneralTransfer(bookingId);
      setItem(response.transfer); setPartners(response.partners || []);
      setCsrf(response.csrf_token || ""); setViewerId(response.viewer_id || "");
      setPartnerId((prev) => prev || response.transfer.partner_seller_id || (response.partners || [])[0]?.seller_id || "");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load this booking."); }
  }, [bookingId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const perform = async (action: "request" | "change-partner" | "send" | "receive" | "decline") => {
    if (!item) return;
    if (!csrf) { setError("Security token missing. Refresh status or sign in again."); return; }
    setBusy(true); setNotice(""); setError("");
    try {
      const result = await updateGeneralTransfer(bookingId, action, csrf, {partner_seller_id: partnerId, note: reason.trim(), acknowledge_in_transit: acknowledge,
        ...(action === "receive" ? { received_items: item.items.filter(x => checkedReceiptItems[x.index]).map(x => ({index: x.index, quantity: x.quantity})) } : {})});
      setItem(result.transfer); setNotice(result.message || "Transfer updated."); setReason(""); setAcknowledge(false); setCheckedReceiptItems({});
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not update transfer."); }
    finally { setBusy(false); }
  };
  if (!item) {
    if (audience === "admin") {
      return (
        <div className="mr-admin-page">
          <div className="mr-admin-actions">
            <Link className="mr-admin-btn secondary" to={paths[audience]}>All transfers</Link>
          </div>
          {error ? <div className="mr-admin-alert danger">{error}</div> : <div className="mr-admin-skeleton" />}
        </div>
      );
    }
    return <main className="gct-shell"><Link to={paths[audience]}>All transfers</Link><p>{error || "Loading transfer…"}</p></main>;
  }
  const selected = partners.find(p => p.seller_id === partnerId);
  const isSupplier = viewerId === item.source_seller_id;
  const isReceivingSeller = Boolean(viewerId) && viewerId === item.partner_seller_id;
  const changingPartner = Boolean(item.partner_seller_id && item.partner_seller_id !== partnerId);
  if (audience === "admin") {
    return (
      <div className="mr-admin-page">
        <section className="mr-admin-page-head">
          <div>
            <span className="mr-admin-eyebrow">Collection transfer</span>
            <div className="mr-admin-actions" style={{ marginTop: 4 }}>
              <h1>Transfer {item.booking_number || item.booking_id.slice(0, 8)}</h1>
              <span className={`mr-admin-pill ${item.status === "received_at_partner" || item.status === "ready_at_source" ? "success" : item.status === "partner_declined" ? "danger" : "warning"}`}>
                {stage(item.status)}
              </span>
            </div>
          </div>
          <div className="mr-admin-actions">
            <Link className="mr-admin-btn secondary" to={paths[audience]}>All collection transfers</Link>
            <button type="button" className="mr-admin-btn secondary" onClick={() => void refresh()} disabled={busy}>Refresh status</button>
          </div>
        </section>

        {notice && <div className="mr-admin-alert success" role="status">{notice}</div>}
        {error && <div className="mr-admin-alert danger" role="alert">{error}</div>}

        <section className="mr-admin-split even">
          <article className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Supplying seller</h2>
            <p style={{ margin: 0 }}><strong>{item.source_seller_name}</strong> · Booking status: {item.booking_status}</p>
            <BookingOrderItems items={item.items} createdAt={item.created_at} />
            <p className="mr-admin-hint" style={{ margin: 0 }}>{item.packing_complete ? "✓ Supplier packing confirmed" : "Supplier must complete the full packing checklist"}</p>
          </article>
          <article className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{item.direct_pickup ? "Rider pickup · current seller" : "Receiving partner store"}</h2>
            {item.partner ? (
              <>
                <p style={{ margin: 0 }}><strong>{item.partner.name}</strong></p>
                <p style={{ margin: 0 }}>{item.partner.address || "Registered seller location"}</p>
                <small className="mr-admin-hint">GPS: {item.partner.latitude}, {item.partner.longitude}</small>
              </>
            ) : (
              <p className="mr-admin-hint">Manager must select an existing pickup seller.</p>
            )}
          </article>
        </section>

        <section className="mr-admin-card mr-admin-form">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>{item.direct_pickup ? "Direct pickup confirmed" : item.partner ? "Change receiving seller" : "Choose collection point"}</h2>
              <p>Select the original supplying seller when it is near the customer area. Otherwise choose a different partner seller and complete its transfer workflow.</p>
            </div>
          </div>

          {item.source_is_nearby ? (
            <div className="mr-admin-alert success">
              <strong>Current seller is nearby</strong>
              {item.source_delivery_area_km != null ? ` · ${item.source_delivery_area_km} km from the delivery area` : ""}. You can choose direct rider pickup from this seller.
            </div>
          ) : (
            <div className="mr-admin-alert info">
              The current seller is not verified within {item.source_nearby_radius_km ?? 15} km of the customer delivery point, or destination GPS is missing. Select another partner seller for collection.
            </div>
          )}

          <div className="mr-admin-field">
            <label>Receiving partner seller</label>
            <select
              className="mr-admin-select"
              value={partnerId}
              onChange={(e) => setPartnerId(e.target.value)}
              disabled={busy || item.assignment_locked || item.status === "received_at_partner" || item.status === "ready_at_source"}
            >
              <option value="">Select pickup seller</option>
              {partners.map((p) => (
                <option key={p.seller_id} value={p.seller_id}>
                  {p.is_source_seller ? "★ Current seller · direct pickup" : p.name} {p.delivery_area_km != null ? `· ${p.delivery_area_km} km to customer` : ""} · {p.address}
                </option>
              ))}
            </select>
          </div>

          {selected && (
            <div className={`mr-admin-alert ${selected.is_source_seller ? "success" : "info"}`}>
              {selected.is_source_seller
                ? "Direct rider pickup — current seller already holds these goods. No transfer or goods-received confirmation is necessary."
                : "Products must be sent to this partner and accepted before dispatch."}{" "}
              <span>Pickup: {selected.address} · {selected.latitude}, {selected.longitude}</span>
            </div>
          )}

          <div className="mr-admin-field">
            <label>Request note / change reason</label>
            <textarea className="mr-admin-textarea" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Instructions for product transfer / why this receiving seller was changed" />
          </div>

          {item.status === "in_transit" && changingPartner && (
            <label className="mr-admin-checkbox-card">
              <input type="checkbox" checked={acknowledge} onChange={(e) => setAcknowledge(e.target.checked)} />
              <span>Goods are in transit. I will notify the supplier and require a new sending confirmation for the revised location.</span>
            </label>
          )}

          {selected?.is_source_seller && !item.packing_complete && !item.direct_pickup && (
            <p className="mr-admin-hint" style={{ margin: 0 }}>You can confirm the pickup location now. Delivery assignment will remain blocked until the supplier completes packing.</p>
          )}

          <div>
            <button
              type="button"
              className="mr-admin-btn primary"
              disabled={busy || item.assignment_locked || !partnerId || item.status === "received_at_partner" || item.status === "ready_at_source" || (Boolean(item.partner) && !changingPartner) || (item.status === "in_transit" && !acknowledge && changingPartner)}
              onClick={() => void perform(item.partner ? "change-partner" : "request")}
            >
              {busy ? "Saving…" : item.partner ? "Update receiving seller" : selected?.is_source_seller ? "Confirm direct pickup at current seller" : "Request product collection"}
            </button>
          </div>

          {item.status === "received_at_partner" && <div className="mr-admin-alert success">Receipt is complete; the receiving location is locked so pickup routing remains correct.</div>}
          {item.status === "ready_at_source" && (
            <div className="mr-admin-alert success">
              Direct pickup confirmed. Delivery rider will collect from the supplying seller&apos;s registered store. {item.dispatch_ready ? "Packing is complete; ready for dispatch." : "Waiting for seller packing checklist before delivery assignment."}
            </div>
          )}
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Transfer tracking history</h2>
          <div className="mr-admin-list-rows">
            {[...item.events].reverse().map((e, i) => (
              <div className="mr-admin-list-row" key={`${e.at}-${i}`}>
                <div>
                  <h3>{e.type.replaceAll("_", " ")}</h3>
                  {e.note && <p>{e.note}</p>}
                </div>
                <span className="mr-admin-hint">{dateLabel(e.at)} · {e.role || "Staff"}</span>
              </div>
            ))}
            {!item.events.length && <p className="mr-admin-hint">Waiting for admin/manager collection request.</p>}
          </div>
          <p className="mr-admin-hint" style={{ margin: 0 }}>
            {item.direct_pickup ? "Direct pickup at supplying seller · no transfer required" : `Sent: ${dateLabel(item.sent_at)} · Partner accepted: ${dateLabel(item.received_at)}`}
          </p>
        </section>
      </div>
    );
  }
  return <main className="gct-shell">
    <header className="gct-head"><div><Link to={paths[audience]}>← All collection transfers</Link><h1>Transfer {item.booking_number || item.booking_id.slice(0, 8)}</h1>
      <span className={`gct-stage ${item.status}`}>{stage(item.status)}</span></div><button type="button" onClick={() => void refresh()} disabled={busy}>Refresh status</button></header>
    {notice && <div className="gct-success" role="status">{notice}</div>}
    {error && <div className="gct-error" role="alert">{error}</div>}
    <section className="gct-grid">
      <article className="gct-card"><h2>Supplying seller</h2><p><strong>{item.source_seller_name}</strong></p><p>Booking status: {item.booking_status}</p>
        <BookingOrderItems items={item.items} createdAt={item.created_at}/><p>{item.packing_complete ? "✓ Supplier packing confirmed" : "Supplier must complete the full packing checklist"}</p></article>
      <article className="gct-card"><h2>{item.direct_pickup ? "Rider pickup · current seller" : "Receiving partner store"}</h2>{item.partner ? <><p><strong>{item.partner.name}</strong></p><p>{item.partner.address || "Registered seller location"}</p><small>GPS: {item.partner.latitude}, {item.partner.longitude}</small></> : <p>Manager must select an existing pickup seller.</p>}</article>
    </section>
    {manager && <section className="gct-card">
      <h2>{item.direct_pickup ? "Direct pickup confirmed" : item.partner ? "Change receiving seller" : "Choose collection point"}</h2>
      <p>Select the original supplying seller when it is near the customer area. Delivery will collect directly from that store, with no transfer or receiving confirmation. Otherwise choose a different partner seller and complete its transfer workflow.</p>
      {item.source_is_nearby ? <p className="gct-success"><strong>Current seller is nearby</strong>{item.source_delivery_area_km != null ? ` · ${item.source_delivery_area_km} km from the delivery area` : ""}. You can choose direct rider pickup from this seller.</p> : <p className="gct-hint">The current seller is not verified within {item.source_nearby_radius_km ?? 15} km of the customer delivery point, or destination GPS is missing. Select another partner seller for collection.</p>}
      <label className="gct-field">Receiving partner seller
        <select value={partnerId} onChange={e => setPartnerId(e.target.value)} disabled={busy || item.assignment_locked || item.status === "received_at_partner" || item.status === "ready_at_source"}>
          <option value="">Select pickup seller</option>
          {partners.map(p => <option key={p.seller_id} value={p.seller_id}>{p.is_source_seller ? "★ Current seller · direct pickup" : p.name} {p.delivery_area_km != null ? `· ${p.delivery_area_km} km to customer` : ""} · {p.address}</option>)}
        </select>
      </label>
      {selected && <p className={selected.is_source_seller ? "gct-success" : "gct-hint"}>{selected.is_source_seller ? "Direct rider pickup — current seller already holds these goods. No transfer or goods-received confirmation is necessary." : "Products must be sent to this partner and accepted before dispatch."}<span> Pickup: {selected.address} · {selected.latitude}, {selected.longitude}</span></p>}
      <label className="gct-field">Request note / change reason
        <textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="Instructions for product transfer / why this receiving seller was changed" />
      </label>
      {item.status === "in_transit" && changingPartner && <label className="gct-warning"><input type="checkbox" checked={acknowledge} onChange={e => setAcknowledge(e.target.checked)} /> Goods are in transit. I will notify the supplier and require a new sending confirmation for the revised location.</label>}
      {selected?.is_source_seller && !item.packing_complete && !item.direct_pickup && <p className="gct-hint">You can confirm the pickup location now. Delivery assignment will remain blocked until the supplier completes packing.</p>}
      <button type="button" disabled={busy || item.assignment_locked || !partnerId || item.status === "received_at_partner" || item.status === "ready_at_source" || (Boolean(item.partner) && !changingPartner) || (item.status === "in_transit" && !acknowledge && changingPartner)}
        onClick={() => void perform(item.partner ? "change-partner" : "request")}>{busy ? "Saving…" : item.partner ? "Update receiving seller" : selected?.is_source_seller ? "Confirm direct pickup at current seller" : "Request product collection"}</button>
      {item.status === "received_at_partner" && <p className="gct-success">Receipt is complete; the receiving location is locked so pickup routing remains correct.</p>}
      {item.status === "ready_at_source" && <p className="gct-success">Direct pickup confirmed. Delivery rider will collect from the supplying seller's registered store. No goods transfer is required. {item.dispatch_ready ? "Packing is complete; ready for dispatch." : "Waiting for seller packing checklist before delivery assignment."}</p>}
    </section>}
    {audience === "seller" && <section className="gct-card"><h2>Supplier / partner actions</h2>
      <p>If the pickup is at another partner, the supplier marks goods sent and the receiving partner confirms the quantities. If the current seller is the pickup location, the delivery rider collects the products directly.</p>
      <label className="gct-field">Shipping or receiving note
        <textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} placeholder="Transport reference, condition of goods, or reason for rejection" /></label>
      {isSupplier && item.status === "collection_requested" && <><Link to={`/seller/bookings/${encodeURIComponent(bookingId)}`}>Open original order packing checklist</Link><button disabled={busy || item.assignment_locked || !item.packing_complete} onClick={() => void perform("send")}>Mark products sent to partner</button></>}
      {isReceivingSeller && item.status === "in_transit" && <>
        <div className="gct-receipt-checklist"><strong>Verify each delivered item and quantity:</strong>
          {item.items.map(x => <label key={x.index} className="gct-check-row"><input type="checkbox" checked={Boolean(checkedReceiptItems[x.index])} onChange={e => setCheckedReceiptItems(prev => ({...prev,[x.index]:e.target.checked}))}/>
            <span>{x.name} · {x.quantity} unit(s) physically received</span>
          </label>)}
        </div>
        <div className="gct-actions"><button disabled={busy || item.assignment_locked || !item.items.length || item.items.some(x => !checkedReceiptItems[x.index])} onClick={() => void perform("receive")}>Accept all verified items</button><button className="gct-danger-button" disabled={busy || item.assignment_locked || !reason.trim()} onClick={() => void perform("decline")}>Reject missing/damaged items</button></div>
      </>}
      {!isSupplier && !isReceivingSeller && <p className="gct-hint">This booking is not assigned to your seller account as supplier or receiving partner.</p>}
      {item.status === "awaiting_manager_request" && <p className="gct-hint">Awaiting collection instructions from the Delivery Manager or Admin.</p>}
      {item.status === "in_transit" && isSupplier && <p className="gct-hint">You marked the products sent. Awaiting receiving partner acceptance.</p>}
      {item.status === "collection_requested" && isReceivingSeller && <p className="gct-hint">Waiting for supplier to send products to your store.</p>}
      {item.status === "partner_declined" && <p className="gct-warning">Receiving partner declined. The manager must choose a new receiving seller and issue a fresh request.</p>}
      {item.status === "received_at_partner" && <p className="gct-success">Products accepted. Delivery dispatch can now collect from this partner store.</p>}
      {item.status === "ready_at_source" && <p className="gct-success">Your store is the selected direct collection point. {item.packing_complete ? "Keep the packed products ready for collection." : "Complete the full packing checklist before delivery can be assigned."} {!item.packing_complete && isSupplier && <Link to={`/seller/bookings/${encodeURIComponent(bookingId)}`}>Open packing checklist</Link>}</p>}
      <p className="gct-hint">Partner transfers require separate sender and receiver confirmation. Direct collection at the supplying seller skips that unnecessary step, but rider eligibility checks remain in force.</p>
    </section>}
    <section className="gct-card"><h2>Transfer tracking history</h2>
      <ol className="gct-history">{[...item.events].reverse().map((e, i) => <li key={`${e.at}-${i}`}><strong>{e.type.replaceAll("_", " ")}</strong><span>{dateLabel(e.at)} · {e.role || "Staff"}</span>{e.note && <p>{e.note}</p>}</li>)}
        {!item.events.length && <li>Waiting for admin/manager collection request.</li>}</ol>
      <p>{item.direct_pickup ? "Direct pickup at supplying seller · no transfer required" : `Sent: ${dateLabel(item.sent_at)} · Partner accepted: ${dateLabel(item.received_at)}`}</p>
    </section>
    <div className="gct-actions"><Link to={paths[audience]}>Back to transfers</Link>{audience === "seller" && isSupplier && <Link to={`/seller/bookings/${bookingId}`}>Open original booking</Link>}</div>
  </main>;
}
