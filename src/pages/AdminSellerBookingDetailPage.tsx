import { OrderCancellationPanel } from "../components/OrderCancellationPanel";
import {
  useEffect,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
} from "react-router-dom";

import {
  bookingErrorMessage,
  isBookingAuthenticationError,
  loadAdminSellerBooking,
  type BookingNotificationResponse,
} from "../services/bookingNotificationsApi";

function label(value: unknown): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase(),
    );
}

function money(
  value: unknown,
  symbol: string,
): string {
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

export function AdminSellerBookingDetailPage() {
  const { bookingId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const [data, setData] =
    useState<BookingNotificationResponse | null>(
      null,
    );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError("");

      try {
        const response =
          await loadAdminSellerBooking(
            bookingId,
          );

        if (!cancelled) {
          setData(response);
        }
      } catch (requestError) {
        if (
          isBookingAuthenticationError(
            requestError,
          )
        ) {
          navigate(
            `/react/login?next=${encodeURIComponent(
              location.pathname,
            )}`,
            { replace: true },
          );
          return;
        }

        if (!cancelled) {
          setError(
            bookingErrorMessage(
              requestError,
              "Unable to load the seller booking.",
            ),
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [
    bookingId,
    location.pathname,
    navigate,
  ]);

  if (loading) {
    return (
      <div className="mr-admin-page">
        <div className="mr-admin-skeleton" />
      </div>
    );
  }

  if (error || !data?.booking) {
    return (
      <div className="mr-admin-page">
        <section className="mr-admin-empty">
          <h1>Booking unavailable</h1>
          <p>{error || "The seller booking was not found."}</p>
          <Link className="mr-admin-btn secondary" to="/admin/seller-bookings">
            Back to Admin Bookings
          </Link>
        </section>
      </div>
    );
  }

  const booking = data.booking;
  const order = data.order;
  const address = booking.delivery_address || {};
  const currency = data.currency_symbol || "₹";

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Administrator booking review</span>
          <div className="mr-admin-actions" style={{ marginTop: 4 }}>
            <h1>{booking.booking_number}</h1>
            {booking.is_new && <span className="mr-admin-pill red">New Booking</span>}
          </div>
          <p>
            Parent order: {booking.parent_order_number} · Seller: {booking.business_name || booking.seller_name || "Seller"}
          </p>
        </div>

        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin/seller-bookings">
            Back to Admin Bookings
          </Link>
          {order?.id && (
            <Link className="mr-admin-btn primary" to={`/admin/order-allocations/${order.id}`}>
              Open Full Allocation
            </Link>
          )}
        </div>
      </section>

      <OrderCancellationPanel
        recordId={bookingId}
        role="admin"
        status={booking.status}
        deliveryStatus={booking.delivery_status}
        initial={booking.order_cancellation}
        onChanged={() => window.location.reload()}
      />

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Booking Status</span>
          <strong style={{ fontSize: 18 }}>{label(booking.status || "assigned")}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Payment</span>
          <strong style={{ fontSize: 18 }}>{label(booking.payment_status || "pending")}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Payment Method</span>
          <strong style={{ fontSize: 18 }}>{label(booking.payment_method || "cash_on_delivery")}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Seller Payable</span>
          <strong style={{ fontSize: 18 }}>{money(booking.seller_payable_amount ?? booking.subtotal, currency)}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Settlement</span>
          <strong style={{ fontSize: 18 }}>{label(booking.settlement_status || "pending_payment")}</strong>
        </article>
      </section>

      <div className="mr-admin-split">
        <div className="mr-admin-stack">
          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <h2>Assigned Products</h2>
            </div>

            <div className="mr-admin-list-rows">
              {(booking.items || []).map((item, index) => (
                <article className="mr-admin-list-row" key={`${String(item.name || "item")}-${index}`}>
                  <div>
                    <h3>{String(item.name || "Product")}</h3>
                    <p>
                      {String(item.category_name || "")}
                      {item.size ? ` · ${String(item.size)}` : ""}
                    </p>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span className="mr-admin-hint" style={{ display: "block" }}>
                      {Number(item.quantity || 0)} × {money(item.price, currency)}
                    </span>
                    <strong>{money(item.subtotal, currency)}</strong>
                  </div>
                </article>
              ))}

              {!booking.items?.length && (
                <div className="mr-admin-empty">
                  <h3>No assigned products</h3>
                </div>
              )}
            </div>
          </section>

          <section className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Customer Delivery</h2>
            <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5 }}>
              <strong>{String(address.recipient_name || booking.customer_name || "Customer")}</strong>
              <br />
              {String(address.address_line1 || "")}
              {address.address_line2 ? `, ${String(address.address_line2)}` : ""}
              <br />
              {String(address.city || "")}
              {address.city && address.state ? ", " : ""}
              {String(address.state || "")}
              {address.postal_code ? ` — ${String(address.postal_code)}` : ""}
            </p>
            <p style={{ margin: 0, fontSize: 13.5 }}>
              <strong>Phone:</strong> {String(address.phone || booking.customer_phone || "—")}
            </p>
          </section>
        </div>

        <aside className="mr-admin-card mr-admin-stack mr-admin-sticky">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Administrator Actions</h2>
          <p className="mr-admin-hint" style={{ margin: 0 }}>
            Use the full allocation page to update fulfilment status, settlement reference, and settlement state.
          </p>
          {order?.id && (
            <Link className="mr-admin-btn primary" to={`/admin/order-allocations/${order.id}`}>
              Manage Allocation
            </Link>
          )}
          <dl className="mr-admin-kv">
            <div>
              <dt>Allocated Units</dt>
              <dd>{Number(booking.item_count || 0)}</dd>
            </div>
            <div>
              <dt>Distance</dt>
              <dd>{Number(booking.distance_km || 0).toFixed(2)} km</dd>
            </div>
            <div>
              <dt>Subtotal</dt>
              <dd>{money(booking.subtotal, currency)}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
