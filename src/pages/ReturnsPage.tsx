import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AdminCancellationQueue,
  OrderCancellationPanel,
} from "../components/OrderCancellationPanel";
import { ReturnCollectionPanel } from "../components/ReturnCollectionPanel";

const API = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
type Entry = { order_id: string; order_number?: string; booking_id: string; status?: string };

function SellerReturns() {
  const [rows, setRows] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const r = await fetch(API + "/react/api/order-cancellations/seller/queue", {
        credentials: "include",
        cache: "no-store",
      });
      const v = await r.json();
      if (!r.ok || !v.success) throw new Error(v.message || "Unable to load returns");
      setRows(v.cases || []);
      setError("");
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <section className="seller-returns-page" aria-label="Seller returns and cancellations">
      <div className="seller-returns-toolbar">
        <div>
          <strong>Cancellation and return requests</strong>
          <span>Review submitted cases and supporting refund details.</span>
        </div>
        <button type="button" className="oc-button" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      {error && <p className="oc-error">{error}</p>}
      {loading ? (
        <p>Loading…</p>
      ) : !rows.length ? (
        <p>No cancellation or return requests.</p>
      ) : (
        rows.map((r) => (
          <article key={r.booking_id} className="oc-queue-row">
            <h3>{r.order_number || r.order_id}</h3>
            <OrderCancellationPanel
              recordId={r.booking_id}
              role="seller"
              status={r.status}
              defaultOpen
              onChanged={load}
            />
          </article>
        ))
      )}
    </section>
  );
}

export function ReturnsPage({ audience }: { audience: "admin" | "seller" | "manager" }) {
  if (audience === "admin") {
    return (
      <>
        <section className="mr-admin-page-head">
          <div>
            <span className="mr-admin-eyebrow">Commerce · Returns</span>
            <h1>Returns &amp; Cancellations</h1>
            <p>
              Inspect customer cancellation requests, approve or decline return windows,
              and coordinate refund assessment across orders.
            </p>
          </div>
          <Link className="mr-admin-btn secondary" to="/admin/order-allocations">
            Open All Orders
          </Link>
        </section>

        <AdminCancellationQueue />
      </>
    );
  }

  return (
    <>
      <section className="mr-admin-page-head seller-returns-heading">
        <div>
          <span className="mr-admin-eyebrow">Orders &amp; Fulfilment</span>
          <h1>{audience === "manager" ? "Customer Return Collections" : "Returns & Cancellations"}</h1>
          <p>
            {audience === "manager"
              ? "Coordinate customer pickups, seller handovers, and return collection progress."
              : "Review cancellation requests, return approvals, refund progress, and supporting evidence."}
          </p>
        </div>
        {audience === "seller" && (
          <Link className="mr-admin-btn secondary" to="/seller/bookings">
            Open bookings
          </Link>
        )}
      </section>
      {audience === "manager" ? <ReturnCollectionPanel /> : <SellerReturns />}
    </>
  );
}
