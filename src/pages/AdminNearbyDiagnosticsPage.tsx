import { type FormEvent, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Radar } from "lucide-react";

import {
  AdminEmptyPanel,
  AdminFilterToolbar,
  AdminPageHeader,
  AdminPagination,
  AdminSortButton,
  AdminStatusBadge,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  errorText,
  isCsrfError,
  loadNearbyDiagnostics,
  syncNearbyInventory,
  type NearbyResponse,
} from "../services/nearbyFulfillmentApi";

type SellerDiag = {
  seller_id: string;
  business_name?: string;
  seller_name?: string;
  distance_km?: number;
  selected_item_count?: number;
  total_available_quantity?: number;
  eligible?: boolean;
  reasons?: string[];
};

type DiagSortKey = "seller" | "distance" | "selected" | "stock" | "eligible";

export function AdminNearbyDiagnosticsPage() {
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [radius, setRadius] = useState("10");
  const [data, setData] = useState<NearbyResponse | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);

  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [eligibleFilter, setEligibleFilter] = useState<"all" | "yes" | "no">("all");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setNotice("");

    try {
      const response = await loadNearbyDiagnostics(
        Number(lat),
        Number(lng),
        Number(radius),
      );
      setData(response);
      setCsrfToken(response.csrf_token || "");
    } catch (error) {
      setNotice(errorText(error, "Unable to load diagnostics."));
    } finally {
      setLoading(false);
    }
  }

  async function sync() {
    if (!csrfToken) {
      setNotice("Run diagnostics first to obtain a security token.");
      return;
    }
    try {
      const response = await syncNearbyInventory(csrfToken);
      setNotice(response.message || "Inventory synchronized.");
    } catch (error) {
      if (isCsrfError(error)) return window.location.reload();
      setNotice(errorText(error, "Unable to synchronize inventory."));
    }
  }

  const report = data?.report || {};
  const sellers = useMemo(
    () => (report.sellers || []) as SellerDiag[],
    [report.sellers],
  );

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return sellers.filter((s) => {
      if (eligibleFilter === "yes" && !s.eligible) return false;
      if (eligibleFilter === "no" && s.eligible) return false;
      if (!q) return true;
      return `${s.business_name || ""} ${s.seller_name || ""} ${s.seller_id} ${(
        s.reasons || []
      ).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedSearch, eligibleFilter, sellers]);

  const table = useTableControls<SellerDiag, DiagSortKey>({
    rows: filtered,
    getRowId: (s) => s.seller_id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${eligibleFilter}:${lat}:${lng}:${radius}`,
    sortAccessors: {
      seller: (s) => s.business_name || s.seller_name || s.seller_id,
      distance: (s) => Number(s.distance_km ?? 99999),
      selected: (s) => Number(s.selected_item_count || 0),
      stock: (s) => Number(s.total_available_quantity || 0),
      eligible: (s) => (s.eligible ? 1 : 0),
    },
  });


  return (
    <>
      <AdminPageHeader
        eyebrow="Delivery · Diagnostics"
        title="Seller Eligibility & Inventory Diagnostics"
        description="Check seller distance, catalogue selection, positive stock availability, and eligibility for any customer coordinates."
        actions={
          <Link className="mr-admin-btn secondary sm" to="/admin/order-allocations">
            Order Allocations
          </Link>
        }
      />

      <form className="mr-admin-toolbar" onSubmit={(e) => void submit(e)}>
        <div className="mr-admin-toolbar-grid">
          <div className="mr-admin-field">
            <label htmlFor="diag-lat">Latitude</label>
            <input
              id="diag-lat"
              className="mr-admin-input"
              value={lat}
              onChange={(event) => setLat(event.target.value)}
              placeholder="e.g. 17.45"
              required
            />
          </div>
          <div className="mr-admin-field">
            <label htmlFor="diag-lng">Longitude</label>
            <input
              id="diag-lng"
              className="mr-admin-input"
              value={lng}
              onChange={(event) => setLng(event.target.value)}
              placeholder="e.g. 78.49"
              required
            />
          </div>
          <div className="mr-admin-field">
            <label htmlFor="diag-rad">Radius (km)</label>
            <input
              id="diag-rad"
              className="mr-admin-input"
              value={radius}
              onChange={(event) => setRadius(event.target.value)}
              placeholder="10"
            />
          </div>
          <div className="mr-admin-actions">
            <button className="mr-admin-btn primary" disabled={loading} type="submit">
              {loading ? "Checking…" : "Run Diagnostics"}
            </button>
            <button className="mr-admin-btn secondary" onClick={() => void sync()} type="button">
              Sync Seller Inventory
            </button>
          </div>
        </div>
      </form>

      {notice && <div className="mr-admin-alert info">{notice}</div>}

      {data && (
        <>
          <section className="mr-admin-stat-strip">
            <div className="mr-admin-stat-tile">
              <span>Sellers Checked</span>
              <strong>{report.seller_count || 0}</strong>
            </div>
            <div className="mr-admin-stat-tile is-red">
              <span>Eligible Sellers</span>
              <strong>{report.eligible_seller_count || 0}</strong>
            </div>
            <div className="mr-admin-stat-tile">
              <span>Active Items</span>
              <strong>{report.active_admin_item_count || 0}</strong>
            </div>
            <div className="mr-admin-stat-tile">
              <span>Search Radius</span>
              <strong>{report.radius_km || 0} km</strong>
            </div>
          </section>

          <AdminFilterToolbar
            searchId="diag-filter"
            searchLabel="Filter sellers"
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Seller name, ID, or reason…"
            hasActiveFilters={Boolean(searchInput.trim() || eligibleFilter !== "all")}
            onReset={() => {
              setSearchInput("");
              setEligibleFilter("all");
            }}
            summaryText={`Showing ${filtered.length} of ${sellers.length} seller(s)`}
            filters={
              <div className="mr-admin-field" style={{ minWidth: 150 }}>
                <label htmlFor="diag-elig">Eligibility</label>
                <select
                  id="diag-elig"
                  className="mr-admin-select"
                  value={eligibleFilter}
                  onChange={(e) => setEligibleFilter(e.target.value as "all" | "yes" | "no")}
                >
                  <option value="all">All sellers</option>
                  <option value="yes">Eligible only</option>
                  <option value="no">Ineligible only</option>
                </select>
              </div>
            }
          />

          {table.pagedRows.length ? (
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
                          label="Distance"
                          column="distance"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Selected"
                          column="selected"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Available"
                          column="stock"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Eligible"
                          column="eligible"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>Reasons</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.pagedRows.map((seller) => (
                      <tr key={seller.seller_id}>
                        <td>
                          <strong>{seller.business_name || seller.seller_name}</strong>
                          <small>{seller.seller_id}</small>
                        </td>
                        <td>{seller.distance_km ?? "—"} km</td>
                        <td>{seller.selected_item_count ?? 0}</td>
                        <td>{seller.total_available_quantity ?? 0}</td>
                        <td>
                          <AdminStatusBadge
                            status={seller.eligible ? "approved" : "rejected"}
                            label={seller.eligible ? "Yes" : "No"}
                          />
                        </td>
                        <td>{(seller.reasons || []).join(", ") || "—"}</td>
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
              icon={<Radar size={24} />}
              title="No sellers match diagnostic filters"
              description="Try loosening search or eligibility filters."
            />
          )}
        </>
      )}
    </>
  );
}
