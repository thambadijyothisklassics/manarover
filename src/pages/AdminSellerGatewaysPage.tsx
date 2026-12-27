import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyRound, Eye } from "lucide-react";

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
  errorMessage,
  isAuthenticationError,
  loadAdminSellerGateways,
  type AdminGatewayListResponse,
} from "../services/sellerRazorpayApi";

type GatewayRow = NonNullable<AdminGatewayListResponse["sellers"]>[number];
type GatewaySortKey = "seller" | "bank" | "mode" | "status" | "live";

export function AdminSellerGatewaysPage() {
  const [data, setData] = useState<AdminGatewayListResponse | null>(null);
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 240);
  const [status, setStatus] = useState("");
  const [mode, setMode] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const reqSeqRef = useRef(0);

  const load = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const response = await loadAdminSellerGateways({
          q: debouncedQ.trim(),
          status,
          mode,
        });
        if (seq !== reqSeqRef.current) return;
        setData(response);
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (isAuthenticationError(requestError)) {
          window.location.assign("/react/login?next=/admin/seller-payment-gateways");
          return;
        }
        setError(errorMessage(requestError, "Unable to load seller payment gateways."));
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [debouncedQ, mode, status],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  function clearFilters() {
    setQ("");
    setStatus("");
    setMode("");
  }

  const rows = useMemo(() => (data?.sellers || []) as GatewayRow[], [data?.sellers]);
  const summary = data?.summary;

  const table = useTableControls<GatewayRow, GatewaySortKey>({
    rows,
    getRowId: (r) => r.seller.id,
    initialPageSize: 10,
    resetKey: `${debouncedQ}:${status}:${mode}`,
    sortAccessors: {
      seller: (r) => r.seller.full_name || r.seller.email || "",
      bank: (r) => (r.bank_verified ? 1 : 0),
      mode: (r) => r.gateway.mode || "",
      status: (r) => r.gateway.status || "",
      live: (r) => (r.gateway.active_for_live_payments ? 1 : 0),
    },
  });

  const hasActiveFilters = Boolean(q.trim() || status || mode);


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Finance · Gateway Configuration"
        title="Seller Razorpay Gateways"
        description="Review encrypted seller credentials, run gateway verification tests, and activate verified Live Mode accounts."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Total sellers</span>
          <strong>{summary?.total_sellers || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Configured</span>
          <strong>{summary?.configured || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Pending test</span>
          <strong>{summary?.pending_test || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Live active</span>
          <strong>{summary?.active_live || 0}</strong>
        </article>
      </section>

      <AdminFilterToolbar
        searchId="gw-search"
        searchLabel="Search seller"
        searchValue={q}
        onSearchChange={setQ}
        searchPlaceholder="Search seller, email, phone, or business…"
        hasActiveFilters={hasActiveFilters}
        onReset={clearFilters}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${rows.length} seller gateway(s)`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 185 }}>
              <label htmlFor="gw-status">Status</label>
              <select
                id="gw-status"
                className="mr-admin-select"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">All statuses</option>
                <option value="NOT_CONFIGURED">Not configured</option>
                <option value="PENDING_ADMIN_TEST">Pending admin test</option>
                <option value="TEST_VERIFIED">Test verified</option>
                <option value="LIVE_VERIFIED">Live verified</option>
                <option value="ACTIVE">Active</option>
                <option value="TEST_FAILED">Test failed</option>
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 140 }}>
              <label htmlFor="gw-mode">Mode</label>
              <select
                id="gw-mode"
                className="mr-admin-select"
                value={mode}
                onChange={(event) => setMode(event.target.value)}
              >
                <option value="">All modes</option>
                <option value="test">Test Mode</option>
                <option value="live">Live Mode</option>
              </select>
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
            <table className="mr-admin-table">
              <thead>
                <tr>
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
                      label="Bank"
                      column="bank"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Mode"
                      column="mode"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Key ID</th>
                  <th>
                    <AdminSortButton
                      label="Status"
                      column="status"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Live Payments"
                      column="live"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((row) => (
                  <tr key={row.seller.id}>
                    <td>
                      <strong>{row.seller.full_name}</strong>
                      <small>{row.seller.email}</small>
                      {row.seller.business_name ? <small>{row.seller.business_name}</small> : null}
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={row.bank_verified ? "verified" : "pending"}
                        label={row.bank_verified ? "Verified" : "Pending"}
                      />
                    </td>
                    <td>{humanizeLabel(row.gateway.mode)}</td>
                    <td>
                      <code style={{ fontSize: 12 }}>{row.gateway.key_id_masked || "—"}</code>
                    </td>
                    <td>
                      <AdminStatusBadge status={row.gateway.status} />
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={row.gateway.active_for_live_payments ? "active" : "inactive"}
                        label={row.gateway.active_for_live_payments ? "Active" : "Disabled"}
                      />
                    </td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Review",
                          to: `/admin/seller-payment-gateways/${encodeURIComponent(row.seller.id)}`,
                        }}
                        items={[
                          {
                            id: "inspect",
                            label: "Configure & Review Credentials",
                            icon: <Eye size={14} />,
                            to: `/admin/seller-payment-gateways/${encodeURIComponent(
                              row.seller.id,
                            )}`,
                          },
                          {
                            id: "test",
                            label: "Run Gateway Test",
                            icon: <KeyRound size={14} />,
                            to: `/admin/seller-payment-gateways/${encodeURIComponent(
                              row.seller.id,
                            )}/test`,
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
            itemLabel="sellers"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<KeyRound size={24} />}
          title="No matching seller gateways"
          description="Clear search or change gateway status/mode filters."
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
