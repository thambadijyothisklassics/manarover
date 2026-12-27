import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Eye, ShieldCheck } from "lucide-react";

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
  getAdminSellerVerifications,
  isAuthenticationError,
  type SellerVerificationRow,
  type VerificationSummary,
} from "../services/sellerVerificationApi";

const STATUS_OPTIONS = [
  "",
  "PROFILE_APPROVED",
  "KYC_PENDING",
  "KYC_SUBMITTED",
  "KYC_REJECTED",
  "KYC_APPROVED",
  "BANK_SUBMITTED",
  "BANK_REJECTED",
  "COMPLETED",
];

type SellerVerifSortKey = "seller" | "business" | "status" | "kyc" | "bank";

export function AdminSellerVerificationsPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [queryInput, setQueryInput] = useState(searchParams.get("q") || "");
  const debouncedQuery = useDebouncedValue(queryInput, 260);
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [rows, setRows] = useState<SellerVerificationRow[]>([]);
  const [summary, setSummary] = useState<VerificationSummary>({
    total: 0,
    kyc_pending_review: 0,
    bank_pending_review: 0,
    completed: 0,
    action_required: 0,
  });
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
        const payload = await getAdminSellerVerifications({
          q: debouncedQuery.trim(),
          status,
        });
        if (seq !== reqSeqRef.current) return;
        setRows(payload.rows || []);
        setSummary(
          payload.summary || {
            total: 0,
            kyc_pending_review: 0,
            bank_pending_review: 0,
            completed: 0,
            action_required: 0,
          },
        );
      } catch (requestError) {
        if (seq !== reqSeqRef.current) return;
        if (isAuthenticationError(requestError)) {
          navigate(
            `/react/login?next=${encodeURIComponent("/admin/seller-verifications")}`,
            { replace: true },
          );
          return;
        }
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load seller verifications.",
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
    const next = new URLSearchParams();
    if (nextQ.trim()) next.set("q", nextQ.trim());
    if (nextStatus) next.set("status", nextStatus);
    setSearchParams(next, { replace: true });
  }

  function resetAll() {
    setQueryInput("");
    setStatus("");
    setSearchParams({}, { replace: true });
  }

  const table = useTableControls<SellerVerificationRow, SellerVerifSortKey>({
    rows,
    getRowId: (r) => r.seller.id,
    initialPageSize: 10,
    resetKey: `${debouncedQuery}:${status}`,
    sortAccessors: {
      seller: (r) => r.seller.full_name || r.seller.email || "",
      business: (r) => r.seller.business_name || "",
      status: (r) => r.verification.status || "",
      kyc: (r) => String(r.verification.kyc?.status || ""),
      bank: (r) => String(r.verification.bank?.status || ""),
    },
  });

  const hasActiveFilters = Boolean(queryInput.trim() || status);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (queryInput.trim()) {
      chips.push({
        key: "q",
        label: `Search: "${queryInput.trim()}"`,
        onClear: () => {
          setQueryInput("");
          syncUrl("", status);
        },
      });
    }
    if (status) {
      chips.push({
        key: "status",
        label: `Status: ${humanizeLabel(status)}`,
        onClear: () => {
          setStatus("");
          syncUrl(queryInput, "");
        },
      });
    }
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryInput, status]);


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Network · KYC & Onboarding"
        title="Seller Aadhaar & Bank Verification"
        description="Review Surepass submissions, protected KYC artifacts, rejection reasons, and payout readiness."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Approved sellers</span>
          <strong>{summary.total}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>KYC review</span>
          <strong>{summary.kyc_pending_review}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Bank review</span>
          <strong>{summary.bank_pending_review}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Completed</span>
          <strong>{summary.completed}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Seller action</span>
          <strong>{summary.action_required}</strong>
        </article>
      </section>

      <AdminFilterToolbar
        searchId="sv-search"
        searchLabel="Search sellers"
        searchValue={queryInput}
        onSearchChange={(val) => {
          setQueryInput(val);
          syncUrl(val, status);
        }}
        searchPlaceholder="Seller, business, email, or phone…"
        hasActiveFilters={hasActiveFilters}
        onReset={resetAll}
        activeChips={activeChips}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${rows.length} seller verification(s)`}
        filters={
          <div className="mr-admin-field" style={{ minWidth: 210 }}>
            <label htmlFor="sv-status">Verification status</label>
            <select
              id="sv-status"
              className="mr-admin-select"
              value={status}
              onChange={(event) => {
                const val = event.target.value;
                setStatus(val);
                syncUrl(queryInput, val);
              }}
            >
              {STATUS_OPTIONS.map((option) => (
                <option key={option || "all"} value={option}>
                  {option ? humanizeLabel(option) : "All statuses"}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />


      {loading && !rows.length ? (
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
                      label="Business"
                      column="business"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Overall Status"
                      column="status"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Aadhaar"
                      column="kyc"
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
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map(({ seller, verification }) => (
                  <tr key={seller.id}>
                    <td>
                      <strong>{seller.full_name || "Unnamed Seller"}</strong>
                      <small>{seller.email}</small>
                    </td>
                    <td>
                      <strong>{seller.business_name || "—"}</strong>
                      {seller.phone ? <small>{seller.phone}</small> : null}
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={verification.status}
                        label={humanizeLabel(verification.status)}
                      />
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={String(verification.kyc?.status || "NOT_STARTED")}
                        label={humanizeLabel(
                          String(verification.kyc?.status || "NOT STARTED").replace(/^KYC_/, ""),
                        )}
                      />
                    </td>
                    <td>
                      <AdminStatusBadge
                        status={String(verification.bank?.status || "NOT_STARTED")}
                        label={humanizeLabel(
                          String(verification.bank?.status || "NOT STARTED").replace(/^BANK_/, ""),
                        )}
                      />
                    </td>
                    <td>
                      <AdminRowActionMenu
                        primaryAction={{
                          label: "Review",
                          to: `/admin/seller-verifications/${encodeURIComponent(seller.id)}`,
                        }}
                        items={[
                          {
                            id: "inspect",
                            label: "Inspect Verification & Artifacts",
                            icon: <Eye size={14} />,
                            to: `/admin/seller-verifications/${encodeURIComponent(seller.id)}`,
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
          icon={<ShieldCheck size={24} />}
          title="No matching seller verifications"
          description="Change the status filter or search query and try again."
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
