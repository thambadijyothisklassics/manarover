import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  adminDraftApi,
  proposalMediaLink,
  type CatalogProposal,
} from "../services/sellerCatalogApprovalsApi";

import { SellerPriceAdjustments } from "../components/SellerPriceAdjustments";
type Mode = "quick" | "general" | "farmer";
const channel = (row: { catalogue_channel?: unknown; delivery_type?: unknown }): Mode =>
  row.catalogue_channel === "farmer"
    ? "farmer"
    : row.delivery_type === "instant_delivery"
      ? "quick"
      : "general";
const fmt = (v: unknown) => String(v ?? "");
const money = (v: unknown) => `₹${Number(v || 0).toFixed(2)}`;
const names: { id: Mode; name: string; sub: string }[] = [
  { id: "quick", name: "Quick Commerce", sub: "Express delivery" },
  { id: "general", name: "RoverMart", sub: "Scheduled delivery" },
  { id: "farmer", name: "Farm Direct", sub: "Farmer harvest listings" },
];

export function AdminSellerIndividualCataloguePage() {
  const { sellerId = "" } = useParams();
  const location = useLocation();
  const returnMessage = (location.state as { message?: string } | null)?.message;
  const navigate = useNavigate();
  const [data, setData] =
    useState<Awaited<ReturnType<typeof adminDraftApi.sellerCatalogue>> | null>(null);
  const rawMode = new URLSearchParams(location.search).get("delivery");
  const mode: Mode =
    rawMode === "general" || rawMode === "farmer" ? rawMode : "quick";
  const setMode = (next: Mode) =>
    navigate(
      `/admin/seller-catalog-approvals/sellers/${encodeURIComponent(sellerId)}?delivery=${next}`,
    );
  const [query, setQuery] = useState("");
  const [focusedItem, setFocusedItem] = useState<{ id: string; revision: number }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminDraftApi.sellerCatalogue(sellerId));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load seller catalogue");
    } finally {
      setLoading(false);
    }
  }, [sellerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const pending = useMemo(
    () =>
      (data?.proposals || []).filter(
        (p) =>
          p.status === "pending" &&
          channel({
            catalogue_channel:
              p.resolved_catalogue_channel || p.data.catalogue_channel,
            delivery_type: p.resolved_delivery_type || p.data.delivery_type,
          }) === mode,
      ),
    [data, mode],
  );
  const categories = useMemo(
    () =>
      (data?.categories || [])
        .filter((c) => channel(c) === mode)
        .sort((a, b) => Number(a.serial_number || 0) - Number(b.serial_number || 0)),
    [data, mode],
  );
  const filtered = useMemo(
    () =>
      categories.filter((c) =>
        `${c.name} ${c.slug || ""} ${(c.items || [])
          .map((i) => `${fmt(i.name)} ${fmt(i.sku)}`)
          .join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [categories, query],
  );

  const reviewHref = (p: CatalogProposal) =>
    `/admin/seller-catalog-approvals/proposals/${encodeURIComponent(p.id)}`;
  const editContext = `delivery=${encodeURIComponent(mode)}&sellerId=${encodeURIComponent(
    sellerId,
  )}`;
  const editCategoryHref = (categoryId: string) =>
    `/admin/catalog/categories/${encodeURIComponent(categoryId)}/edit?${editContext}`;
  const editItemHref = (categoryId: string, itemId: string) =>
    `/admin/catalog/categories/${encodeURIComponent(
      categoryId,
    )}/items/${encodeURIComponent(itemId)}/edit?${editContext}`;

  return (
    <>
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Individual Seller Catalogue</span>
          <h1>{data?.seller.name || "Seller"} — Categories &amp; Items</h1>
          <p>
            {data?.seller.email} · Seller-owned products are isolated from other sellers.
            Review every proposed change before publishing.
          </p>
        </div>
        <div className="mr-admin-actions">
          {mode !== "general" && (
            <a className="mr-admin-btn primary" href="#seller-product-pricing">
              Manage inventory prices
            </a>
          )}
          <Link className="mr-admin-btn secondary" to="/admin/seller-catalog-approvals">
            Choose another seller
          </Link>
        </div>
      </section>

      {returnMessage && (
        <div role="status" className="mr-admin-alert success">
          {returnMessage}
        </div>
      )}
      {error && (
        <div role="alert" className="mr-admin-alert danger">
          {error}
        </div>
      )}
      {loading && <div className="mr-admin-skeleton" />}

      <nav className="mr-cat-channel-tabs" aria-label="Seller catalogue section">
        {names.map((n) => (
          <button
            key={n.id}
            type="button"
            className={`mr-cat-channel-tab ${mode === n.id ? "is-active" : ""}`}
            onClick={() => setMode(n.id)}
          >
            <div>
              <strong>{n.name}</strong>
              <small>{n.sub}</small>
            </div>
          </button>
        ))}
      </nav>

      {mode !== "general" ? (
        <SellerPriceAdjustments key={`${sellerId}-${mode}`} sellerId={sellerId} focusedItem={focusedItem} scope={mode} />
      ) : (
        <div className="mr-admin-alert">
          RoverMart uses the original catalogue price. Seller custom pricing is not available for this channel.
        </div>
      )}

      {data && (
        <>
          <section className="mr-admin-toolbar">
            <div className="mr-admin-field" style={{ flex: 1 }}>
              <label htmlFor="seller-cat-search">Search categories and items</label>
              <input
                id="seller-cat-search"
                className="mr-admin-input"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Name, SKU or category…"
              />
            </div>
          </section>

          <section className="mr-admin-stat-strip">
            <div className="mr-admin-stat-tile">
              <span>Seller Categories</span>
              <strong>{categories.length}</strong>
            </div>
            <div className="mr-admin-stat-tile">
              <span>Active Categories</span>
              <strong>{categories.filter((c) => c.is_active !== false).length}</strong>
            </div>
            <div className="mr-admin-stat-tile">
              <span>Seller Items</span>
              <strong>{categories.reduce((n, c) => n + c.items.length, 0)}</strong>
            </div>
            <div className="mr-admin-stat-tile">
              <span>Active Items</span>
              <strong>
                {categories.reduce(
                  (n, c) => n + c.items.filter((i) => i.is_active !== false).length,
                  0,
                )}
              </strong>
            </div>
            <div className="mr-admin-stat-tile is-red">
              <span>Awaiting Approval</span>
              <strong>{pending.length}</strong>
            </div>
          </section>

          <section style={{ display: "grid", gap: 16 }}>
            {filtered.map((cat) => (
              <article
                className="mr-admin-card"
                style={{ padding: 0, overflow: "hidden" }}
                key={cat.id}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 14,
                    padding: "16px 20px",
                    borderBottom: "1px solid var(--mr-border)",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    {cat.image_url ? (
                      <img className="mr-thumb lg" src={fmt(cat.image_url)} alt="" />
                    ) : (
                      <div className="mr-thumb lg">{cat.name[0]}</div>
                    )}
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <h2 style={{ margin: 0, fontSize: 16 }}>{cat.name}</h2>
                        <span
                          className={`mr-admin-pill ${
                            cat.is_active !== false ? "success" : "danger"
                          }`}
                        >
                          {cat.is_active !== false ? "Active" : "Inactive"}
                        </span>
                        {cat.is_shared && (
                          <span className="mr-admin-pill red">
                            Shared parent · Seller items below
                          </span>
                        )}
                      </div>
                      <p style={{ margin: "4px 0", fontSize: 13, color: "var(--mr-muted)" }}>
                        {cat.description || ""}
                      </p>
                      <div style={{ display: "flex", gap: 6 }}>
                        <span className="mr-admin-pill neutral">
                          Serial #{fmt(cat.serial_number)}
                        </span>
                        <span className="mr-admin-pill neutral">
                          {cat.items.length} item(s)
                        </span>
                      </div>
                    </div>
                  </div>
                  <Link
                    className="mr-admin-btn secondary sm"
                    to={editCategoryHref(cat.id)}
                  >
                    {cat.is_shared ? "Edit Shared Category" : "Edit Category"}
                  </Link>
                </div>

                {cat.is_shared && (
                  <div className="mr-admin-alert warning" style={{ margin: "12px 16px" }}>
                    Shared category: admin edits affect all sellers using it. Rows below
                    belong only to this seller.
                  </div>
                )}

                <div className="mr-admin-table-wrap" style={{ border: 0, borderRadius: 0 }}>
                  <table className="mr-admin-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>SKU</th>
                        <th>Price</th>
                        <th>Stock</th>
                        <th>Status</th>
                        <th>Review</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cat.items.map((item) => (
                        <tr key={fmt(item.id)}>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                              {item.image_url ? (
                                <img className="mr-thumb" src={fmt(item.image_url)} alt="" />
                              ) : null}
                              <strong>{fmt(item.name)}</strong>
                            </div>
                          </td>
                          <td>{fmt(item.sku)}</td>
                          <td>{money(item.price)}</td>
                          <td>{fmt(item.stock_quantity)}</td>
                          <td>
                            <span
                              className={`mr-admin-pill ${
                                item.is_active === false ? "danger" : "success"
                              }`}
                            >
                              {item.is_active === false ? "Inactive" : "Active"}
                            </span>
                          </td>
                          <td>
                            {pending
                              .filter((p) => p.target_id === item.id)
                              .map((p) => (
                                <Link
                                  key={p.id}
                                  className="mr-admin-btn secondary sm"
                                  to={reviewHref(p)}
                                >
                                  Review pending edit
                                </Link>
                              ))}
                          </td>
                          <td>
                            <div className="mr-admin-actions">
                              <Link
                                className="mr-admin-btn secondary sm"
                                to={editItemHref(cat.id, fmt(item.id))}
                              >
                                Edit Product
                              </Link>
                              {mode !== "general" && (
                                <a
                                  className="mr-admin-btn secondary sm"
                                  href="#seller-product-pricing"
                                  onClick={() =>
                                    setFocusedItem((old) => ({ id: fmt(item.id), revision: (old?.revision || 0) + 1 }))
                                  }
                                >
                                  Edit Seller Price
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                      {pending
                        .filter(
                          (p) =>
                            p.kind === "item" &&
                            p.operation !== "update" &&
                            p.operation !== "delete" &&
                            p.category_id === cat.id,
                        )
                        .map((p) => (
                          <tr key={p.id}>
                            <td>
                              <strong>{fmt(p.data.name)}</strong>{" "}
                              <span className="mr-admin-pill warning">Pending new item</span>
                            </td>
                            <td>—</td>
                            <td>{money(p.data.price)}</td>
                            <td>{fmt(p.data.stock_quantity)}</td>
                            <td>Not published</td>
                            <td>
                              <Link className="mr-admin-btn primary sm" to={reviewHref(p)}>
                                Review request
                              </Link>
                            </td>
                            <td>Pending approval</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </article>
            ))}

            {!filtered.length && (
              <div className="mr-admin-empty">
                <p>
                  No approved seller-owned categories or products in{" "}
                  {names.find((n) => n.id === mode)?.name}. Submitted drafts are listed below.
                </p>
              </div>
            )}
          </section>

          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Pending Seller Requests — {names.find((n) => n.id === mode)?.name}</h2>
                <p>Inspect fields, media, and edit draft values before approval.</p>
              </div>
            </div>
            {pending.length ? (
              <div style={{ display: "grid", gap: 10 }}>
                {pending.map((p) => (
                  <article
                    key={p.id}
                    style={{
                      border: "1px solid var(--mr-border)",
                      borderRadius: 10,
                      padding: 14,
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      flexWrap: "wrap",
                    }}
                  >
                    <div>
                      <strong>{fmt(p.data.name || p.current_name)}</strong>
                      <div className="mr-admin-hint">
                        {p.kind === "category" ? "Category" : "Product"} ·{" "}
                        {p.operation || "create"} ·{" "}
                        {p.shared_target ? "Shared listing change" : "Seller-owned listing"}
                      </div>
                      {p.media?.length ? (
                        <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                          {p.media.map((m) => (
                            <a
                              href={proposalMediaLink(p.id, m.url)}
                              target="_blank"
                              rel="noreferrer"
                              key={m.url}
                              className="mr-admin-pill neutral"
                            >
                              {m.name || m.type}
                            </a>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    <Link className="mr-admin-btn primary sm" to={reviewHref(p)}>
                      Review &amp; Edit
                    </Link>
                  </article>
                ))}
              </div>
            ) : (
              <p className="mr-admin-hint">
                No outstanding requests for this seller and section.
              </p>
            )}
          </section>

          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <h2>Review History</h2>
            </div>
            <div style={{ display: "grid", gap: 6, fontSize: 13 }}>
              {data.proposals
                .filter(
                  (p) =>
                    p.status !== "pending" &&
                    channel({
                      catalogue_channel:
                        p.resolved_catalogue_channel || p.data.catalogue_channel,
                      delivery_type: p.resolved_delivery_type || p.data.delivery_type,
                    }) === mode,
                )
                .map((p) => (
                  <div key={p.id}>
                    <strong>{fmt(p.data.name || p.current_name)}</strong> — {p.kind}{" "}
                    {p.operation || "create"} —{" "}
                    <span className="mr-admin-pill neutral">{p.status}</span>
                  </div>
                ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

export default AdminSellerIndividualCataloguePage;
