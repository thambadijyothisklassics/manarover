import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Edit3, Power, Tag } from "lucide-react";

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
  formatDateShort,
  formatInr,
  humanizeLabel,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";

type Coupon = {
  id?: string;
  code: string;
  description?: string;
  discount_type: string;
  discount_value: number;
  minimum_order_amount: number;
  maximum_discount_amount: number;
  usage_limit: number;
  per_user_limit: number;
  usage_count?: number;
  applicable_to: string;
  valid_from: string;
  valid_until: string;
  is_active: boolean;
};

const API = "/react/api/admin/coupons";
const blank = (): Coupon => ({
  code: "",
  description: "",
  discount_type: "percentage",
  discount_value: 10,
  minimum_order_amount: 0,
  maximum_discount_amount: 0,
  usage_limit: 0,
  per_user_limit: 0,
  applicable_to: "all",
  valid_from: "",
  valid_until: "",
  is_active: true,
});
const DATE_INPUT = (v: string) => (v ? v.slice(0, 16) : "");

type CouponSortKey = "code" | "value" | "usage" | "applicable" | "status";

export function AdminOffersPage() {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [csrf, setCsrf] = useState("");
  const [form, setForm] = useState<Coupon>(blank);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [typeFilter, setTypeFilter] = useState<"all" | "percentage" | "fixed">("all");

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const response = await fetch(API, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.success !== true) {
        throw new Error(body.message || `Unable to load coupons (${response.status}).`);
      }
      setCoupons(Array.isArray(body.coupons) ? body.coupons : []);
      if (body.csrf_token) setCsrf(body.csrf_token);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load coupons.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  async function post(url: string, payload?: unknown) {
    const response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: {
        "X-CSRF-Token": csrf,
        ...(payload ? { "Content-Type": "application/json" } : {}),
      },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || body.success !== true) {
      throw new Error(body.message || `Request failed (${response.status}).`);
    }
    return body;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post(API, {
        ...form,
        discount_value: Number(form.discount_value),
        minimum_order_amount: Number(form.minimum_order_amount),
        maximum_discount_amount: Number(form.maximum_discount_amount),
        usage_limit: Number(form.usage_limit),
        per_user_limit: Number(form.per_user_limit),
        valid_from: form.valid_from ? new Date(form.valid_from).toISOString() : "",
        valid_until: form.valid_until ? new Date(form.valid_until).toISOString() : "",
      });
      setNotice("Coupon saved successfully.");
      setForm(blank());
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save coupon.");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(c: Coupon) {
    if (!c.id) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await post(`${API}/${encodeURIComponent(c.id)}/toggle`);
      setNotice(`Coupon ${c.code} updated.`);
      await load(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update coupon.");
    } finally {
      setBusy(false);
    }
  }

  const field = <K extends keyof Coupon>(key: K, value: Coupon[K]) =>
    setForm((old) => ({ ...old, [key]: value }));

  const filteredCoupons = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "inactive" && c.is_active) return false;
      if (typeFilter !== "all" && c.discount_type !== typeFilter) return false;
      if (!q) return true;
      return `${c.code} ${c.description || ""} ${c.applicable_to}`.toLowerCase().includes(q);
    });
  }, [coupons, debouncedSearch, statusFilter, typeFilter]);

  const table = useTableControls<Coupon, CouponSortKey>({
    rows: filteredCoupons,
    getRowId: (c) => c.id || c.code,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${statusFilter}:${typeFilter}`,
    sortAccessors: {
      code: (c) => c.code,
      value: (c) => Number(c.discount_value || 0),
      usage: (c) => Number(c.usage_count || 0),
      applicable: (c) => c.applicable_to,
      status: (c) => (c.is_active ? 1 : 0),
    },
  });

  const hasActiveFilters = Boolean(
    searchInput.trim() || statusFilter !== "all" || typeFilter !== "all",
  );


  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Commerce · Promotions"
        title="Offers & Coupons"
        description="Manage checkout discount rules, caps, usage limits, and coupon availability."
        backTo="/admin/dashboard"
        backLabel="Dashboard"
      />

      <AdminErrorBanner message={error} onRetry={() => void load(false)} />
      {notice && (
        <div className="mr-admin-alert success" role="status">
          {notice}
        </div>
      )}

      <AdminFilterToolbar
        searchId="offers-search"
        searchLabel="Search coupon code or description"
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchPlaceholder="Code or description…"
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchInput("");
          setStatusFilter("all");
          setTypeFilter("all");
        }}
        onRefresh={() => void load(true)}
        refreshing={refreshing}
        summaryText={`Showing ${filteredCoupons.length} of ${coupons.length} coupon(s)`}
        filters={
          <>
            <div className="mr-admin-field" style={{ minWidth: 140 }}>
              <label htmlFor="offers-status">Status</label>
              <select
                id="offers-status"
                className="mr-admin-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="offers-type">Discount type</label>
              <select
                id="offers-type"
                className="mr-admin-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as "all" | "percentage" | "fixed")}
              >
                <option value="all">All types</option>
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed (₹)</option>
              </select>
            </div>
          </>
        }
      />

      <div className="mr-admin-split">
        <div style={{ display: "grid", gap: 12, minWidth: 0 }}>
          {loading && !coupons.length ? (
            <AdminLoadingSkeleton rows={3} />
          ) : table.pagedRows.length ? (
            <>
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>
                        <AdminSortButton
                          label="Coupon"
                          column="code"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Discount"
                          column="value"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Scope"
                          column="applicable"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>
                        <AdminSortButton
                          label="Used"
                          column="usage"
                          sort={table.sort}
                          onSort={table.toggleSort}
                        />
                      </th>
                      <th>Validity</th>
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
                    {table.pagedRows.map((c) => (
                      <tr key={c.id || c.code}>
                        <td>
                          <strong>{c.code}</strong>
                          <small>{c.description || "No description"}</small>
                        </td>
                        <td>
                          <strong>
                            {c.discount_type === "percentage"
                              ? `${c.discount_value}%`
                              : formatInr(c.discount_value)}
                          </strong>
                          {c.minimum_order_amount ? (
                            <small>Min order {formatInr(c.minimum_order_amount)}</small>
                          ) : null}
                        </td>
                        <td>{humanizeLabel(c.applicable_to)}</td>
                        <td>
                          {c.usage_count || 0}
                          {c.usage_limit ? ` / ${c.usage_limit}` : ""}
                        </td>
                        <td>
                          <small>From: {formatDateShort(c.valid_from)}</small>
                          <small>Until: {formatDateShort(c.valid_until)}</small>
                        </td>
                        <td>
                          <AdminStatusBadge status={c.is_active ? "active" : "inactive"} />
                        </td>
                        <td>
                          <AdminRowActionMenu
                            primaryAction={{
                              label: "Edit",
                              onClick: () =>
                                setForm({
                                  ...c,
                                  valid_from: DATE_INPUT(c.valid_from),
                                  valid_until: DATE_INPUT(c.valid_until),
                                }),
                            }}
                            items={[
                              {
                                id: "edit",
                                label: "Edit Coupon",
                                icon: <Edit3 size={14} />,
                                onClick: () =>
                                  setForm({
                                    ...c,
                                    valid_from: DATE_INPUT(c.valid_from),
                                    valid_until: DATE_INPUT(c.valid_until),
                                  }),
                              },
                              {
                                id: "toggle",
                                label: c.is_active ? "Disable Coupon" : "Enable Coupon",
                                icon: <Power size={14} />,
                                danger: c.is_active,
                                disabled: busy,
                                onClick: () => void toggle(c),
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
                itemLabel="coupons"
              />
            </>
          ) : (
            <AdminEmptyPanel
              icon={<Tag size={24} />}
              title={hasActiveFilters ? "No matching coupons" : "No coupons configured yet"}
              description={
                hasActiveFilters
                  ? "Adjust your search or status filter."
                  : "Create your first checkout discount coupon using the form."
              }
            />
          )}
        </div>

        <section className="mr-admin-card mr-admin-sticky">
          <div className="mr-admin-card-head">
            <div>
              <h2>{form.id ? `Edit ${form.code}` : "Create New Coupon"}</h2>
              <p>Set discount thresholds, caps, and validity window.</p>
            </div>
          </div>
          <form className="mr-admin-form" onSubmit={(e) => void save(e)}>
            <div className="mr-admin-field">
              <label>Coupon code</label>
              <input
                className="mr-admin-input"
                required
                maxLength={40}
                value={form.code}
                onChange={(e) => field("code", e.target.value.toUpperCase())}
              />
            </div>
            <div className="mr-admin-field">
              <label>Description</label>
              <input
                className="mr-admin-input"
                maxLength={300}
                value={form.description || ""}
                onChange={(e) => field("description", e.target.value)}
              />
            </div>
            <div className="mr-admin-form-grid">
              <div className="mr-admin-field">
                <label>Discount type</label>
                <select
                  className="mr-admin-select"
                  value={form.discount_type}
                  onChange={(e) => field("discount_type", e.target.value)}
                >
                  <option value="percentage">Percentage</option>
                  <option value="fixed">Fixed amount</option>
                </select>
              </div>
              <div className="mr-admin-field">
                <label>Discount value</label>
                <input
                  className="mr-admin-input"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={form.discount_value}
                  onChange={(e) => field("discount_value", Number(e.target.value))}
                />
              </div>
              <div className="mr-admin-field">
                <label>Minimum order ₹</label>
                <input
                  className="mr-admin-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.minimum_order_amount}
                  onChange={(e) => field("minimum_order_amount", Number(e.target.value))}
                />
              </div>
              <div className="mr-admin-field">
                <label>Max discount ₹</label>
                <input
                  className="mr-admin-input"
                  type="number"
                  min="0"
                  step="0.01"
                  value={form.maximum_discount_amount}
                  onChange={(e) => field("maximum_discount_amount", Number(e.target.value))}
                />
              </div>
              <div className="mr-admin-field">
                <label>Total usage limit (0 = none)</label>
                <input
                  className="mr-admin-input"
                  type="number"
                  min="0"
                  value={form.usage_limit}
                  onChange={(e) => field("usage_limit", Number(e.target.value))}
                />
              </div>
              <div className="mr-admin-field">
                <label>Per-user limit (0 = none)</label>
                <input
                  className="mr-admin-input"
                  type="number"
                  min="0"
                  value={form.per_user_limit}
                  onChange={(e) => field("per_user_limit", Number(e.target.value))}
                />
              </div>
            </div>
            <div className="mr-admin-field">
              <label>Applicable to</label>
              <select
                className="mr-admin-select"
                value={form.applicable_to}
                onChange={(e) => field("applicable_to", e.target.value)}
              >
                <option value="all">All eligible orders</option>
                <option value="catalogue">Catalogue items</option>
                <option value="subscriptions">Subscriptions</option>
              </select>
            </div>
            <div className="mr-admin-form-grid">
              <div className="mr-admin-field">
                <label>Valid from</label>
                <input
                  className="mr-admin-input"
                  type="datetime-local"
                  value={DATE_INPUT(form.valid_from)}
                  onChange={(e) => field("valid_from", e.target.value)}
                />
              </div>
              <div className="mr-admin-field">
                <label>Valid until</label>
                <input
                  className="mr-admin-input"
                  type="datetime-local"
                  value={DATE_INPUT(form.valid_until)}
                  onChange={(e) => field("valid_until", e.target.value)}
                />
              </div>
            </div>
            <label className="mr-admin-checkbox-card">
              <input
                type="checkbox"
                checked={form.is_active}
                onChange={(e) => field("is_active", e.target.checked)}
              />
              <span>Active coupon</span>
            </label>
            <div className="mr-admin-actions">
              <button disabled={busy || !csrf} className="mr-admin-btn primary" type="submit">
                {busy ? "Saving…" : form.id ? "Update Coupon" : "Create Coupon"}
              </button>
              {form.id && (
                <button
                  type="button"
                  className="mr-admin-btn secondary"
                  onClick={() => setForm(blank())}
                >
                  Cancel edit
                </button>
              )}
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
