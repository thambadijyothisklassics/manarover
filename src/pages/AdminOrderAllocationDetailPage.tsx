import {
  OrderCancellationPanel,
  BookingLifecycleBadge,
  CancellationBadges,
} from "../components/OrderCancellationPanel";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  errorText,
  isAuthenticationError,
  isCsrfError,
  loadAdminAllocation,
  type AllocationResponse,
  updateAdminBookingStatus,
  updateAdminSettlement,
} from "../services/nearbyFulfillmentApi";

function title(value: unknown): string {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AdminOrderAllocationDetailPage() {
  const { orderId = "" } = useParams();
  const [data, setData] = useState<AllocationResponse | null>(null);
  const [notice, setNotice] = useState("");
  const [cancelPanelKey, setCancelPanelKey] = useState(0);
  const [working, setWorking] = useState("");
  const [settlements, setSettlements] = useState<Record<string, string>>({});
  const [settlementNotes, setSettlementNotes] = useState<Record<string, string>>({});
  const [statusDraft, setStatusDraft] = useState<Record<string, string>>({});

  async function load() {
    try {
      setData(await loadAdminAllocation(orderId));
      setSettlements({});
      setStatusDraft({});
      setSettlementNotes({});
    } catch (error) {
      if (isAuthenticationError(error)) {
        window.location.assign(`/react/login?next=/admin/order-allocations/${orderId}`);
        return;
      }
      setNotice(errorText(error, "Unable to load allocation."));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  async function changeStatus(bookingId: string, status: string) {
    if (!data?.csrf_token) return;
    setWorking(bookingId);
    try {
      await updateAdminBookingStatus(bookingId, data.csrf_token, status);
      await load();
      setNotice("Booking status updated.");
    } catch (error) {
      if (isCsrfError(error)) return window.location.reload();
      setNotice(errorText(error, "Unable to update status."));
    } finally {
      setWorking("");
    }
  }

  async function changeSettlement(bookingId: string, status: string) {
    if (!data?.csrf_token) {
      setNotice("Security token unavailable. Refresh and retry.");
      return;
    }
    if (!status) {
      setNotice("Select settlement status.");
      return;
    }
    const booking = data.bookings?.find((b) => b.id === bookingId);
    if (booking?.status === "cancelled" && !["cancelled", "on_hold"].includes(status)) {
      setNotice("Select Cancelled (closed without payout) or On Hold (reconciliation required).");
      return;
    }
    if (
      booking?.status === "cancelled" &&
      status === "cancelled" &&
      booking.settlement_status !== "cancelled" &&
      (settlementNotes[bookingId] || "").trim().length < 5
    ) {
      setNotice(
        "Enter a reconciliation note confirming no payout or that the previous payout was reconciled.",
      );
      return;
    }
    setWorking(bookingId);
    try {
      await updateAdminSettlement(bookingId, data.csrf_token, {
        settlement_status: status,
        settlement_note: settlementNotes[bookingId] || undefined,
      });
      await load();
      setNotice("Settlement status updated.");
    } catch (error) {
      if (isCsrfError(error)) return window.location.reload();
      setNotice(errorText(error, "Unable to update settlement."));
    } finally {
      setWorking("");
    }
  }

  if (!data?.order) {
    return (
      <div className="mr-admin-skeleton-grid" role="status">
        <div className="mr-admin-skeleton" />
        {notice && <div className="mr-admin-alert danger">{notice}</div>}
      </div>
    );
  }

  return (
    <>
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Allocation Detail</span>
          <h1>{data.order.order_number || data.order.id}</h1>
          <p>{data.order.customer_name || data.order.user_email || "Customer order"}</p>
        </div>
        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin/order-allocations">
            All Allocations
          </Link>
          {!["cancelled", "canceled", "refunded"].includes(
            String(data.order.status || "").toLowerCase(),
          ) && (
            <a
              className="mr-admin-btn danger"
              href="#allocation-cancellation"
              onClick={() => setCancelPanelKey((v) => v + 1)}
            >
              {data.order.order_cancellation?.request_status === "requested"
                ? "Review cancellation request"
                : "Cancel order directly"}
            </a>
          )}
        </div>
      </section>

      <div id="allocation-cancellation">
        <OrderCancellationPanel
          key={`${orderId}-${cancelPanelKey}`}
          defaultOpen
          recordId={orderId}
          kind="order"
          role="admin"
          status={data.order.status}
          initial={data.order.order_cancellation}
          onChanged={load}
        />
      </div>

      {notice && <div className="mr-admin-alert info">{notice}</div>}

      <section style={{ display: "grid", gap: 16 }}>
        {(data.bookings || []).map((booking) => (
          <article className="mr-admin-card" key={booking.id}>
            <div className="mr-admin-card-head">
              <div>
                <span className="mr-admin-eyebrow">{booking.booking_number}</span>
                <h2 style={{ fontSize: 17 }}>
                  {booking.business_name || booking.seller_name || "Seller"}
                </h2>
                <p>
                  Allocation ID: {booking.id} · {booking.item_count || 0} item(s) ·{" "}
                  {booking.distance_km ?? "—"} km
                </p>
              </div>
              <div className="mr-admin-actions">
                <BookingLifecycleBadge status={booking.status} />
                <CancellationBadges value={booking.order_cancellation} />
                <span className="mr-admin-pill neutral">{title(booking.status)}</span>
                <span
                  className={`mr-admin-pill ${
                    booking.order_cancellation?.refund_status === "refunded"
                      ? "success"
                      : "warning"
                  }`}
                >
                  Payment:{" "}
                  {booking.order_cancellation?.refund_status === "refunded"
                    ? "Refunded"
                    : title(booking.payment_status)}
                </span>
                <strong style={{ fontSize: 16, fontVariantNumeric: "tabular-nums" }}>
                  {data.currency_symbol || "₹"}
                  {Number(booking.seller_payable_amount || 0).toFixed(2)}
                </strong>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
                marginBottom: 14,
              }}
            >
              <strong style={{ fontSize: 13 }}>Customer refund status:</strong>
              <span
                className={`mr-admin-pill ${
                  (booking.order_cancellation?.refund_status ||
                    data.order?.order_cancellation?.refund_status) === "refunded"
                    ? "success"
                    : "warning"
                }`}
              >
                {title(
                  booking.order_cancellation?.refund_status ||
                    data.order?.order_cancellation?.refund_status ||
                    "not_assessed",
                )}
              </span>
              <a
                href="#allocation-cancellation"
                onClick={() => setCancelPanelKey((v) => v + 1)}
                className="mr-admin-btn secondary sm"
              >
                Update refund status
              </a>
            </div>

            <div className="mr-admin-form-grid">
              <div className="mr-admin-field">
                <label>Booking status</label>
                <select
                  className="mr-admin-select"
                  value={statusDraft[booking.id] ?? booking.status}
                  disabled={working === booking.id || booking.status === "cancelled"}
                  onChange={(event) =>
                    setStatusDraft((v) => ({ ...v, [booking.id]: event.target.value }))
                  }
                >
                  {Array.from(
                    new Set([
                      booking.status,
                      ...(data.allowed_booking_statuses || []),
                      "cancelled",
                    ]),
                  ).map((status) => (
                    <option key={status} value={status}>
                      {title(status)}
                    </option>
                  ))}
                </select>
                {(statusDraft[booking.id] ?? booking.status) === "cancelled" &&
                booking.status !== "cancelled" ? (
                  <a
                    href="#allocation-cancellation"
                    onClick={() => setCancelPanelKey((v) => v + 1)}
                    className="mr-admin-btn danger sm"
                  >
                    Review and cancel order
                  </a>
                ) : (
                  <button
                    type="button"
                    className="mr-admin-btn secondary sm"
                    disabled={
                      working === booking.id ||
                      !statusDraft[booking.id] ||
                      statusDraft[booking.id] === booking.status ||
                      booking.status === "cancelled"
                    }
                    onClick={() => void changeStatus(booking.id, statusDraft[booking.id])}
                  >
                    Save booking status
                  </button>
                )}
              </div>

              <div className="mr-admin-field">
                <label>
                  Seller settlement status (Current:{" "}
                  {booking.settlement_status === "cancelled" &&
                  (booking.order_cancellation?.refund_status ||
                    data.order?.order_cancellation?.refund_status) === "refunded"
                    ? "Refunded — settlement closed"
                    : title(booking.settlement_status)}
                  )
                </label>
                <select
                  className="mr-admin-select"
                  value={settlements[booking.id] ?? booking.settlement_status}
                  disabled={
                    working === booking.id ||
                    booking.order_cancellation?.request_status === "requested"
                  }
                  onChange={(event) =>
                    setSettlements((v) => ({ ...v, [booking.id]: event.target.value }))
                  }
                >
                  {Array.from(
                    new Set([
                      booking.settlement_status,
                      ...(booking.status === "cancelled"
                        ? ["cancelled", "on_hold"]
                        : (data.allowed_settlement_statuses || []).filter(
                            (s) => s !== "cancelled",
                          )),
                    ]),
                  ).map((status) => (
                    <option
                      key={status}
                      value={status}
                      disabled={
                        booking.status === "cancelled" &&
                        !["cancelled", "on_hold"].includes(status)
                      }
                    >
                      {status === "cancelled"
                        ? (booking.order_cancellation?.refund_status ||
                            data.order?.order_cancellation?.refund_status) === "refunded"
                          ? "Refunded — settlement closed"
                          : "Cancelled — closed without payout"
                        : status === "on_hold"
                          ? "On Hold — reconcile payout"
                          : title(status)}
                    </option>
                  ))}
                </select>
                {booking.status === "cancelled" && (
                  <>
                    <small className="mr-admin-hint">
                      Customer refund and seller settlement are separate. Close settlement
                      only after reconciling any previous payout.
                    </small>
                    <input
                      className="mr-admin-input"
                      placeholder="Settlement reconciliation note"
                      value={settlementNotes[booking.id] || ""}
                      onChange={(e) =>
                        setSettlementNotes((v) => ({
                          ...v,
                          [booking.id]: e.target.value,
                        }))
                      }
                    />
                  </>
                )}
                <button
                  type="button"
                  className="mr-admin-btn primary sm"
                  disabled={
                    working === booking.id ||
                    booking.order_cancellation?.request_status === "requested"
                  }
                  onClick={() =>
                    void changeSettlement(
                      booking.id,
                      settlements[booking.id] ?? booking.settlement_status,
                    )
                  }
                >
                  Save settlement status
                </button>
              </div>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
