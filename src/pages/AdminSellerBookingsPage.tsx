import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardList, Eye } from "lucide-react";

import {
  AdminCancellationQueue,
  BookingLifecycleBadge,
  CancellationBadges,
} from "../components/OrderCancellationPanel";
import {
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSortButton,
  AdminStatusBadge,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  bookingErrorMessage,
  isBookingAuthenticationError,
  loadAdminSellerBookings,
  type BookingNotificationResponse,
  type SellerBookingNotification,
} from "../services/bookingNotificationsApi";

function money(value: unknown, symbol: string): string {
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

interface SummaryFilter {
  key: string;
  label: string;
  value: number;
  tone?: string;
}

type BookingSortKey = "booking" | "seller" | "customer" | "subtotal" | "distance" | "status";

export function AdminSellerBookingsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const statusFilter = searchParams.get("status") || "all";

  const [data, setData] = useState<BookingNotificationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [paymentFilter, setPaymentFilter] = useState("all");
  const reqSeqRef = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const response = await loadAdminSellerBookings(statusFilter);
        if (seq !== reqSeqRef.current) return;
        setData(response);
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (isBookingAuthenticationError(requestError)) {
          navigate(
            `/react/login?next=${encodeURIComponent(location.pathname + location.search)}`,
            { replace: true },
          );
          return;
        }
        setError(bookingErrorMessage(requestError, "Unable to load seller bookings."));
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [location.pathname, location.search, navigate, statusFilter],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  const summaryFilters = useMemo<SummaryFilter[]>(() => {
    const summary = data?.summary || {};
    return [
      { key: "all", label: "All bookings", value: Number(summary.total_count || 0) },
      { key: "new", label: "New bookings", value: Number(summary.new_count || 0), tone: "new" },
      { key: "active", label: "Active", value: Number(summary.active_count || 0) },
      {
        key: "payment_waiting",
        label: "Payment waiting",
        value: Number(summary.payment_waiting_count || 0),
        tone: "warning",
      },
      {
        key: "completed",
        label: "Completed",
        value: Number(summary.completed_count || 0),
        tone: "success",
      },
    ];
  }, [data?.summary]);

  function selectFilter(key: string) {
    if (key === "all") setSearchParams({});
    else setSearchParams({ status: key });
  }

  const bookings = useMemo(() => (data?.bookings || []) as SellerBookingNotification[], [data?.bookings]);
  const currency = data?.currency_symbol || "₹";

  const filteredBookings = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (paymentFilter !== "all" && String(b.payment_status || "").toLowerCase() !== paymentFilter) {
        return false;
      }
      if (!q) return true;
      return `${b.booking_number} ${b.parent_order_number} ${b.business_name || ""} ${
        b.seller_name || ""
      } ${b.customer_name || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [bookings, debouncedSearch, paymentFilter]);

  const table = useTableControls<SellerBookingNotification, BookingSortKey>({
    rows: filteredBookings,
    getRowId: (b) => b.id,
    initialPageSize: 10,
    resetKey: `${statusFilter}:${debouncedSearch}:${paymentFilter}`,
    sortAccessors: {
      booking: (b) => b.booking_number,
      seller: (b) => b.business_name || b.seller_name || "",
      customer: (b) => b.customer_name || "",
      subtotal: (b) => Number(b.subtotal || 0),
      distance: (b) => Number(b.distance_km || 0),
      status: (b) => b.status || "",
    },
  });

  const hasActiveFilters = Boolean(
    searchInput.trim() || paymentFilter !== "all" || statusFilter !== "all",
  );

  function resetAll() {
    setSearchInput("");
    setPaymentFilter("all");
    if (statusFilter !== "all") setSearchParams({});
  }


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Commerce · Seller Allocations"
        title="Seller Bookings"
        description="Review seller allocations, payment status, fulfilment progress, and split order metrics."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <AdminCancellationQueue onChanged={() => void load(true)} />

      <section className="mr-admin-filter-tiles" aria-label="Booking queue summary filters">
        {summaryFilters.map((filter) => (
          <button
            key={filter.key}
            className={`mr-admin-filter-tile ${statusFilter === filter.key ? "is-active" : ""}`}
            type="button"
            onClick={() => selectFilter(filter.key)}
          >
            <strong>{filter.value}</strong>
            <span>{filter.label}</span>
          </button>
        ))}
      </section>

      <AdminFilterToolbar
        searchId="sb-search"
        searchLabel="Search booking, seller, order, or customer"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Booking #, order #, seller, customer…"
        hasActiveFilters={hasActiveFilters}
        onReset={resetAll}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${filteredBookings.length} of ${bookings.length} bookings`}
        filters={
          <div className="mr-admin-field" style={{ minWidth: 165 }}>
            <label htmlFor="sb-payment">Payment status</label>
            <select
              id="sb-payment"
              className="mr-admin-select"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
            >
              <option value="all">All payment statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending</option>
              <option value="cod_pending">COD Pending</option>
            </select>
          </div>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />


      {loading && !data ? (
        <AdminLoadingSkeleton rows={4} />
      ) : table.pagedRows.length > 0 ? (
        <>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>
                    <AdminSortButton
                      label="Booking / Order"
                      column="booking"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Seller"
                      column="seller"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Customer"
                      column="customer"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Distance"
                      column="distance"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Subtotal"
                      column="subtotal"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Payment / Settlement</th>
                  <th>
                    <AdminSortButton
                      label="Status"
                      column="status"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((booking) => (
                  <tr key={booking.id}>
                    <td>
                      <strong>{booking.booking_number}</strong>
                      <small>Order: {booking.parent_order_number || "—"}</small>
                      {booking.is_new && (
                        <span className="mr-admin-pill red" style={{ marginTop: 3 }}>
                          New Booking
                        </span>
                      )}
                    </td>
                    <td>
                      <strong>{booking.business_name || booking.seller_name || "Seller"}</strong>
                      <small>{Number(booking.item_count || 0)} allocated unit(s)</small>
                    </td>
                    <td>{booking.customer_name || "Customer"}</td>
                    <td>{Number(booking.distance_km || 0).toFixed(2)} km</td>
                    <td>
                      <strong>{money(booking.subtotal, currency)}</strong>
                      <small>{humanizeLabel(booking.payment_method || "cash_on_delivery")}</small>
                    </td>
                    <td>
                      <AdminStatusBadge status={booking.payment_status || "pending"} />
                      <small>{humanizeLabel(booking.settlement_status || "pending_payment")}</small>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                        <BookingLifecycleBadge
                          status={booking.status}
                          deliveryStatus={booking.delivery_status}
                        />
                        <CancellationBadges value={booking.order_cancellation} />
                        <AdminStatusBadge status={booking.status || "assigned"} />
                      </div>
                    </td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Open",
                          to: `/admin/seller-bookings/${encodeURIComponent(booking.id)}`,
                        }}
                        items={[
                          {
                            id: "review",
                            label: "Review Booking Detail",
                            icon: <Eye size={14} />,
                            to: `/admin/seller-bookings/${encodeURIComponent(booking.id)}`,
                          },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <AdminPagination
            totalItems={table.totalItems}
            page={table.page}
            pageSize={table.pageSize}
            onPageChange={table.setPage}
            onPageSizeChange={table.setPageSize}
            itemLabel="bookings"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<ClipboardList size={24} />}
          title={statusFilter === "new" ? "No unread new bookings" : "No seller bookings found"}
          description={
            hasActiveFilters
              ? "Adjust your search or status filter to locate bookings."
              : "Seller bookings will appear here after customer orders are allocated."
          }
          action={
            hasActiveFilters ? (
              <button type="button" className="mr-admin-btn secondary sm" onClick={resetAll}>
                Reset Filters
              </button>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
