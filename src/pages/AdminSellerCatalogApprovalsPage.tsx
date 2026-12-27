import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, Store } from "lucide-react";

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
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import { adminDraftApi, type BusinessRole, type SellerPricePolicy } from "../services/sellerCatalogApprovalsApi";
import "../styles/seller-catalog-approvals.css";

type SellerRowSort = "name" | "pending" | "access" | "status";

/** Custom selling-price permission and +/- range for one seller. */
function SellerPriceChecklist({policy, busy, save}: {policy:SellerPricePolicy;busy:boolean;save:(p:SellerPricePolicy)=>Promise<void>}) {
  const [minimum,setMinimum]=useState(String(policy.minimum));
  const [maximum,setMaximum]=useState(String(policy.maximum));
  useEffect(()=>{setMinimum(String(policy.minimum));setMaximum(String(policy.maximum));},[policy.minimum,policy.maximum,policy.enabled]);
  const low=Number(minimum),high=Number(maximum);
  const valid=minimum.trim()!==''&&maximum.trim()!==''&&Number.isFinite(low)&&Number.isFinite(high)&&low<=0&&high>=0&&Math.abs(low)<=1e9&&high<=1e9&&Math.abs(low*100-Math.round(low*100))<0.00001&&Math.abs(high*100-Math.round(high*100))<0.00001;
  return <>
    <label className="sca-toggle"><input type="checkbox" checked={policy.enabled} disabled={busy} onChange={e=>void save({...policy,enabled:e.target.checked})}/>Allow custom pricing (+/−) · Quick Commerce / Farm Direct</label>
    {policy.enabled&&<div className="sca-price-range">
      <label>Minimum (₹)<input aria-label="Minimum price adjustment" type="number" step="0.01" max="0" value={minimum} disabled={busy} onChange={e=>setMinimum(e.target.value)}/></label>
      <label>Maximum (₹)<input aria-label="Maximum price adjustment" type="number" step="0.01" min="0" value={maximum} disabled={busy} onChange={e=>setMaximum(e.target.value)}/></label>
      <button type="button" className="mr-admin-btn secondary sm" disabled={busy||!valid||(low===policy.minimum&&high===policy.maximum)} onClick={()=>void save({enabled:true,minimum:low,maximum:high})}>Save range</button>
      <small>{valid?`Saved range: ₹${policy.minimum} to ₹${policy.maximum} per unit. Narrowing the range clears out-of-range adjustments.`:'Enter a negative or zero minimum and a positive or zero maximum (up to two decimals).'}</small>
    </div>}
  </>;
}
export function AdminSellerCatalogApprovalsPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof adminDraftApi.list>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [accessFilter, setAccessFilter] = useState<"all" | "pending" | "allowed" | "blocked">(
    "all",
  );

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      setData(await adminDraftApi.list());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load sellers.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  async function saveAccess(sellerId: string, enabled: boolean) {
    if (!data || busy) return;
    setBusy(sellerId);
    setError("");
    setMessage("");
    try {
      await adminDraftApi.access(sellerId, enabled, data.csrf_token);
      await load(true);
      setMessage("Seller catalogue permission updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update permission.");
    } finally {
      setBusy("");
    }
  }

  async function savePricePolicy(id: string, policy: SellerPricePolicy) {
    if (!data || busy) return;
    setBusy(id);
    setError("");
    setMessage("");
    try {
      const result = await adminDraftApi.pricePolicy(id, policy, data.csrf_token);
      setData((old) =>
        old ? { ...old, sellers: old.sellers.map((s) => (s.id === id ? { ...s, price_policy: result.policy } : s)) } : old,
      );
      setMessage("Seller custom pricing permission and range updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update custom pricing.");
    } finally {
      setBusy("");
    }
  }

  async function saveRoles(id: string, roles: BusinessRole[], blocked: boolean) {
    if (!data || busy) return;
    setBusy(id);
    setError("");
    setMessage("");
    try {
      await adminDraftApi.businessRoles(id, roles, blocked, data.csrf_token);
      await load(true);
      setMessage("Assigned roles updated.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update roles.");
    } finally {
      setBusy("");
    }
  }

  const pendingCountMap = useMemo(() => {
    const counts = new Map<string, number>();
    (data?.proposals || []).forEach((p) => {
      if (p.status === "pending") {
        counts.set(p.seller_id, (counts.get(p.seller_id) || 0) + 1);
      }
    });
    return counts;
  }, [data?.proposals]);

  const sellers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return (data?.sellers || []).filter((s) => {
      const pendingCount = pendingCountMap.get(s.id) || 0;
      if (accessFilter === "pending" && pendingCount === 0) return false;
      if (accessFilter === "allowed" && !s.access) return false;
      if (accessFilter === "blocked" && !s.blocked) return false;
      if (!q) return true;
      return `${s.name || ""} ${s.email || ""} ${(s.business_roles || []).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [accessFilter, data?.sellers, debouncedSearch, pendingCountMap]);

  const table = useTableControls({
    rows: sellers,
    getRowId: (s) => s.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${accessFilter}`,
    sortAccessors: {
      name: (s) => s.name || s.email || "",
      pending: (s) => pendingCountMap.get(s.id) || 0,
      access: (s) => (s.access ? 1 : 0),
      status: (s) => (s.blocked ? 0 : 1),
    } satisfies Record<SellerRowSort, (s: NonNullable<typeof data>["sellers"][number]) => string | number>,
  });

  const hasActiveFilters = Boolean(searchInput.trim() || accessFilter !== "all");


  return (
    <>
      <AdminPageHeader
        eyebrow="Commerce · Seller Catalogue Governance"
        title="Seller Catalogue & Approvals"
        description="Manage seller submission permissions, business roles, and review queues before any item goes live."
        actions={
          <Link className="mr-admin-btn secondary sm" to="/admin/catalog">
            Open Main Catalogue
          </Link>
        }
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />
      {message && (
        <div className="mr-admin-alert success" role="status">
          {message}
        </div>
      )}

      <AdminFilterToolbar
        searchId="sca-seller-search"
        searchLabel="Find seller"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Search seller name, email, or role…"
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchInput("");
          setAccessFilter("all");
        }}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${sellers.length} of ${data?.sellers?.length || 0} sellers`}
        filters={
          <div className="mr-admin-field" style={{ minWidth: 185 }}>
            <label htmlFor="sca-access-filter">Queue &amp; status</label>
            <select
              id="sca-access-filter"
              className="mr-admin-select"
              value={accessFilter}
              onChange={(e) =>
                setAccessFilter(e.target.value as "all" | "pending" | "allowed" | "blocked")
              }
            >
              <option value="all">All sellers</option>
              <option value="pending">Has pending proposals</option>
              <option value="allowed">Catalogue submissions enabled</option>
              <option value="blocked">Blocked sellers</option>
            </select>
          </div>
        }
      />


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
                      column="name"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Pending Review"
                      column="pending"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>Business Roles</th>
                  <th>
                    <AdminSortButton
                      label="Submissions"
                      column="access"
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
                  <th>Custom Pricing</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((s) => {
                  const pending = pendingCountMap.get(s.id) || 0;
                  return (
                    <tr key={s.id}>
                      <td>
                        <strong>{s.name || s.email}</strong>
                        <small>{s.email}</small>
                      </td>
                      <td>
                        <AdminStatusBadge
                          tone={pending > 0 ? "red" : "neutral"}
                          label={`${pending} request(s)`}
                        />
                      </td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                          {(["farmer", "vendor", "partner"] as BusinessRole[]).map((role) => (
                            <label
                              key={role}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 5,
                                fontSize: 12.5,
                                textTransform: "capitalize",
                                cursor: "pointer",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={(s.business_roles || []).includes(role)}
                                disabled={Boolean(busy)}
                                onChange={(e) =>
                                  void saveRoles(
                                    s.id,
                                    e.target.checked
                                      ? [...(s.business_roles || []), role]
                                      : (s.business_roles || []).filter((r) => r !== role),
                                    Boolean(s.blocked),
                                  )
                                }
                              />
                              <span>{role}</span>
                            </label>
                          ))}
                        </div>
                      </td>
                      <td>
                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12.5,
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={Boolean(busy)}
                            checked={Boolean(s.access)}
                            onChange={(e) => void saveAccess(s.id, e.target.checked)}
                          />
                          <span>{s.access ? "Allowed" : "Restricted"}</span>
                        </label>
                      </td>
                      <td>
                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 6,
                            fontSize: 12.5,
                            cursor: "pointer",
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={Boolean(busy)}
                            checked={Boolean(s.blocked)}
                            onChange={(e) =>
                              void saveRoles(s.id, s.business_roles || [], e.target.checked)
                            }
                          />
                          <AdminStatusBadge
                            status={s.blocked ? "blocked" : "active"}
                            label={s.blocked ? "Blocked" : "Active"}
                          />
                        </label>
                      </td>
                      <td>
                        <div className="sca-price-cell">
                          <SellerPriceChecklist
                            policy={s.price_policy || { enabled: false, minimum: -50, maximum: 50 }}
                            busy={Boolean(busy)}
                            save={(p) => savePricePolicy(s.id, p)}
                          />
                        </div>
                      </td>
                      <td>
                        <AdminRowActionMenu
                          primaryAction={{
                            label: "Review",
                            to: `/admin/seller-catalog-approvals/sellers/${encodeURIComponent(
                              s.id,
                            )}`,
                          }}
                          items={[
                            {
                              id: "open-seller-cat",
                              label: "View Seller Catalogue",
                              icon: <Eye size={14} />,
                              to: `/admin/seller-catalog-approvals/sellers/${encodeURIComponent(
                                s.id,
                              )}`,
                            },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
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
          icon={<Store size={24} />}
          title="No matching seller accounts"
          description="Adjust your search query or permission filter to locate sellers."
        />
      )}
    </>
  );
}

export default AdminSellerCatalogApprovalsPage;
