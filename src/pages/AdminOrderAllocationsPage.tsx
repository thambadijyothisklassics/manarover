import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, ShoppingBag } from "lucide-react";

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
  formatInr,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  errorText,
  isAuthenticationError,
  loadAdminAllocations,
  type AllocationResponse,
} from "../services/nearbyFulfillmentApi";

type AllocationOrder = NonNullable<AllocationResponse["orders"]>[number];

type AllocationSortKey = "order" | "customer" | "splits" | "fulfilment" | "payment";

export function AdminOrderAllocationsPage() {
  const [data, setData] = useState<AllocationResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentFilter, setPaymentFilter] = useState("all");
  const reqSeqRef = useRef(0);

  const reload = useCallback((silent = false) => {
    const seq = ++reqSeqRef.current;
    if (silent) setRefreshing(true);
    else setLoading(true);
    setError("");

    loadAdminAllocations()
      .then((res) => {
        if (seq !== reqSeqRef.current) return;
        setData(res);
      })
      .catch((requestError) => {
        if (seq !== reqSeqRef.current) return;
        if (isAuthenticationError(requestError)) {
          window.location.assign("/react/login?next=/admin/order-allocations");
          return;
        }
        setError(errorText(requestError, "Unable to load allocations."));
      })
      .finally(() => {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      });
  }, []);

  useEffect(() => {
    reload(false);
    const timer = window.setInterval(() => reload(true), 20000);
    return () => window.clearInterval(timer);
  }, [reload]);

  const summary = data?.summary || {};
  const orders = useMemo(() => (data?.orders || []) as AllocationOrder[], [data?.orders]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return orders.filter((order) => {
      const st = String(
        order.status === "cancelled"
          ? "cancelled"
          : order.fulfillment_status || order.fulfillment?.status || order.status || "",
      ).toLowerCase();
      if (statusFilter !== "all" && !st.includes(statusFilter)) return false;

      const pay = String(order.payment_status || "").toLowerCase();
      if (paymentFilter !== "all" && !pay.includes(paymentFilter)) return false;

      if (!q) return true;
      return `${order.order_number || order.id} ${order.customer_name || ""} ${
        order.user_email || ""
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, orders, paymentFilter, statusFilter]);

  const table = useTableControls<AllocationOrder, AllocationSortKey>({
    rows: filtered,
    getRowId: (order) => order.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${statusFilter}:${paymentFilter}`,
    sortAccessors: {
      order: (o) => String(o.order_number || o.id),
      customer: (o) => String(o.customer_name || o.user_email || ""),
      splits: (o) => Number(o.seller_booking_count || o.fulfillment?.seller_count || 0),
      fulfilment: (o) =>
        String(
          o.status === "cancelled"
            ? "cancelled"
            : o.fulfillment_status || o.fulfillment?.status || "",
        ),
      payment: (o) => String(o.payment_status || ""),
    },
  });

  const hasActiveFilters = Boolean(
    searchInput.trim() || statusFilter !== "all" || paymentFilter !== "all",
  );

  function resetFilters() {
    setSearchInput("");
    setStatusFilter("all");
    setPaymentFilter("all");
  }


  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (searchInput.trim()) {
    activeChips.push({
      key: "q",
      label: `Search: "${searchInput.trim()}"`,
      onClear: () => setSearchInput(""),
    });
  }
  if (statusFilter !== "all") {
    activeChips.push({
      key: "status",
      label: `Fulfilment: ${humanizeLabel(statusFilter)}`,
      onClear: () => setStatusFilter("all"),
    });
  }
  if (paymentFilter !== "all") {
    activeChips.push({
      key: "payment",
      label: `Payment: ${humanizeLabel(paymentFilter)}`,
      onClear: () => setPaymentFilter("all"),
    });
  }

  return (
    <>
      <AdminPageHeader
        eyebrow="Commerce · Orders"
        title="Order Allocations"
        description="Review split seller assignments, payments, fulfilment status, and settlements across all orders."
        actions={
          <>
            <Link className="mr-admin-btn secondary sm" to="/admin/general-orders">
              RoverMart
            </Link>
            <Link className="mr-admin-btn primary sm" to="/admin/nearby-sellers">
              Nearby Diagnostics
            </Link>
          </>
        }
      />

      <section className="mr-admin-stat-strip">
        <div className="mr-admin-stat-tile">
          <span>Allocated Orders</span>
          <strong>{summary.allocated_orders || 0}</strong>
        </div>
        <div className="mr-admin-stat-tile">
          <span>Split Orders</span>
          <strong>{summary.split_orders || 0}</strong>
        </div>
        <div className="mr-admin-stat-tile">
          <span>Seller Bookings</span>
          <strong>{summary.seller_bookings || 0}</strong>
        </div>
        <div className="mr-admin-stat-tile is-red">
          <span>Pending Settlement</span>
          <strong>{formatInr(summary.pending_settlement_amount || 0)}</strong>
        </div>
      </section>

      <AdminCancellationQueue onChanged={() => reload(true)} />

      <AdminFilterToolbar
        searchId="oa-search"
        searchLabel="Search order or customer"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Order #, customer name, or email…"
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
        activeChips={activeChips}
        onRefresh={() => reload(true)}
        refreshing={refreshing}
        summaryText={`Showing ${filtered.length} of ${orders.length} allocated orders`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 165 }}>
              <label htmlFor="oa-status">Fulfilment status</label>
              <select
                id="oa-status"
                className="mr-admin-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending / Assigned</option>
                <option value="delivered">Delivered</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="oa-pay">Payment</label>
              <select
                id="oa-pay"
                className="mr-admin-select"
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
              >
                <option value="all">All payments</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => reload(false)} />


      {loading && !data ? (
        <AdminLoadingSkeleton rows={4} />
      ) : table.pagedRows.length ? (
        <>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>
                    <AdminSortButton
                      label="Order"
                      column="order"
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
                      label="Seller Splits"
                      column="splits"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Fulfilment"
                      column="fulfilment"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Payment"
                      column="payment"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((order) => (
                  <tr key={order.id}>
                    <td>
                      <strong>{order.order_number || order.id}</strong>
                      <small>{order.id}</small>
                    </td>
                    <td>
                      <strong>{order.customer_name || "Customer order"}</strong>
                      <small>{order.user_email || "—"}</small>
                    </td>
                    <td>
                      {order.seller_booking_count || order.fulfillment?.seller_count || 0}{" "}
                      booking(s)
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <BookingLifecycleBadge
                          status={order.status}
                          deliveryStatus={order.fulfillment_status}
                        />
                        <CancellationBadges value={order.order_cancellation} />
                        <AdminStatusBadge
                          status={
                            order.status === "cancelled"
                              ? "cancelled"
                              : order.fulfillment_status || order.fulfillment?.status
                          }
                        />
                      </div>
                    </td>
                    <td>
                      <AdminStatusBadge status={order.payment_status} />
                    </td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Review",
                          to: `/admin/order-allocations/${encodeURIComponent(order.id)}`,
                        }}
                        items={[
                          {
                            id: "open",
                            label: "Open Allocation Detail",
                            icon: <Eye size={14} />,
                            to: `/admin/order-allocations/${encodeURIComponent(order.id)}`,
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
            itemLabel="orders"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<ShoppingBag size={24} />}
          title="No allocated orders found"
          description={
            hasActiveFilters
              ? "No orders match the current search or filter criteria."
              : "Customer order allocations will appear here automatically."
          }
          action={
            hasActiveFilters ? (
              <button type="button" className="mr-admin-btn secondary sm" onClick={resetFilters}>
                Reset Filters
              </button>
            ) : undefined
          }
        />
      )}
    </>
  );
}
