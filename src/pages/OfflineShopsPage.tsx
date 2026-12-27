import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { PackageSearch, Search } from "lucide-react";
import {
  getNearbyShops, getOfflineProducts, getMyOfflineOrders, cancelMyOfflineOrder,
  type OfflineShop, type OfflineProduct, type OfflineOrder,
} from "../services/offlineShopApi";
import { offlineShopCart, setOfflineShopMode, setOfflineShopQuantity } from "../lib/offlineShopCart";
import { SavedAddressDropdown } from "../components/SavedAddressDropdown";
import { readPreferredAddress, savePreferredAddress } from "../lib/savedAddressChoice";
import type { SavedAddress } from "../types/commerce";
import "../styles/marketplace.css";
import "../styles/saved-address-picker.css";
import "../styles/offline-shops.css";

const money = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;
function productCard({ product, shop, quantity, update }: {product: OfflineProduct; shop: OfflineShop; quantity: number; update: (p: OfflineProduct, q: number) => void}) {
  const stock = Math.max(0, Math.trunc(Number(product.stock) || 0));
  const mrp = Math.max(Number(product.price) || 0, Number(product.compare_price) || 0);
  const discount = mrp > product.price ? Math.round((mrp - product.price) * 100 / mrp) : 0;
  return <article className="market-product market-amazon-card os-market-card" key={product.id} data-product-id={product.id}>
    <div className="market-product-photo os-product-photo">
      {product.image_url ? <img src={product.image_url} alt={product.name} loading="lazy" /> : <span className="market-emoji" aria-hidden="true"><PackageSearch /></span>}
    </div>
    <div className="market-product-content">
      <small className="os-product-category">{product.category_name || "Quick Commerce"}</small>
      <h3 className="market-product-title">{product.name}</h3>
      {discount > 0 && <div className="market-deal-line"><span className="market-deal-badge">{discount}% off</span> <span className="market-deal-caption">Shop price</span></div>}
      <div className="market-price-line"><span className="market-rupee">₹</span><strong>{Math.round(product.price).toLocaleString("en-IN")}</strong></div>
      {mrp > product.price && <p className="market-mrp">M.R.P.: <s>{money(mrp)}</s></p>}
      <p className="market-product-stock">{stock ? `${stock} available at ${shop.name}` : "Out of stock"}</p>
      <p className="market-product-delivery">Seller packing <strong>~{shop.packing_minutes ?? 20} min after acceptance</strong></p>
      {quantity > 0 ? <div className="market-tile-qty">
        <button type="button" aria-label={`Remove one ${product.name}`} onClick={() => update(product, quantity - 1)}>−</button>
        <strong>{quantity}</strong>
        <button type="button" aria-label={`Add one ${product.name}`} disabled={quantity >= stock || quantity >= 50} onClick={() => update(product, quantity + 1)}>+</button>
      </div> : <button type="button" className="market-tile-add" disabled={stock <= 0} onClick={() => update(product, 1)}>{stock ? "Add to Cart" : "Out of Stock"}</button>}
      {quantity > 0 && <Link className="market-card-cart-link" to={`/store/cart?delivery=offline&shop=${encodeURIComponent(shop.id)}`}>View Offline Cart · {quantity} →</Link>}
      <span className="market-card-detail-link os-seller-only">Stock only from this physical seller</span>
    </div>
  </article>;
}

