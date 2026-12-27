import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BadgeCheck, Eye } from "lucide-react";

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
  isAuthenticationError,
  loadAdminDeliveryVerifications,
  type AdminDeliveryVerificationListResponse,
  verificationErrorMessage,
} from "../services/deliveryVerificationApi";

type DeliveryVerifRow = NonNullable<AdminDeliveryVerificationListResponse["rows"]>[number];
type DeliveryVerifSortKey = "partner" | "vehicle" | "area" | "status";

export function AdminDeliveryVerificationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [data, setData] = useState<AdminDeliveryVerificationListResponse | null>(null);
  const [queryInput, setQueryInput] = useState(searchParams.get("q") || "");
  const debouncedQuery = useDebouncedValue(queryInput, 260);
  const [status, setStatus] = useState(searchParams.get("status") || "");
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
        const res = await loadAdminDeliveryVerifications({
          query: debouncedQuery.trim(),
          status,
        });
        if (seq !== reqSeqRef.current) return;
        setData(res);
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (isAuthenticationError(requestError)) {
          navigate(
            `/react/login?next=${encodeURIComponent("/admin/delivery-verifications")}`,
            { replace: true },
          );
          return;
        }
        setError(
          verificationErrorMessage(
            requestError,
            "Unable to load delivery verification reviews.",
          ),
        );
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [debouncedQuery, navigate, status],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  function syncUrl(nextQ: string, nextStatus: string) {
    const params: Record<string, string> = {};
    if (nextQ.trim()) params.q = nextQ.trim();
    if (nextStatus) params.status = nextStatus;
    setSearchParams(params, { replace: true });
  }

  function resetAll() {
    setQueryInput("");
    setStatus("");
    setSearchParams({}, { replace: true });
  }

  const summary = data?.summary || {
    total: 0,
    kyc_pending_review: 0,
    bank_pending_review: 0,
    completed: 0,
  };

  const rows = useMemo(() => (data?.rows || []) as DeliveryVerifRow[], [data?.rows]);

  const table = useTableControls<DeliveryVerifRow, DeliveryVerifSortKey>({
    rows,
    getRowId: (row) => row.delivery_user.id,
    initialPageSize: 10,
    resetKey: `${debouncedQuery}:${status}`,
    sortAccessors: {
      partner: (row) => row.delivery_user.full_name || row.delivery_user.email || "",
      vehicle: (row) => `${row.delivery_user.vehicle_type || ""} ${row.delivery_user.vehicle_number || ""}`,
      area: (row) => row.delivery_user.service_area || "",
      status: (row) => row.verification.status || "",
    },
  });

  const hasActiveFilters = Boolean(queryInput.trim() || status);


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Network · Rider Onboarding"
        title="Delivery KYC & Bank Reviews"
        description="Review delivery partner Aadhaar documents and payout bank verification submissions."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Approved partners</span>
          <strong>{summary.total}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>KYC reviews</span>
          <strong>{summary.kyc_pending_review}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Bank reviews</span>
          <strong>{summary.bank_pending_review}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Completed</span>
          <strong>{summary.completed}</strong>
        </article>
      </section>

      <AdminFilterToolbar
        searchId="dv-search"
        searchLabel="Search delivery partners"
        searchValue={queryInput}
        onSearchChange={(val) => {
          setQueryInput(val);
          syncUrl(val, status);
        }}
        searchPlaceholder="Search name, email, phone, vehicle, or area…"
        hasActiveFilters={hasActiveFilters}
        onReset={resetAll}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${rows.length} partner record(s)`}
        filters={
          <div className="mr-admin-field" style={{ minWidth: 210 }}>
            <label htmlFor="dv-status">Verification status</label>
            <select
              id="dv-status"
              className="mr-admin-select"
              value={status}
              onChange={(event) => {
                const val = event.target.value;
                setStatus(val);
                syncUrl(queryInput, val);
              }}
            >
              <option value="">All statuses</option>
              {(
                data?.allowed_statuses || [
                  "PROFILE_APPROVED",
                  "KYC_PENDING",
                  "KYC_SUBMITTED",
                  "KYC_REJECTED",
                  "KYC_APPROVED",
                  "BANK_SUBMITTED",
                  "BANK_REJECTED",
                  "COMPLETED",
                ]
              ).map((value) => (
                <option key={value} value={value}>
                  {humanizeLabel(value)}
                </option>
              ))}
            </select>
          </div>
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
                      label="Delivery Partner"
                      column="partner"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Vehicle"
                      column="vehicle"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Service Area"
                      column="area"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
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
                {table.pagedRows.map((row) => (
                  <tr key={row.delivery_user.id}>
                    <td>
                      <strong>{row.delivery_user.full_name}</strong>
                      <small>
                        {row.delivery_user.email} · {row.delivery_user.phone}
                      </small>
                    </td>
                    <td>
                      <strong>{row.delivery_user.vehicle_type || "—"}</strong>
                      <small>{row.delivery_user.vehicle_number || "—"}</small>
                    </td>
                    <td>{row.delivery_user.service_area || "—"}</td>
                    <td>
                      <AdminStatusBadge
                        status={row.verification.status}
                        label={humanizeLabel(row.verification.status)}
                      />
                    </td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Review",
                          to: `/admin/delivery-verifications/${encodeURIComponent(
                            row.delivery_user.id,
                          )}`,
                        }}
                        items={[
                          {
                            id: "inspect",
                            label: "Review KYC & Bank",
                            icon: <Eye size={14} />,
                            to: `/admin/delivery-verifications/${encodeURIComponent(
                              row.delivery_user.id,
                            )}`,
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
            itemLabel="partners"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<BadgeCheck size={24} />}
          title="No delivery verification records match"
          description="Clear or adjust the status filter to view partner reviews."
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
