import { useCallback, useEffect, useMemo, useState } from "react";
import { Wallet, X } from "lucide-react";

import {
  AdminConfirmModal,
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminSortButton,
  AdminStatusBadge,
  formatDateShort,
  formatInr,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";

type Entry = {
  id: string;
  user_id: string;
  kind: string;
  amount_paise: number;
  status: string;
  destination_hint: string;
  payment_reference: string;
  created_at: string;
};

type WalletSortKey = "customer" | "kind" | "amount" | "status" | "created";

export function AdminWalletRequestsPage() {
  const [rows, setRows] = useState<Entry[]>([]);
  const [csrf, setCsrf] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [statusFilter, setStatusFilter] = useState("all");
  const [kindFilter, setKindFilter] = useState("all");

  const [rejectTarget, setRejectTarget] = useState<Entry | null>(null);
  const [fulfillTarget, setFulfillTarget] = useState<Entry | null>(null);
  const [extRef, setExtRef] = useState("");

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const [r, a] = await Promise.all([
        fetch("/react/api/admin/wallet/requests", { credentials: "include" }),
        fetch("/react/api/auth/session", { credentials: "include" }),
      ]);
      const p = await r.json();
      const session = await a.json();
      if (!r.ok) throw Error(p.message || "Unable to load");
      setRows(p.requests || []);
      setCsrf(session.csrf_token || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unavailable");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  async function submitDecision(id: string, action: "reject" | "mark_fulfilled", reference = "") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch(`/react/api/admin/wallet/requests/${encodeURIComponent(id)}/decision`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({ action, external_reference: reference, csrf_token: csrf }),
      });
      const p = await r.json();
      if (!r.ok) throw Error(p.message || "Unable to update");
      setNotice(
        action === "mark_fulfilled"
          ? "Request marked as externally fulfilled."
          : "Request rejected and balance released.",
      );
      setRejectTarget(null);
      setFulfillTarget(null);
      setExtRef("");
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (kindFilter !== "all" && r.kind !== kindFilter) return false;
      if (!q) return true;
      return `${r.user_id} ${r.kind} ${r.destination_hint} ${r.payment_reference}`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, kindFilter, rows, statusFilter]);

  const table = useTableControls<Entry, WalletSortKey>({
    rows: filteredRows,
    getRowId: (r) => r.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${statusFilter}:${kindFilter}`,
    sortAccessors: {
      customer: (r) => r.user_id,
      kind: (r) => r.kind,
      amount: (r) => r.amount_paise,
      status: (r) => r.status,
      created: (r) => r.created_at || "",
    },
  });

  const hasActiveFilters = Boolean(
    searchInput.trim() || statusFilter !== "all" || kindFilter !== "all",
  );


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Finance · Manual Review"
        title="CP Withdrawal & Recharge Requests"
        description="Verify actual external bank/recharge fulfillment before marking requests complete."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <AdminFilterToolbar
        searchId="wr-search"
        searchLabel="Search user ID, destination, or reference"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="User ID, UPI/number, or reference…"
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchInput("");
          setStatusFilter("all");
          setKindFilter("all");
        }}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${filteredRows.length} of ${rows.length} request(s)`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="wr-status">Status</label>
              <select
                id="wr-status"
                className="mr-admin-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="fulfilled">Fulfilled</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="wr-kind">Type</label>
              <select
                id="wr-kind"
                className="mr-admin-select"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
              >
                <option value="all">All types</option>
                <option value="withdrawal">Withdrawal</option>
                <option value="recharge">Recharge</option>
              </select>
            </div>
          </>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />
      {notice && (
        <div className="mr-admin-alert success" role="status">
          {notice}
        </div>
      )}

      {loading && !rows.length ? (
        <AdminLoadingSkeleton rows={3} />
      ) : table.pagedRows.length ? (
        <>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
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
                      label="Type"
                      column="kind"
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
                  <th>Destination</th>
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
                      label="Requested"
                      column="created"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.user_id}</strong>
                      <small>{r.id}</small>
                    </td>
                    <td>{humanizeLabel(r.kind)}</td>
                    <td>
                      <strong>{formatInr(r.amount_paise / 100)}</strong>
                    </td>
                    <td>{r.destination_hint || "—"}</td>
                    <td>
                      <AdminStatusBadge status={r.status} />
                    </td>
                    <td>{formatDateShort(r.created_at)}</td>
                    <td>
                      {r.status === "pending" ? (
                        <div className="mr-admin-actions">
                          <button
                            type="button"
                            className="mr-admin-btn secondary sm"
                            disabled={busy}
                            onClick={() => setRejectTarget(r)}
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            className="mr-admin-btn primary sm"
                            disabled={busy}
                            onClick={() => {
                              setExtRef("");
                              setFulfillTarget(r);
                            }}
                          >
                            Mark Fulfilled
                          </button>
                        </div>
                      ) : (
                        <code style={{ fontSize: 12 }}>{r.payment_reference || "—"}</code>
                      )}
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
            itemLabel="requests"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<Wallet size={24} />}
          title="No withdrawal or recharge requests"
          description={
            hasActiveFilters
              ? "Clear or loosen filters to see queued requests."
              : "Customer CP withdrawal and recharge requests will appear here."
          }
        />
      )}

      <AdminConfirmModal
        open={Boolean(rejectTarget)}
        title="Reject Wallet Request?"
        description={
          rejectTarget
            ? `Reject ${humanizeLabel(rejectTarget.kind)} request of ${formatInr(
                rejectTarget.amount_paise / 100,
              )} and release the reserved CP balance back to ${rejectTarget.user_id}?`
            : ""
        }
        confirmLabel="Reject Request"
        danger
        busy={busy}
        onCancel={() => setRejectTarget(null)}
        onConfirm={() => {
          if (rejectTarget) void submitDecision(rejectTarget.id, "reject");
        }}
      />

      {fulfillTarget && (
        <div
          className="mr-admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mr-fulfill-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setFulfillTarget(null);
          }}
        >
          <div className="mr-admin-modal">
            <div className="mr-admin-modal-head">
              <h2 id="mr-fulfill-title">Confirm External Fulfillment</h2>
              <button
                type="button"
                className="mr-icon-btn sm"
                disabled={busy}
                aria-label="Close"
                onClick={() => setFulfillTarget(null)}
              >
                <X size={15} />
              </button>
            </div>
            <p className="mr-admin-modal-copy">
              Verify you completed the external {fulfillTarget.kind} of{" "}
              <strong>{formatInr(fulfillTarget.amount_paise / 100)}</strong> to{" "}
              <strong>{fulfillTarget.destination_hint}</strong>, then record its transaction ID.
            </p>
            <div className="mr-admin-field">
              <label htmlFor="wr-ext-ref">Verified external transaction reference</label>
              <input
                id="wr-ext-ref"
                className="mr-admin-input"
                type="text"
                value={extRef}
                onChange={(e) => setExtRef(e.target.value)}
                placeholder="e.g. UTR / Bank Ref / Operator Tx ID"
                required
              />
            </div>
            <div className="mr-admin-modal-foot">
              <button
                type="button"
                className="mr-admin-btn secondary"
                disabled={busy}
                onClick={() => setFulfillTarget(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="mr-admin-btn primary"
                disabled={busy || !extRef.trim()}
                onClick={() =>
                  void submitDecision(fulfillTarget.id, "mark_fulfilled", extRef.trim())
                }
              >
                {busy ? "Saving…" : "Confirm Fulfillment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminWalletRequestsPage;
