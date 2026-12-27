import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Copy, CreditCard, ExternalLink } from "lucide-react";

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
  formatDateTime,
  formatInr,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  loadAdminPaymentTransactions,
  paymentTransactionsCsvUrl,
  PaymentTransactionsApiError,
  type PaymentTransaction,
  type PaymentTransactionsResponse,
} from "../services/paymentTransactionsApi";

type TxSortKey = "time" | "status" | "order" | "customer" | "amount" | "email";

export function AdminTransactionsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [status, setStatus] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 260);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState<PaymentTransactionsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const reqSeqRef = useRef(0);

  const activeFilters = useMemo(
    () => ({
      status,
      search: debouncedSearch.trim(),
      from_date: fromDate,
      to_date: toDate,
      limit: 250,
    }),
    [debouncedSearch, fromDate, status, toDate],
  );

  const load = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const payload = await loadAdminPaymentTransactions(activeFilters);
        if (seq !== reqSeqRef.current) return;
        setData(payload);
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (
          requestError instanceof PaymentTransactionsApiError &&
          requestError.status === 401
        ) {
          navigate(
            `${requestError.loginUrl || "/react/login"}?next=${encodeURIComponent(
              location.pathname,
            )}`,
            { replace: true },
          );
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load payment transactions.",
        );
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeFilters, location.pathname, navigate],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  async function copyId(value: string) {
    const clean = String(value || "").trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedId(clean);
      window.setTimeout(() => {
        setCopiedId((current) => (current === clean ? "" : current));
      }, 1500);
    } catch {
      setError("Unable to copy the Razorpay ID. Please copy it manually.");
    }
  }

  function clearFilters() {
    setStatus("all");
    setSearchInput("");
    setFromDate("");
    setToDate("");
  }

  const exportUrl = useMemo(
    () => paymentTransactionsCsvUrl(activeFilters),
    [activeFilters],
  );

  const transactions = useMemo(
    () => (data?.transactions || []) as PaymentTransaction[],
    [data?.transactions],
  );

  const table = useTableControls<PaymentTransaction, TxSortKey>({
    rows: transactions,
    getRowId: (tx) => tx.id,
    initialPageSize: 25,
    resetKey: `${status}:${debouncedSearch}:${fromDate}:${toDate}`,
    sortAccessors: {
      time: (tx) => tx.event_at || tx.created_at || "",
      status: (tx) => tx.status_group || tx.status || "",
      order: (tx) => tx.order_number || tx.order_id || "",
      customer: (tx) => tx.customer_name || tx.user_email || "",
      amount: (tx) => Number(tx.amount || 0),
      email: (tx) => tx.email_status || "",
    },
  });

  const summary = data?.summary;
  const hasActiveFilters = Boolean(
    searchInput.trim() || status !== "all" || fromDate || toDate,
  );

  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Finance · RoverPay & Analytics"
        title="RoverPay Transactions"
        description="Track every Razorpay payment using exact Payment ID (pay_...), Order ID (order_...), internal PTX ID, gateway outcome, and confirmation email delivery."
        backTo="/admin"
        backLabel="Dashboard"
        actions={
          <a className="mr-admin-btn primary" href={exportUrl}>
            Export CSV
          </a>
        }
      />

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Total events</span>
          <strong>{summary?.total_records || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Created</span>
          <strong>{summary?.created || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Successful</span>
          <strong>{summary?.successful || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Failed</span>
          <strong>{summary?.failed || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Successful value</span>
          <strong>{formatInr(summary?.successful_amount || 0)}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Razorpay tracked</span>
          <strong>{summary?.unique_razorpay_payments || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Emails sent</span>
          <strong>{summary?.email_sent || 0}</strong>
        </article>
      </section>

      <AdminFilterToolbar
        searchId="tx-search"
        searchLabel="Search IDs, order #, or email"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="pay_..., order_..., PTX ID, Mana Rover order, email…"
        hasActiveFilters={hasActiveFilters}
        onReset={clearFilters}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        exportHref={exportUrl}
        exportLabel="Download Server CSV"
        summaryText={`Loaded ${transactions.length} of ${data?.count || transactions.length} matching records`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 145 }}>
              <label htmlFor="tx-status">Status</label>
              <select
                id="tx-status"
                className="mr-admin-select"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="all">All</option>
                <option value="created">Created</option>
                <option value="success">Successful</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 145 }}>
              <label htmlFor="tx-from">From date</label>
              <input
                id="tx-from"
                className="mr-admin-input"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
              />
            </div>
            <div className="mr-admin-field" style={{ minWidth: 145 }}>
              <label htmlFor="tx-to">To date</label>
              <input
                id="tx-to"
                className="mr-admin-input"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
              />
            </div>
          </>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />

      {loading && !data ? (
        <AdminLoadingSkeleton rows={4} />
      ) : table.pagedRows.length ? (
        <>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table" style={{ minWidth: 1020 }}>
              <thead>
                <tr>
                  <th>
                    <AdminSortButton
                      label="Time"
                      column="time"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Event"
                      column="status"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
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
                      label="Amount"
                      column="amount"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Razorpay Tracking</th>
                  <th>
                    <AdminSortButton
                      label="Email"
                      column="email"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Details</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((transaction) => (
                  <tr key={transaction.id}>
                    <td>
                      {formatDateTime(transaction.event_at || transaction.created_at)}
                      <small>{transaction.id}</small>
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={transaction.status_group || transaction.status}
                        label={humanizeLabel(transaction.status_group || transaction.status || "other")}
                      />
                      <small>{transaction.status}</small>
                    </td>
                    <td>
                      {transaction.order_id ? (
                        <Link
                          to={`/admin/order-allocations/${encodeURIComponent(transaction.order_id)}`}
                          style={{ color: "var(--mr-red)", fontWeight: 600 }}
                        >
                          {transaction.order_number || transaction.order_id}
                        </Link>
                      ) : (
                        "—"
                      )}
                      {transaction.order_id ? <small>{transaction.order_id}</small> : null}
                    </td>
                    <td>
                      <strong>{transaction.customer_name || "Customer"}</strong>
                      <small>{transaction.user_email || "—"}</small>
                    </td>
                    <td>
                      <strong>{formatInr(transaction.amount)}</strong>
                      <small>{transaction.payment_method || transaction.provider || "—"}</small>
                    </td>
                    <td>
                      <div className="mr-admin-stack" style={{ gap: 4 }}>
                        <div className="mr-admin-actions" style={{ gap: 6 }}>
                          <span className="mr-admin-hint" style={{ minWidth: 48 }}>
                            Pay
                          </span>
                          <code
                            style={{
                              fontSize: 12,
                              background: "var(--mr-grey)",
                              padding: "2px 6px",
                              borderRadius: 6,
                            }}
                          >
                            {transaction.razorpay_payment_id || "—"}
                          </code>
                          {transaction.razorpay_payment_id && (
                            <button
                              className="mr-admin-btn secondary sm"
                              type="button"
                              onClick={() => void copyId(transaction.razorpay_payment_id || "")}
                            >
                              {copiedId === transaction.razorpay_payment_id ? "Copied" : "Copy"}
                            </button>
                          )}
                        </div>
                        <div className="mr-admin-actions" style={{ gap: 6 }}>
                          <span className="mr-admin-hint" style={{ minWidth: 48 }}>
                            Order
                          </span>
                          <code
                            style={{
                              fontSize: 12,
                              background: "var(--mr-grey)",
                              padding: "2px 6px",
                              borderRadius: 6,
                            }}
                          >
                            {transaction.razorpay_order_id || "—"}
                          </code>
                        </div>
                      </div>
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={transaction.email_status || "neutral"}
                        label={humanizeLabel(transaction.email_status || "not applicable")}
                      />
                      {transaction.email_error ? <small>{transaction.email_error}</small> : null}
                    </td>
                    <td>
                      {transaction.failure_reason ? (
                        <span
                          style={{
                            color: "var(--mr-danger-ink)",
                            fontSize: 12.5,
                            fontWeight: 600,
                          }}
                        >
                          {transaction.failure_reason}
                        </span>
                      ) : (
                        <>
                          <strong>{transaction.gateway_status || "Recorded"}</strong>
                          <small>
                            {transaction.collector_business_name ||
                              transaction.collector_seller_name ||
                              ""}
                          </small>
                        </>
                      )}
                    </td>
                    <td>
                      <AdminRowActionMenu
                        items={[
                          ...(transaction.razorpay_payment_id
                            ? [
                                {
                                  id: "copy-pay",
                                  label: "Copy Razorpay Payment ID",
                                  icon: <Copy size={14} />,
                                  onClick: () =>
                                    void copyId(transaction.razorpay_payment_id || ""),
                                },
                              ]
                            : []),
                          {
                            id: "copy-tx",
                            label: "Copy Internal ID",
                            icon: <Copy size={14} />,
                            onClick: () => void copyId(transaction.id),
                          },
                          ...(transaction.order_id
                            ? [
                                {
                                  id: "open-order",
                                  label: "Inspect Order Allocation",
                                  icon: <ExternalLink size={14} />,
                                  to: `/admin/order-allocations/${encodeURIComponent(
                                    transaction.order_id,
                                  )}`,
                                },
                              ]
                            : []),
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
            itemLabel="transactions"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<CreditCard size={24} />}
          title="No payment transaction records match these filters"
          description="Widen your date range or reset the status/search filter."
          action={
            hasActiveFilters ? (
              <button type="button" className="mr-admin-btn secondary sm" onClick={clearFilters}>
                Reset Filters
              </button>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
