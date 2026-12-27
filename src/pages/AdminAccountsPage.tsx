import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Users } from "lucide-react";

import {
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSortButton,
  AdminStatCard,
  AdminStatGrid,
  AdminStatusBadge,
  formatDateShort,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  isCoreAuthenticationError,
  loadAdminAccounts,
  type CoreAccount,
  type CoreApiResponse,
} from "../services/coreCommerceApi";

type AccountSortKey = "name" | "role" | "status" | "created";

function statusTone(account: CoreAccount): "success" | "warning" | "danger" {
  if (account.is_deleted || account.is_blocked) return "danger";
  if (account.status === "approved") return "success";
  if (account.status === "pending" || account.status === "email_verification_pending") {
    return "warning";
  }
  return "danger";
}

export function AdminAccountsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<CoreApiResponse | null>(null);
  const [queryInput, setQueryInput] = useState(searchParams.get("q") || "");
  const debouncedQuery = useDebouncedValue(queryInput, 260);
  const [role, setRole] = useState(searchParams.get("role") || "");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const reqSeqRef = useRef(0);

  // Sync URL query params cleanly when filter values change.
  useEffect(() => {
    const urlRole = searchParams.get("role") || "";
    const urlStatus = searchParams.get("status") || "";
    const urlQuery = searchParams.get("q") || "";
    if (urlRole !== role) setRole(urlRole);
    if (urlStatus !== status) setStatus(urlStatus);
    if (urlQuery !== queryInput) setQueryInput(urlQuery);
    // Only respond to external URL navigation changes (e.g. sidebar Customers vs All Accounts).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const fetchAccounts = useCallback(
    async (silent = false) => {
      const seq = ++reqSeqRef.current;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const response = await loadAdminAccounts({
          query: debouncedQuery.trim(),
          role,
          status,
        });
        if (seq !== reqSeqRef.current) return;
        setData(response);
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (isCoreAuthenticationError(requestError)) {
          navigate(`/react/login?next=${encodeURIComponent(location.pathname + location.search)}`, {
            replace: true,
          });
          return;
        }
        setError(requestError instanceof Error ? requestError.message : "Unable to load accounts.");
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [debouncedQuery, location.pathname, location.search, navigate, role, status],
  );

  useEffect(() => {
    void fetchAccounts(false);
  }, [fetchAccounts]);

  function applyUrlParams(nextQ: string, nextRole: string, nextStatus: string) {
    const next = new URLSearchParams();
    if (nextQ.trim()) next.set("q", nextQ.trim());
    if (nextRole) next.set("role", nextRole);
    if (nextStatus) next.set("status", nextStatus);
    setSearchParams(next, { replace: true });
  }

  function resetAll() {
    setQueryInput("");
    setRole("");
    setStatus("");
    setSearchParams({}, { replace: true });
  }

  const accounts = useMemo(() => (data?.accounts || []) as CoreAccount[], [data?.accounts]);
  const summary = useMemo(
    () => (data?.summary || {}) as Record<string, unknown>,
    [data?.summary],
  );

  const table = useTableControls<CoreAccount, AccountSortKey>({
    rows: accounts,
    getRowId: (a) => a.id,
    initialPageSize: 10,
    resetKey: `${debouncedQuery}:${role}:${status}`,
    sortAccessors: {
      name: (a) => a.full_name || a.email || "",
      role: (a) => a.role || "",
      status: (a) => (a.is_deleted ? "deleted" : a.is_blocked ? "blocked" : a.status || ""),
      created: (a) => a.created_at || "",
    },
  });

  const hasActiveFilters = Boolean(queryInput.trim() || role || status);


  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (queryInput.trim()) {
    activeChips.push({
      key: "q",
      label: `Search: "${queryInput.trim()}"`,
      onClear: () => {
        setQueryInput("");
        applyUrlParams("", role, status);
      },
    });
  }
  if (role) {
    activeChips.push({
      key: "role",
      label: `Role: ${humanizeLabel(role)}`,
      onClear: () => {
        setRole("");
        applyUrlParams(queryInput, "", status);
      },
    });
  }
  if (status) {
    activeChips.push({
      key: "status",
      label: `Status: ${humanizeLabel(status)}`,
      onClear: () => {
        setStatus("");
        applyUrlParams(queryInput, role, "");
      },
    });
  }

  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Network · Accounts Directory"
        title={role === "user" ? "Customer Accounts" : "Platform Accounts"}
        description="Search and filter customers, sellers, delivery partners, and manager accounts."
        actions={
          <Link className="mr-admin-btn primary" to="/admin/seller-delivery-managers/create">
            Create Manager
          </Link>
        }
      />

      <AdminStatGrid>
        <AdminStatCard label="Total accounts" value={Number(summary.total || 0)} />
        <AdminStatCard label="Pending" value={Number(summary.pending || 0)} accent />
        <AdminStatCard label="Approved" value={Number(summary.approved || 0)} />
        <AdminStatCard label="Disabled" value={Number(summary.disabled || 0)} />
        <AdminStatCard label="Blocked" value={Number(summary.blocked || 0)} />
      </AdminStatGrid>

      <AdminFilterToolbar
        searchId="acct-search"
        searchLabel="Search accounts"
        searchValue={queryInput}
        onSearchChange={(val) => {
          setQueryInput(val);
          applyUrlParams(val, role, status);
        }}
        searchPlaceholder="Search name, email, phone, business or vehicle…"
        hasActiveFilters={hasActiveFilters}
        onReset={resetAll}
        activeChips={activeChips}
        onRefresh={() => void fetchAccounts(true)}
        refreshing={refreshing}
        summaryText={`Showing ${accounts.length} account(s)`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 165 }}>
              <label htmlFor="acct-role">Role</label>
              <select
                id="acct-role"
                className="mr-admin-select"
                value={role}
                onChange={(event) => {
                  const val = event.target.value;
                  setRole(val);
                  applyUrlParams(queryInput, val, status);
                }}
              >
                <option value="">All roles</option>
                {(data?.allowed_roles || [
                  "user",
                  "seller",
                  "dealer",
                  "delivery",
                  "seller_delivery_manager",
                  "admin",
                ]).map((item: string) => (
                  <option key={item} value={item}>
                    {humanizeLabel(item)}
                  </option>
                ))}
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 165 }}>
              <label htmlFor="acct-status">Status</label>
              <select
                id="acct-status"
                className="mr-admin-select"
                value={status}
                onChange={(event) => {
                  const val = event.target.value;
                  setStatus(val);
                  applyUrlParams(queryInput, role, val);
                }}
              >
                <option value="">All statuses</option>
                {(data?.allowed_statuses || [
                  "email_verification_pending",
                  "pending",
                  "approved",
                  "rejected",
                  "disabled",
                ]).map((item: string) => (
                  <option key={item} value={item}>
                    {humanizeLabel(item)}
                  </option>
                ))}
              </select>
            </div>
          </>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void fetchAccounts(false)} />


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
                      label="Account"
                      column="name"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Role"
                      column="role"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Business / Vehicle Details</th>
                  <th>
                    <AdminSortButton
                      label="Status"
                      column="status"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Verification</th>
                  <th>
                    <AdminSortButton
                      label="Created"
                      column="created"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((account) => (
                  <tr key={account.id}>
                    <td>
                      <strong>{account.full_name || "Unnamed Account"}</strong>
                      <small>{account.email}</small>
                      {account.phone ? <small>{account.phone}</small> : null}
                    </td>
                    <td>{humanizeLabel(account.role)}</td>
                    <td>
                      {["seller", "dealer"].includes(account.role)
                        ? account.business_name || account.product_category || "—"
                        : account.role === "delivery"
                          ? [account.vehicle_type, account.vehicle_number, account.service_area]
                              .filter(Boolean)
                              .join(" · ") || "—"
                          : "Platform account"}
                    </td>
                    <td>
                      <AdminStatusBadge
                        tone={statusTone(account)}
                        label={
                          account.is_deleted
                            ? "Deleted"
                            : account.is_blocked
                              ? "Blocked"
                              : humanizeLabel(account.status)
                        }
                      />
                    </td>
                    <td>
                      {["seller", "dealer"].includes(account.role)
                        ? humanizeLabel(account.seller_verification_status)
                        : account.role === "delivery"
                          ? humanizeLabel(account.delivery_verification_status)
                          : "—"}
                    </td>
                    <td>{formatDateShort(account.created_at)}</td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Open",
                          to: `/admin/accounts/${encodeURIComponent(account.id)}`,
                        }}
                        items={[
                          {
                            id: "detail",
                            label: "View Full Account Detail",
                            icon: <Eye size={14} />,
                            to: `/admin/accounts/${encodeURIComponent(account.id)}`,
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
            itemLabel="accounts"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<Users size={24} />}
          title="No accounts match the selected filters"
          description="Try clearing filters or broadening your search term."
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
