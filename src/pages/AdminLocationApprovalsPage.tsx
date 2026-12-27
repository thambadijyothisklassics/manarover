import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigation } from "lucide-react";

import {
  AdminConfirmModal,
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminStatusBadge,
  formatDateTime,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  decideRegisteredLocationChange,
  getLocationApprovals,
  type LocationChangeRecord,
  type LocationDetails,
} from "../lib/locationChangeApi";

const FILTERS = ["pending", "approved", "rejected", "cancelled", "all"] as const;
type Filter = (typeof FILTERS)[number];

function mapPoint(location: LocationDetails | null | undefined) {
  if (!location) return null;
  if (location.latitude == null || location.longitude == null) return null;
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(
    String(location.latitude),
  )}&mlon=${encodeURIComponent(String(location.longitude))}#map=17/${encodeURIComponent(
    String(location.latitude),
  )}/${encodeURIComponent(String(location.longitude))}`;
}

function LocationSummary({ value }: { value: LocationDetails }) {
  const href = mapPoint(value);
  return (
    <div style={{ display: "grid", gap: 4, fontSize: 13 }}>
      <strong>{value?.address || "Not recorded"}</strong>
      {value?.location_name ? (
        <span style={{ color: "var(--mr-muted)" }}>{value.location_name}</span>
      ) : null}
      <span style={{ color: "var(--mr-muted)" }}>
        GPS: {value?.latitude ?? "—"}, {value?.longitude ?? "—"}
      </span>
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "var(--mr-red)", fontWeight: 600 }}
        >
          View location ↗
        </a>
      )}
    </div>
  );
}

export function AdminLocationApprovalsPage() {
  const [filter, setFilter] = useState<Filter>("pending");
  const [roleFilter, setRoleFilter] = useState<"all" | "seller" | "delivery">("all");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [rows, setRows] = useState<LocationChangeRecord[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [busyId, setBusyId] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [confirmDecision, setConfirmDecision] = useState<{
    row: LocationChangeRecord;
    decision: "approve" | "reject";
  } | null>(null);

  const refresh = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      try {
        const response = await getLocationApprovals(filter);
        setRows(response.requests || []);
        setPendingCount(response.pending_count || 0);
        setError("");
      } catch (problem) {
        setError(
          problem instanceof Error ? problem.message : "Unable to fetch location requests.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [filter],
  );

  useEffect(() => {
    setLoading(true);
    void refresh(false);
    const timer = window.setInterval(() => void refresh(true), 25000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  function askDecision(row: LocationChangeRecord, decision: "approve" | "reject") {
    const reason = (reasons[row.id] || "").trim();
    if (decision === "reject" && reason.length < 3) {
      setError("Enter a rejection reason (minimum 3 characters).");
      return;
    }
    setError("");
    setConfirmDecision({ row, decision });
  }

  async function executeDecision() {
    if (!confirmDecision) return;
    const { row, decision } = confirmDecision;
    const reason = (reasons[row.id] || "").trim();
    setBusyId(row.id);
    setError("");
    setNotice("");
    try {
      const response = await decideRegisteredLocationChange(row.id, decision, reason);
      setNotice(response.message);
      setConfirmDecision(null);
      await refresh(true);
      window.dispatchEvent(new Event("location-change-updated"));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Unable to update request.");
    } finally {
      setBusyId("");
    }
  }

  const filteredRows = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return rows.filter((row) => {
      if (roleFilter !== "all" && row.role !== roleFilter) return false;
      if (!q) return true;
      return `${row.user_name || ""} ${row.user_email || ""} ${
        row.previous_location?.address || ""
      } ${row.requested_location?.address || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, roleFilter, rows]);

  const table = useTableControls({
    rows: filteredRows,
    getRowId: (r) => r.id,
    initialPageSize: 10,
    resetKey: `${filter}:${roleFilter}:${debouncedSearch}`,
  });


  return (
    <>
      <AdminPageHeader
        eyebrow="Delivery · Locations"
        title="Location Change Approvals"
        description="Review seller pickup points and delivery partner service-area updates before they affect live routing."
        actions={
          <div className="mr-admin-tabs" role="tablist" aria-label="Filter location requests">
            {FILTERS.map((status) => (
              <button
                type="button"
                key={status}
                aria-pressed={filter === status}
                className={`mr-admin-tab ${filter === status ? "is-active" : ""}`}
                onClick={() => setFilter(status)}
              >
                {status[0].toUpperCase() + status.slice(1)}
                {status === "pending" ? ` (${pendingCount})` : ""}
              </button>
            ))}
          </div>
        }
      />

      <AdminFilterToolbar
        searchId="loc-search"
        searchLabel="Search account or address"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Name, email, or address…"
        hasActiveFilters={Boolean(searchInput.trim() || roleFilter !== "all")}
        onReset={() => {
          setSearchInput("");
          setRoleFilter("all");
        }}
        onRefresh={() => void refresh(true)}
        refreshing={refreshing}
        summaryText={`Showing ${filteredRows.length} of ${rows.length} request(s)`}
        filters={
          <div className="mr-admin-field" style={{ minWidth: 165 }}>
            <label htmlFor="loc-role">Partner role</label>
            <select
              id="loc-role"
              className="mr-admin-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as "all" | "seller" | "delivery")}
            >
              <option value="all">All roles</option>
              <option value="seller">Sellers</option>
              <option value="delivery">Delivery partners</option>
            </select>
          </div>
        }
      />

      {notice && (
        <div className="mr-admin-alert success" role="status">
          {notice}
        </div>
      )}
      <AdminErrorBanner message={error} onRetry={() => void refresh(false)} />

      {loading ? (
        <AdminLoadingSkeleton rows={3} />
      ) : table.pagedRows.length === 0 ? (
        <AdminEmptyPanel
          icon={<Navigation size={24} />}
          title={`No ${filter === "all" ? "" : `${filter} `}location requests`}
          description="Seller and delivery partner location updates will appear here."
        />
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {table.pagedRows.map((row) => (
            <article key={row.id} className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <AdminStatusBadge status={row.status} />
                    <h2 style={{ fontSize: 16, margin: 0 }}>{row.user_name || row.user_email}</h2>
                  </div>
                  <p>
                    {row.role === "seller" ? "Seller" : "Delivery partner"} · {row.user_email} ·
                    Requested {formatDateTime(row.created_at)}
                  </p>
                </div>
              </div>

              <div className="mr-admin-form-grid" style={{ marginBottom: 14 }}>
                <div
                  style={{
                    border: "1px solid var(--mr-border)",
                    borderRadius: 10,
                    padding: 12,
                    background: "var(--mr-grey)",
                  }}
                >
                  <div className="mr-admin-hint" style={{ marginBottom: 6 }}>
                    Current registered location
                  </div>
                  <LocationSummary value={row.previous_location} />
                </div>
                <div
                  style={{
                    border: "1px solid var(--mr-border)",
                    borderRadius: 10,
                    padding: 12,
                    background: "#ffffff",
                  }}
                >
                  <div className="mr-admin-hint" style={{ marginBottom: 6 }}>
                    Requested location
                  </div>
                  <LocationSummary value={row.requested_location} />
                </div>
              </div>

              {row.status === "pending" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-end",
                    gap: 10,
                    flexWrap: "wrap",
                  }}
                >
                  <div className="mr-admin-field" style={{ flex: 1, minWidth: 220 }}>
                    <label>Admin note / rejection reason</label>
                    <input
                      className="mr-admin-input"
                      value={reasons[row.id] || ""}
                      onChange={(e) => setReasons((cur) => ({ ...cur, [row.id]: e.target.value }))}
                      placeholder="Optional for approval; required for rejection"
                    />
                  </div>
                  <button
                    disabled={Boolean(busyId)}
                    className="mr-admin-btn primary"
                    type="button"
                    onClick={() => askDecision(row, "approve")}
                  >
                    {busyId === row.id ? "Saving…" : "Approve & Update"}
                  </button>
                  <button
                    disabled={Boolean(busyId)}
                    className="mr-admin-btn danger"
                    type="button"
                    onClick={() => askDecision(row, "reject")}
                  >
                    Reject
                  </button>
                </div>
              ) : (
                <p className="mr-admin-hint" style={{ margin: 0 }}>
                  Reviewed by {row.decided_by_name || "admin"}
                  {row.reason ? ` · ${row.reason}` : ""}
                </p>
              )}
            </article>
          ))}

          <AdminPagination
            totalItems={table.totalItems}
            page={table.page}
            pageSize={table.pageSize}
            onPageChange={table.setPage}
            onPageSizeChange={table.setPageSize}
            itemLabel="location requests"
          />
        </div>
      )}

      <AdminConfirmModal
        open={Boolean(confirmDecision)}
        title={
          confirmDecision?.decision === "approve"
            ? "Approve Location Change?"
            : "Reject Location Change?"
        }
        description={
          confirmDecision
            ? `${
                confirmDecision.decision === "approve" ? "Approve and update" : "Reject"
              } the requested GPS location for ${
                confirmDecision.row.user_name || confirmDecision.row.user_email
              }?`
            : ""
        }
        confirmLabel={confirmDecision?.decision === "approve" ? "Approve & Update" : "Reject"}
        danger={confirmDecision?.decision === "reject"}
        busy={Boolean(busyId)}
        onCancel={() => setConfirmDecision(null)}
        onConfirm={() => void executeDecision()}
      />
    </>
  );
}
