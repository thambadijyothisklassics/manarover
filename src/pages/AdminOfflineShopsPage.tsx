import { useCallback, useEffect, useMemo, useState } from "react";
import { MapPin, Store } from "lucide-react";

import {
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminSortButton,
  AdminStatusBadge,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  createAdminOfflineShop,
  getOfflineAdminShops,
  reviewOfflineShop,
  type OfflineSellerCandidate,
  type OfflineShop,
} from "../services/offlineShopApi";

type ShopSortKey = "name" | "category" | "seller" | "status" | "radius";

export function AdminOfflineShopsPage() {
  const [shops, setShops] = useState<OfflineShop[]>([]);
  const [sellers, setSellers] = useState<OfflineSellerCandidate[]>([]);
  const [sellerId, setSellerId] = useState("");
  const [newShop, setNewShop] = useState({
    name: "",
    address: "",
    latitude: "",
    longitude: "",
    public_phone: "",
    category: "General",
    opening_time: "09:00",
    closing_time: "21:00",
    service_radius_km: "10",
    takeaway: true,
    home_delivery: true,
  });
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [filter, setFilter] = useState("all");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [center, setCenter] = useState<{ latitude: number; longitude: number } | null>(null);
  const [radius, setRadius] = useState(20);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const result = await getOfflineAdminShops();
      setShops(result.shops || []);
      setSellers(result.eligible_sellers || []);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  async function review(shop: OfflineShop, status: "approved" | "rejected" | "suspended") {
    setBusy(shop.id);
    setError("");
    setNotice("");
    try {
      await reviewOfflineShop(shop.id, status, notes[shop.id] || "");
      setNotice(`${shop.name}: ${status}`);
      await load(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function chooseSeller(id: string) {
    setSellerId(id);
    const account = sellers.find((s) => s.id === id);
    if (account) {
      setNewShop((p) => ({
        ...p,
        name: account.business_name || `${account.name} Shop`,
        address: account.address || "",
        latitude: String(account.latitude ?? ""),
        longitude: String(account.longitude ?? ""),
      }));
    }
  }

  async function createShop() {
    if (!sellerId) return;
    setBusy(sellerId);
    setError("");
    setNotice("");
    try {
      await createAdminOfflineShop(sellerId, { ...newShop });
      setNotice("Offline shop created and published.");
      setSellerId("");
      await load(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const distance = useCallback(
    (shop: OfflineShop) => {
      if (!center) return null;
      const toRad = (n: number) => (n * Math.PI) / 180;
      const a = toRad(center.latitude);
      const b = toRad(shop.latitude);
      const delta = toRad(shop.latitude - center.latitude);
      const x =
        Math.sin(delta / 2) ** 2 +
        Math.cos(a) * Math.cos(b) * Math.sin(toRad(shop.longitude - center.longitude) / 2) ** 2;
      return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
    },
    [center],
  );

  const shown = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return shops
      .filter((shop) => {
        if (filter !== "all" && shop.status !== filter) return false;
        if (center && (distance(shop) ?? Infinity) > radius) return false;
        if (!q) return true;
        return `${shop.name} ${shop.category || ""} ${shop.seller_name || ""} ${
          shop.seller_email || ""
        } ${shop.address || ""} ${shop.phone || ""}`
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (distance(a) ?? Infinity) - (distance(b) ?? Infinity));
  }, [center, debouncedSearch, distance, filter, radius, shops]);

  const table = useTableControls<OfflineShop, ShopSortKey>({
    rows: shown,
    getRowId: (s) => s.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${filter}:${center ? radius : "all"}`,
    sortAccessors: {
      name: (s) => s.name,
      category: (s) => s.category || "",
      seller: (s) => s.seller_name || "",
      status: (s) => s.status || "",
      radius: (s) => Number(s.service_radius_km || 0),
    },
  });

  const hasActiveFilters = Boolean(searchInput.trim() || filter !== "all" || center);


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Network · Physical Storefronts"
        title="Store Management"
        description="Review seller pickup storefronts, GPS locations, operating hours, and takeaway/home-delivery rules."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />
      {notice && (
        <div className="mr-admin-alert success" role="status">
          {notice}
        </div>
      )}

      <section className="mr-admin-card mr-admin-stack">
        <div className="mr-admin-card-head">
          <div>
            <h2>Add a Store</h2>
            <p>Choose an approved seller account and enter physical shop details and GPS coordinates.</p>
          </div>
          <span className="mr-admin-pill red">Eligible seller accounts: {sellers.length}</span>
        </div>
        <div className="mr-admin-form-grid three">
          <div className="mr-admin-field">
            <label htmlFor="os-seller">Seller account</label>
            <select
              id="os-seller"
              className="mr-admin-select"
              value={sellerId}
              onChange={(e) => chooseSeller(e.target.value)}
            >
              <option value="">Select approved seller</option>
              {sellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  {seller.business_name || seller.name} ({seller.id.slice(0, 8)})
                </option>
              ))}
            </select>
          </div>
          {(
            [
              "name",
              "address",
              "latitude",
              "longitude",
              "public_phone",
              "category",
              "opening_time",
              "closing_time",
              "service_radius_km",
            ] as const
          ).map((k) => (
            <div className="mr-admin-field" key={k}>
              <label>{humanizeLabel(k)}</label>
              <input
                className="mr-admin-input"
                type={k.includes("time") ? "time" : "text"}
                value={newShop[k] as string}
                onChange={(e) => setNewShop((p) => ({ ...p, [k]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="mr-admin-actions">
          <label className="mr-admin-checkbox-card">
            <input
              type="checkbox"
              checked={newShop.takeaway}
              onChange={(e) => setNewShop((p) => ({ ...p, takeaway: e.target.checked }))}
            />
            <span>Takeaway</span>
          </label>
          <label className="mr-admin-checkbox-card">
            <input
              type="checkbox"
              checked={newShop.home_delivery}
              onChange={(e) => setNewShop((p) => ({ ...p, home_delivery: e.target.checked }))}
            />
            <span>Home delivery</span>
          </label>
          <button
            type="button"
            className="mr-admin-btn primary"
            disabled={!sellerId || busy !== null}
            onClick={() => void createShop()}
          >
            {busy === sellerId ? "Publishing…" : "Create & Publish Shop"}
          </button>
        </div>
      </section>

      <AdminFilterToolbar
        searchId="os-search"
        searchLabel="Search shops"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Shop, seller, category, phone, or address…"
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchInput("");
          setFilter("all");
          setCenter(null);
        }}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${shown.length} of ${shops.length} shop(s)`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 165 }}>
              <label htmlFor="os-status">Approval status</label>
              <select
                id="os-status"
                className="mr-admin-select"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {["all", "pending", "approved", "rejected", "suspended"].map((s) => (
                  <option key={s} value={s}>
                    {humanizeLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="mr-admin-btn secondary sm"
              onClick={() =>
                navigator.geolocation?.getCurrentPosition(
                  (p) => setCenter({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
                  () => setError("Could not access your GPS location."),
                  { enableHighAccuracy: false, timeout: 12000 },
                )
              }
            >
              <MapPin size={13} />
              <span>Near Me</span>
            </button>
            {center && (
              <div className="mr-admin-field" style={{ minWidth: 115 }}>
                <label htmlFor="os-radius">Radius</label>
                <select
                  id="os-radius"
                  className="mr-admin-select"
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                >
                  {[5, 10, 20, 50, 100].map((k) => (
                    <option key={k} value={k}>
                      {k} km
                    </option>
                  ))}
                </select>
              </div>
            )}
          </>
        }
      />

      {loading && !shops.length ? (
        <AdminLoadingSkeleton rows={3} />
      ) : table.pagedRows.length ? (
        <>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>
                    <AdminSortButton
                      label="Shop & Location"
                      column="name"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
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
                      label="Category"
                      column="category"
                      sort={table.sort}
                      onSort={table.toggleSort}
                    />
                  </th>
                  <th>
                    <AdminSortButton
                      label="Hours & Radius"
                      column="radius"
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
                  <th>Review Note &amp; Decision</th>
                </tr>
              </thead>
              <tbody>
                {table.pagedRows.map((shop) => (
                  <tr key={shop.id}>
                    <td>
                      <strong>{shop.name}</strong>
                      <small>
                        {shop.address}
                        {shop.landmark ? ` · ${shop.landmark}` : ""}
                      </small>
                      <small>
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${shop.latitude}&mlon=${shop.longitude}#map=16/${shop.latitude}/${shop.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "var(--mr-red)", fontWeight: 500 }}
                        >
                          GPS Map
                        </a>
                        {center && distance(shop) !== null
                          ? ` · ${distance(shop)?.toFixed(1)} km`
                          : ""}
                      </small>
                    </td>
                    <td>
                      <strong>{shop.seller_name}</strong>
                      <small>
                        {shop.phone} · {shop.seller_email}
                      </small>
                    </td>
                    <td>
                      {shop.category || "General"}
                      <small>
                        {[shop.takeaway && "Takeaway", shop.home_delivery && "Home delivery"]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </small>
                    </td>
                    <td>
                      {shop.opening_time} – {shop.closing_time}
                      <small>{shop.service_radius_km} km radius</small>
                    </td>
                    <td>
                      <AdminStatusBadge status={shop.status} />
                      {shop.review_note ? <small>Note: {shop.review_note}</small> : null}
                    </td>
                    <td style={{ minWidth: 250 }}>
                      <div style={{ display: "grid", gap: 6 }}>
                        <input
                          type="text"
                          className="mr-admin-input"
                          style={{ minHeight: 34, padding: "4px 8px", fontSize: 12.5 }}
                          placeholder="Optional review note…"
                          value={notes[shop.id] || ""}
                          onChange={(e) => setNotes((v) => ({ ...v, [shop.id]: e.target.value }))}
                        />
                        <div className="mr-admin-actions">
                          <button
                            type="button"
                            disabled={busy !== null}
                            className="mr-admin-btn primary sm"
                            onClick={() => void review(shop, "approved")}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={busy !== null}
                            className="mr-admin-btn secondary sm"
                            onClick={() => void review(shop, "rejected")}
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={busy !== null}
                            className="mr-admin-btn danger sm"
                            onClick={() => void review(shop, "suspended")}
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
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
            itemLabel="shops"
          />
        </>
      ) : (
        <AdminEmptyPanel
          icon={<Store size={24} />}
          title="No matching Stores"
          description="Sellers can submit their physical storefront details from their seller dashboard."
        />
      )}
    </div>
  );
}
