import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { serviceRequest, type ServiceCategory, type ServiceItem } from "../services/serviceMarketplaceApi";
import {
  adminServiceApi, loadAdminServiceCatalog, pricingType, serviceMoney,
} from "../services/adminServiceCatalogApi";
import "../styles/core-admin.css";
import "../styles/service-admin-theme.css";

export function AdminServiceCatalogPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [csrf, setCsrf] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState<{ type: "success" | "danger"; text: string } | null>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const response = await loadAdminServiceCatalog();
      setCategories(response.categories);
      setCsrf(response.csrf_token);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to load service catalogue.";
      if (/sign in|access denied/i.test(message)) {
        navigate(`/react/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
      } else {
        setNotice({ type: "danger", text: message });
      }
    } finally {
      setLoading(false);
    }
  }, [location.pathname, navigate]);

  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    const state = location.state as { message?: string } | null;
    if (state?.message) setNotice({ type: "success", text: state.message });
  }, [location.state]);

  async function deleteCategory(category: ServiceCategory) {
    if (!csrf || working) return;
    if (!window.confirm(`Delete category "${category.name}" and its ${category.items.length} services? They will disappear from public pages, while past bookings stay intact.`)) return;
    setWorking(`category-${category.id}`);
    setNotice(null);
    try {
      const result = await serviceRequest<{ success: boolean; message: string }>(
        `${adminServiceApi}/categories/delete`, csrf,
        { id: category.id, confirmation: "DELETE CATEGORY" }
      );
      setNotice({ type: "success", text: result.message });
      await reload();
    } catch (error) {
      setNotice({ type: "danger", text: error instanceof Error ? error.message : "Delete failed." });
    } finally { setWorking(""); }
  }

  async function deleteItem(category: ServiceCategory, item: ServiceItem) {
    if (!csrf || working) return;
    if (!window.confirm(`Delete service "${item.name}" from "${category.name}"? Old bookings will be retained.`)) return;
    setWorking(`item-${item.id}`);
    setNotice(null);
    try {
      const result = await serviceRequest<{ success: boolean; message: string }>(
        `${adminServiceApi}/items/delete`, csrf,
        { id: item.id, category_id: category.id, confirmation: "DELETE SERVICE" }
      );
      setNotice({ type: "success", text: result.message });
      await reload();
    } catch (error) {
      setNotice({ type: "danger", text: error instanceof Error ? error.message : "Delete failed." });
    } finally { setWorking(""); }
  }

  const services = categories.flatMap(category => category.items);
  const activeServices = categories.filter(category => category.is_active).flatMap(category => category.items.filter(item => item.is_active));
  if (loading && !csrf) return <main className="ca-page ca-page-container"><div className="ca-loading">Loading service catalogue…</div></main>;

  return <main className="ca-page ca-page-container sa-admin-page">
    <section className="ca-heading">
      <div>
        <span className="ca-eyebrow">Dynamic home-services catalogue</span>
        <h1>Service Categories &amp; Items</h1>
        <p>Create, edit, publish and delete service categories and sub-services. Charges are set per service, with optional category-level consultation fees for civil works.</p>
      </div>
      <div className="ca-actions">
        <Link className="ca-button secondary" to="/admin">Back to Admin</Link>
        <Link className="ca-button secondary" to="/admin/services/providers">Manage Providers</Link><Link className="ca-button secondary" to="/admin/services/jobs">Service Bookings</Link>
        <Link className="ca-button primary" to="/admin/services/categories/new">Create Category</Link>
      </div>
    </section>
    {notice && <div className={`ca-alert ${notice.type}`} role="status">{notice.text}</div>}
    <section className="ca-stat-grid five">
      <article><strong>{categories.length}</strong><span>Categories</span></article>
      <article><strong>{categories.filter(c => c.is_active).length}</strong><span>Active categories</span></article>
      <article><strong>{services.length}</strong><span>Sub-services</span></article>
      <article><strong>{activeServices.length}</strong><span>Published services</span></article>
      <article><strong>{services.filter(i => i.price_paise == null).length}</strong><span>Without price</span></article>
    </section>
    {categories.length ? <section className="ca-catalog-list">
      {categories.map(category => <article className="ca-catalog-card" key={category.id}>
        <div className="ca-catalog-header">
          <div className="ca-catalog-title">
            {category.image_url ? <img className="ca-category-thumb" src={category.image_url} alt={category.name} /> :
              <div className="ca-category-thumb placeholder">{category.name.charAt(0).toUpperCase()}</div>}
            <div>
              <div className="ca-title-line"><h2>{category.name}</h2><span className={`ca-status ${category.is_active ? "success" : "danger"}`}>{category.is_active ? "Active" : "Inactive"}</span></div>
              <p>{category.description || "No category description added."}</p>
              <div className="ca-meta-row"><span>Sort: {category.sort_order}</span><span>{category.items.length} service(s)</span>
                {category.consultation_fee_paise != null && <span>Default civil consultation: {serviceMoney(category.consultation_fee_paise)}</span>}
              </div>
            </div>
          </div>
          <div className="ca-actions">
            <Link className="ca-button success small" to={`/admin/services/categories/${category.id}/items/new`}>Add Item</Link>
            <Link className="ca-button secondary small" to={`/admin/services/categories/${category.id}/edit`}>Edit Category</Link>
            <button className="ca-button danger small" type="button" disabled={Boolean(working)} onClick={() => void deleteCategory(category)}>{working === `category-${category.id}` ? "Deleting…" : "Delete Category"}</button>
          </div>
        </div>
        {category.items.length ? <div className="ca-table-wrap"><table className="ca-table"><thead><tr><th>Service / item</th><th>Pricing type</th><th>Amount paid now</th><th>Duration</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {category.items.map(item => <tr key={item.id}>
            <td><div className="ca-item-cell">{item.image_url ? <img className="ca-item-thumb" src={item.image_url} alt={item.name}/> : <div className="ca-item-thumb placeholder">{item.name.charAt(0)}</div>}
              <div><strong>{item.name}</strong><small>{item.description || "No description"}</small>
                {!!item.media?.length && <small>{item.media.filter(entry => entry.kind === "image").length} images · {item.media.filter(entry => entry.kind === "video").length} videos</small>}</div></div></td>
            <td><span className="ca-mini-tag">{pricingType(item.pricing_mode)}</span>{item.pricing_mode === "consultation" && item.override_price_paise == null && <small>Category fee</small>}</td>
            <td><strong>{serviceMoney(item.price_paise)}</strong></td><td>{item.duration_minutes} mins</td>
            <td><span className={`ca-status ${item.is_active ? "success" : "danger"}`}>{item.is_active ? "Active" : "Inactive"}</span></td>
            <td><div className="ca-actions">
              <Link className="ca-button secondary small" to={`/admin/services/categories/${category.id}/items/${item.id}/edit`}>Edit</Link>
              <button className="ca-button danger small" type="button" disabled={Boolean(working)} onClick={() => void deleteItem(category, item)}>{working === `item-${item.id}` ? "Deleting…" : "Delete"}</button>
            </div></td>
          </tr>)}
        </tbody></table></div> : <div className="ca-empty compact"><p>No services in this category.</p><Link className="ca-button primary small" to={`/admin/services/categories/${category.id}/items/new`}>Add First Service</Link></div>}
      </article>)}
    </section> : <section className="ca-empty"><h2>No service categories yet</h2><p>Create a category and add its services to start publishing your catalogue.</p><Link className="ca-button primary" to="/admin/services/categories/new">Create First Category</Link></section>}
  </main>;
}