export function OfflineShopsPage({ view = "shops" }: {view?: "shops" | "orders"}) {
  const [params, setParams] = useSearchParams();
  const shopId = params.get("shop") || "";
  const [shops, setShops] = useState<OfflineShop[]>([]);
  const [selected, setSelected] = useState<OfflineShop | null>(null);
  const [products, setProducts] = useState<OfflineProduct[]>([]);
  const [cartItems, setCartItems] = useState<Record<string, number>>({});
  const [radius, setRadius] = useState(15);
  const [preferredAddressId, setPreferredAddressId] = useState(() => readPreferredAddress("offline"));
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [visibleCount, setVisibleCount] = useState(24);
  const [orders, setOrders] = useState<OfflineOrder[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [productsLoading, setProductsLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const requestSeq = useRef(0);
  const loadingShop = useRef(0);

  const loadShops = useCallback(async (point = gps, km = radius) => {
    const serial = ++requestSeq.current;
    setLoading(true); setError("");
    try {
      const response = await getNearbyShops(point?.latitude, point?.longitude, km);
      if (serial === requestSeq.current) setShops(response.shops || []);
    } catch (e) { if (serial === requestSeq.current) setError((e as Error).message); }
    finally { if (serial === requestSeq.current) setLoading(false); }
  }, [gps, radius]);
  const loadOrders = useCallback(async () => {
    setLoading(true); setError("");
    try { setOrders((await getMyOfflineOrders()).orders || []); }
    catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    if (view === "orders") void loadOrders(); else void loadShops();
  }, [view, loadShops, loadOrders]);
  const chooseShop = useCallback((shop: OfflineShop) => {
    setParams({ shop: shop.id });
  }, [setParams]);
  // On first visit show nearby Quick Buy products immediately, not an empty grid.
  // The explicit All shops directory opt-out lets customers compare shops.
  useEffect(() => {
    if (view === "shops" && !shopId && params.get("view") !== "all" && shops.length) {
      setParams({ shop: shops[0].id }, { replace: true });
    }
  }, [view, shopId, shops, params, setParams]);
  useEffect(() => {
    if (view !== "shops" || !shopId) { setSelected(null); setProducts([]); return; }
    const found = shops.find(s => s.id === shopId);
    if (!found) return;
    const serial = ++loadingShop.current;
    setSelected(found); setProducts([]); setProductsLoading(true); setCategoryId(""); setVisibleCount(24); setError("");
    const cart = offlineShopCart(shopId);
    setCartItems(Object.fromEntries(cart.items.map(entry => [entry.itemId, entry.quantity])));
    if (!found.home_delivery && found.takeaway && cart.mode !== "takeaway") setOfflineShopMode(shopId, "takeaway");
    void getOfflineProducts(shopId).then(response => {
      if (serial !== loadingShop.current) return;
      setSelected(response.shop); setProducts(response.products || []);
    }).catch(e => { if (serial === loadingShop.current) setError((e as Error).message); })
      .finally(() => { if (serial === loadingShop.current) setProductsLoading(false); });
  }, [shopId, shops, view]);
  useEffect(() => { const refresh = () => {
    if (shopId) setCartItems(Object.fromEntries(offlineShopCart(shopId).items.map(line => [line.itemId, line.quantity])));
  }; window.addEventListener("offline-shop-cart-updated", refresh);
  return () => window.removeEventListener("offline-shop-cart-updated", refresh); }, [shopId]);
  function chooseAddress(address: SavedAddress) {
    const point = { latitude: Number(address.latitude), longitude: Number(address.longitude) };
    setGps(point); setPreferredAddressId(address.id); savePreferredAddress("offline", address.id);
  }
  function detectLocation() {
    if (!navigator.geolocation) { setError("GPS is not supported by this browser."); return; }
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setGps({ latitude: coords.latitude, longitude: coords.longitude }); setPreferredAddressId("");
      savePreferredAddress("offline", "");
    }, () => setError("Allow location access or choose a saved address to find nearby shops."),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }
  function changeQuantity(product: OfflineProduct, next: number) {
    if (!selected) return;
    try {
      const updated = setOfflineShopQuantity(selected.id, product.id, next, product.stock);
      setCartItems(Object.fromEntries(updated.items.map(item => [item.itemId, item.quantity])));
      setNotice(next > 0 ? "Added to this Store's cart." : "Cart updated."); setError("");
    } catch (e) { setError((e as Error).message); }
  }
  const availableCategories = useMemo(() => {
    const values = new Map<string, { id: string; name: string; count: number; parent: string }>();
    products.forEach(product => {
      const id = product.category_id || product.category_name || "quick";
      const old = values.get(id);
      values.set(id, { id, name: product.category_name || "Quick Commerce", count: (old?.count || 0) + 1, parent: product.category_parent_name || "" });
    });
    return [...values.values()].sort((a, b) => a.parent.localeCompare(b.parent) || a.name.localeCompare(b.name));
  }, [products]);
  const filtered = useMemo(() => products.filter(product =>
    (!categoryId || (product.category_id || product.category_name || "quick") === categoryId) &&
    (!search.trim() || `${product.name} ${product.category_name || ""} ${product.group_name || ""}`.toLowerCase().includes(search.trim().toLowerCase()))
  ), [products, categoryId, search]);
  const cartCount = Object.values(cartItems).reduce((total, qty) => total + qty, 0);
  const browseUrl = selected ? `/store/cart?delivery=offline&shop=${encodeURIComponent(selected.id)}` : "/store/cart?delivery=offline";

  if (view === "orders") return <main className="os-page"><header className="os-heading"><div><p className="os-eyebrow">Offline shop orders</p><h1>My Shop Orders</h1></div>
    <Link className="os-btn os-secondary" to="/offline-shops">Browse shops</Link></header>
    {error && <p role="alert" className="os-alert">{error}</p>}
    <button className="os-btn os-secondary" type="button" disabled={loading} onClick={() => void loadOrders()}>Refresh orders</button>
    <div className="os-grid">{orders.map(order => <article key={order.id} className="os-card">
      <p className="os-eyebrow">{order.mode === "takeaway" ? "Takeaway" : "Quick home delivery"}</p>
      <h3>{order.order_number}</h3><p>Status: <strong>{order.phase}</strong> · {order.status}</p>
      <p>{order.items.map(item => `${item.name} × ${item.quantity}`).join(", ")}</p>
      <strong>{money(Number(order.total || 0))}</strong>
      <p className="os-prep-meta">Shop packing estimate: {order.packing_minutes ?? 20} min after acceptance
        {order.estimated_ready_at && order.phase === "preparing" ? ` · Approx. ready ${new Date(order.estimated_ready_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}` : ""}</p>
      {order.pickup_code && order.mode === "takeaway" && <p className="os-pickup-code">Your pickup verification code: <strong>{order.pickup_code}</strong></p>}
      <small>Payment: {order.payment_status || "pending"} · {order.mode === "takeaway" ? "Pay at shop" : "Cash on delivery"}</small>
      {order.phase === "placed" && <button className="os-btn os-secondary" disabled={busy} onClick={async () => {
        setBusy(true); try { await cancelMyOfflineOrder(order.id); await loadOrders(); }
        catch (e) { setError((e as Error).message); } finally { setBusy(false); }
      }}>Cancel before seller acceptance</button>}
    </article>)}</div>{!orders.length && !loading && <p>No Store orders yet.</p>}
  </main>;

  return <main className="market-store market-store-wide os-market-shell">
    <div className="market-search-row os-market-search"><form role="search" onSubmit={e => e.preventDefault()}>
      <label htmlFor="offline-search" className="market-sr-only">Search this Store's Quick Commerce items</label>
      <input id="offline-search" placeholder={selected ? `Search ${selected.name}'s Quick Commerce products` : "Select a Store to browse Quick Commerce products"}
        value={search} onChange={e => { setSearch(e.target.value); setVisibleCount(24); }} />
      <button type="submit"><Search aria-hidden="true" />Search</button></form>
      <Link className="os-cart-shortcut" to={browseUrl}>🛒 Offline Cart · {cartCount}</Link>
    </div>
    <div className="os-market-top"><div><span className="os-eyebrow">Stores · Quick Commerce catalogue</span>
      <h1>{selected ? selected.name : "Stores"}</h1>
      <p>{selected ? selected.address : "Choose a Store, browse its actual Quick Commerce inventory, and add products to its own cart."}</p></div>
      <Link to="/orders" className="os-btn os-secondary">My Shop Orders</Link></div>
    <div className="os-market-location"><SavedAddressDropdown value={preferredAddressId} onSelect={chooseAddress} label="Find nearby shops using saved address" />
      <button type="button" className="os-btn os-secondary" onClick={detectLocation}>Use GPS</button>
      <label>Radius <select value={radius} onChange={e => setRadius(Number(e.target.value))}>
        {[5, 10, 15, 25, 50].map(km => <option key={km} value={km}>{km} km</option>)}</select></label>
    </div>
    {error && <p role="alert" className="os-alert">{error}</p>}
    {notice && <p role="status" className="os-notice">{notice}</p>}
    <div className="market-layout os-market-layout">
      <aside className="market-sidebar os-market-sidebar" aria-label="Offline shop categories and shops">
        <h2>Stores</h2><button type="button" className={!selected ? "market-side-selected" : ""} onClick={() => setParams({ view: "all" })}>All Stores <span>›</span></button>
        <div className="os-sidebar-shops">{shops.map(shop => <button type="button" key={shop.id} className={selected?.id === shop.id ? "market-side-selected" : ""} onClick={() => chooseShop(shop)}>
          <strong>{shop.name}</strong><small>{shop.distance_km !== null ? `${shop.distance_km} km` : "Local shop"} · {shop.packing_minutes ?? 20} min packing</small>
        </button>)}</div>
        {selected && <><h2 className="os-category-heading">Quick Commerce Categories</h2>
          <button type="button" className={!categoryId ? "market-side-selected" : ""} onClick={() => { setCategoryId(""); setVisibleCount(24); }}>All categories <span>›</span></button>
          {availableCategories.map(category => <button type="button" key={category.id} className={categoryId === category.id ? "market-side-selected" : ""} onClick={() => { setCategoryId(category.id); setVisibleCount(24); }}>
            {category.parent ? <small>{category.parent} / </small> : null}{category.name} <span>{category.count}</span>
          </button>)}
        </>}
        <div className="market-side-help">Only this seller's Quick Commerce stock<br /><small>RoverMart and Farm Direct are excluded.</small></div>
      </aside>
      <section className="market-main" id="offline-products">
        {!selected ? <><div className="market-section-title"><div><span className="market-kicker">LOCAL SHOPS</span><h2>Select a nearby physical shop</h2>
          <p>After choosing a shop, its product categories will appear on the left.</p></div></div>
          <div className="os-shop-tiles">{shops.map(shop => <button type="button" className="os-shop-tile" key={shop.id} onClick={() => chooseShop(shop)}>
            <span className="os-shop-symbol" aria-hidden="true">🏪</span><h3>{shop.name}</h3><p>{shop.address}</p>
            <small>{shop.distance_km !== null ? `${shop.distance_km} km away · ` : ""}Packing ~{shop.packing_minutes ?? 20} min</small>
            <strong>Shop Quick Commerce items →</strong></button>)}</div>
          {!shops.length && !loading && <p className="market-empty">No approved Stores found. Choose another address or increase your search radius.</p>}</>
        : <><div className="os-selected-banner"><div><small>Physical shop · Single seller</small><h2>{selected.name}</h2>
              <p>{selected.description || selected.address}</p>
              <p>🕒 Estimated packing: <strong>{selected.packing_minutes ?? 20} min after acceptance</strong> · {selected.takeaway ? "Takeaway" : ""}{selected.takeaway && selected.home_delivery ? " / " : ""}{selected.home_delivery ? "Quick home delivery" : ""}</p></div>
              <Link className="os-btn os-primary" to={browseUrl}>Open Cart ({cartCount})</Link></div>
          <div className="market-section-title"><div><span className="market-kicker">QUICK BUY · THIS SELLER ONLY</span><h2>{categoryId ? availableCategories.find(category => category.id === categoryId)?.name : "All shop products"}</h2>
            <p>{filtered.length} Quick Commerce product{filtered.length === 1 ? "" : "s"} available from {selected.name}</p></div></div>
          {!productsLoading && !filtered.length ? <div className="market-empty">No Quick Commerce products found in this Store/category. <button type="button" onClick={() => { setCategoryId(""); setSearch(""); }}>Show all</button></div>
          : <><div className="market-grid os-market-grid">{filtered.slice(0, visibleCount).map(product => productCard({ product, shop: selected, quantity: cartItems[product.id] || 0, update: changeQuantity }))}</div>
            {filtered.length > visibleCount && <button type="button" className="market-load-more" onClick={() => setVisibleCount(value => value + 24)}>Show more products</button>}</>}
        </>}
      </section>
    </div>
  </main>;
}
