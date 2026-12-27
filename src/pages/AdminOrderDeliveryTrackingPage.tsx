import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

const API_PREFIX = "/react/api/commerce";

type DeliveryItem = Record<string, any> & {
  order_id: string;
  order_number?: string;
  customer_name?: string;
  customer_phone?: string;
  item_index?: number;
  item_id?: string;
  name?: string;
  quantity?: number;
  product_type?: string;
  selected_delivery_time_slots?: string[];
  customer_selected_delivery_time_slots?: string[];
  delivery_time_slot?: string;
  delivery_type?: string;
  promised_delivery_date?: string;
  delivery_status?: string;
  delivery_tracking_id: string;
  delivery_admin_note?: string;
};

interface TrackingResponse {
  success?: boolean;
  message?: string;
  delivery_items?: DeliveryItem[];
  count?: number;
  summary?: {
    total_items?: number;
    due_today?: number;
    delivered?: number;
    pending?: number;
    status_counts?: Record<string, number>;
  };
  allowed_statuses?: string[];
  timezone?: string;
  csrf_token?: string;
}

interface EditDraft {
  promised_delivery_date: string;
  delivery_status: string;
  delivery_admin_note: string;
}

function apiUrl(path: string): string {
  const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  return `${base}${path}`;
}

function title(value: unknown): string {
  return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function selectedTimes(item: DeliveryItem): string[] {
  const supplied = item.customer_selected_delivery_time_slots || item.selected_delivery_time_slots || [];
  if (Array.isArray(supplied) && supplied.length) {
    return [...new Set(supplied.map(String).filter((slot) => ["morning", "evening"].includes(slot)))];
  }
  if (item.delivery_time_slot === "both") return ["morning", "evening"];
  return ["morning", "evening"].includes(String(item.delivery_time_slot))
    ? [String(item.delivery_time_slot)]
    : [];
}

function speedLabel(value: unknown): string {
  if (value === "instant_delivery") return "Quick Delivery";
  if (value === "one_day_delivery") return "General Delivery";
  return title(value);
}

function initialDraft(item: DeliveryItem): EditDraft {
  return {
    promised_delivery_date: String(item.promised_delivery_date || ""),
    delivery_status: String(item.delivery_status || "scheduled"),
    delivery_admin_note: String(item.delivery_admin_note || ""),
  };
}

export function AdminOrderDeliveryTrackingPage() {
  const [data, setData] = useState<TrackingResponse | null>(null);
  const [drafts, setDrafts] = useState<Record<string, EditDraft>>({});
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [timeFilter, setTimeFilter] = useState("all");
  const [speedFilter, setSpeedFilter] = useState("all");
  const [productFilter, setProductFilter] = useState("all");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(apiUrl(`${API_PREFIX}/admin/delivery-orders`), {
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      const payload = (await response.json().catch(() => ({}))) as TrackingResponse;
      if (response.status === 401) {
        window.location.assign("/");
        return;
      }
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || "Unable to load delivery tracking.");
      }
      setData(payload);
      setDrafts(
        Object.fromEntries(
          (payload.delivery_items || []).map((item) => [
            item.delivery_tracking_id,
            initialDraft(item),
          ]),
        ),
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load delivery tracking.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const items = data?.delivery_items || [];
  const productOptions = useMemo(
    () => [...new Set(items.map((item) => String(item.product_type || "Products")))].sort(),
    [items],
  );

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      const times = selectedTimes(item);
      if (dateFilter && item.promised_delivery_date !== dateFilter) return false;
      if (statusFilter !== "all" && item.delivery_status !== statusFilter) return false;
      if (timeFilter !== "all" && !times.includes(timeFilter)) return false;
      if (speedFilter !== "all" && item.delivery_type !== speedFilter) return false;
      if (productFilter !== "all" && String(item.product_type || "Products") !== productFilter) return false;
      if (!query) return true;
      return [item.order_number, item.customer_name, item.customer_phone, item.name, item.item_id]
        .some((value) => String(value || "").toLowerCase().includes(query));
    });
  }, [dateFilter, items, productFilter, search, speedFilter, statusFilter, timeFilter]);

  function changeDraft(trackingId: string, field: keyof EditDraft, value: string) {
    setDrafts((current) => ({
      ...current,
      [trackingId]: {
        ...(current[trackingId] || { promised_delivery_date: "", delivery_status: "scheduled", delivery_admin_note: "" }),
        [field]: value,
      },
    }));
  }

  async function save(item: DeliveryItem) {
    const trackingId = item.delivery_tracking_id;
    const draft = drafts[trackingId] || initialDraft(item);
    if (!data?.csrf_token) return;
    setWorking(trackingId);
    setNotice("");
    setError("");
    try {
      const body = new URLSearchParams({
        ...draft,
        csrf_token: data.csrf_token,
      });
      const response = await fetch(
        apiUrl(`${API_PREFIX}/admin/delivery-orders/${encodeURIComponent(item.order_id)}/items/${encodeURIComponent(trackingId)}`),
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "X-CSRF-Token": data.csrf_token,
          },
          body: body.toString(),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as TrackingResponse;
      if (response.status === 403) {
        window.location.reload();
        return;
      }
      if (!response.ok || payload.success !== true) {
        throw new Error(payload.message || "Unable to update delivery item.");
      }
      setNotice(payload.message || "Delivery item updated.");
      await load();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to update delivery item.");
    } finally {
      setWorking("");
    }
  }

  const summary = data?.summary || {};

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Admin delivery control</span>
          <h1>Order Delivery Tracking</h1>
          <p>Track every item, change promised dates, and record delivery completion in Indian time.</p>
        </div>
        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin">
            Back to Admin
          </Link>
        </div>
      </section>

      <section className="mr-admin-stat-strip">
        <article className="mr-admin-stat-tile">
          <span>Total delivery items</span>
          <strong>{summary.total_items || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile is-red">
          <span>Due today (IST)</span>
          <strong>{summary.due_today || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Pending delivery</span>
          <strong>{summary.pending || 0}</strong>
        </article>
        <article className="mr-admin-stat-tile">
          <span>Delivered</span>
          <strong>{summary.delivered || 0}</strong>
        </article>
      </section>

      <section className="mr-admin-toolbar">
        <div className="mr-admin-toolbar-grid">
          <div className="mr-admin-field">
            <label>Search</label>
            <input className="mr-admin-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Order, customer, phone or item" />
          </div>
          <div className="mr-admin-field">
            <label>Delivery date</label>
            <input className="mr-admin-input" type="date" value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} />
          </div>
          <div className="mr-admin-field">
            <label>Status</label>
            <select className="mr-admin-select" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="all">All statuses</option>
              {(data?.allowed_statuses || []).map((status) => (
                <option value={status} key={status}>{title(status)}</option>
              ))}
            </select>
          </div>
          <div className="mr-admin-field">
            <label>Selected time</label>
            <select className="mr-admin-select" value={timeFilter} onChange={(event) => setTimeFilter(event.target.value)}>
              <option value="all">All times</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
            </select>
          </div>
          <div className="mr-admin-field">
            <label>Delivery speed</label>
            <select className="mr-admin-select" value={speedFilter} onChange={(event) => setSpeedFilter(event.target.value)}>
              <option value="all">All speeds</option>
              <option value="instant_delivery">Quick Delivery</option>
              <option value="one_day_delivery">General Delivery</option>
            </select>
          </div>
          <div className="mr-admin-field">
            <label>Product type</label>
            <select className="mr-admin-select" value={productFilter} onChange={(event) => setProductFilter(event.target.value)}>
              <option value="all">All products</option>
              {productOptions.map((value) => (
                <option value={value} key={value}>{value}</option>
              ))}
            </select>
          </div>
          <div>
            <button
              className="mr-admin-btn secondary"
              type="button"
              onClick={() => {
                setSearch("");
                setDateFilter("");
                setStatusFilter("all");
                setTimeFilter("all");
                setSpeedFilter("all");
                setProductFilter("all");
              }}
            >
              Clear
            </button>
          </div>
        </div>
      </section>

      {notice && <div className="mr-admin-alert success">{notice}</div>}
      {error && <div className="mr-admin-alert danger">{error}</div>}

      <div className="mr-admin-table-wrap">
        {loading ? (
          <div className="mr-admin-loading-space" aria-hidden="true" />
        ) : filteredItems.length ? (
          <table className="mr-admin-table">
            <thead>
              <tr>
                <th>Order / Customer</th>
                <th>Item and Plan</th>
                <th>Current Tracking</th>
                <th>Admin Update</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((item) => {
                const draft = drafts[item.delivery_tracking_id] || initialDraft(item);
                return (
                  <tr key={item.delivery_tracking_id}>
                    <td>
                      <strong>{item.order_number}</strong>
                      <small>{item.customer_name || "Customer"}</small>
                      <small>{item.customer_phone || "No phone"}</small>
                    </td>
                    <td>
                      <strong>{item.name || item.item_id}</strong>
                      <small>Quantity {item.quantity || 1}</small>
                      <div className="mr-admin-tags">
                        <span className="mr-admin-pill neutral">Product: {item.product_type || "Products"}</span>
                        {selectedTimes(item).map((slot) => (
                          <span className="mr-admin-pill success" key={slot}>✓ {title(slot)}</span>
                        ))}
                        <span className="mr-admin-pill neutral">{speedLabel(item.delivery_type)}</span>
                      </div>
                    </td>
                    <td>
                      <strong>{item.promised_delivery_date || "Not scheduled"}</strong>
                      <small>{title(item.delivery_status || "scheduled")}</small>
                      {item.delivery_admin_note && <small>Note: {item.delivery_admin_note}</small>}
                    </td>
                    <td>
                      <div className="mr-admin-delivery-editor">
                        <input
                          className="mr-admin-input"
                          aria-label="Promised delivery date"
                          type="date"
                          value={draft.promised_delivery_date}
                          onChange={(event) => changeDraft(item.delivery_tracking_id, "promised_delivery_date", event.target.value)}
                        />
                        <select
                          className="mr-admin-select"
                          aria-label="Delivery status"
                          value={draft.delivery_status}
                          onChange={(event) => changeDraft(item.delivery_tracking_id, "delivery_status", event.target.value)}
                        >
                          {(data?.allowed_statuses || []).map((status) => (
                            <option value={status} key={status}>{title(status)}</option>
                          ))}
                        </select>
                        <textarea
                          className="mr-admin-textarea"
                          aria-label="Admin note"
                          value={draft.delivery_admin_note}
                          placeholder="Reason for delay or reschedule"
                          onChange={(event) => changeDraft(item.delivery_tracking_id, "delivery_admin_note", event.target.value)}
                        />
                        <button
                          className="mr-admin-btn primary"
                          type="button"
                          disabled={working === item.delivery_tracking_id}
                          onClick={() => void save(item)}
                        >
                          {working === item.delivery_tracking_id ? "Saving…" : "Save"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="mr-admin-empty">
            <h3>No delivery items match these filters</h3>
          </div>
        )}
      </div>
    </div>
  );
}
