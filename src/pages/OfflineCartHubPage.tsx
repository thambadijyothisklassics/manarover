import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { getOfflineProducts, type OfflineShop, type OfflineProduct } from "../services/offlineShopApi";
import {
  listOfflineShopCarts, offlineShopCheckoutUrl,
  setOfflineShopMode, setOfflineShopQuantity, type OfflineCartEntry, type OfflineCartMode,
} from "../lib/offlineShopCart";
import { offlineShopCartCount, modeCartPath } from "../lib/modeCart";
import "../styles/marketplace.css";
import "../styles/storefront-cart.css";
import "../styles/offline-shops.css";

const money = (value: number) => `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
type LoadedShop = { shop: OfflineShop; products: OfflineProduct[] };

/** Seller-isolated offline carts on the SAME /store/cart page; never redirects to shops. */
export function OfflineCartHubPage() {
  const [params, setParams] = useSearchParams();
  const [carts, setCarts] = useState(() => listOfflineShopCarts());
  const [shopData, setShopData] = useState<Record<string, LoadedShop>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(false);
  const selectedId = params.get("shop") || carts[0]?.sellerId || "";
  const cart = carts.find(row => row.sellerId === selectedId) || carts[0];
  const shopId = cart?.sellerId || "";
  const selected = shopData[shopId];

  const refreshCarts = useCallback(() => setCarts(listOfflineShopCarts()), []);
  useEffect(() => {
    refreshCarts();
    window.addEventListener("offline-shop-cart-updated", refreshCarts);
    window.addEventListener("storage", refreshCarts);
    return () => {
      window.removeEventListener("offline-shop-cart-updated", refreshCarts);
      window.removeEventListener("storage", refreshCarts);
    };
  }, [refreshCarts]);
  useEffect(() => {
    const ids = carts.map(row => row.sellerId).filter(id => !shopData[id] && !errors[id]);
    if (!ids.length) return;
    let live = true;
    setPending(true);
    void Promise.allSettled(ids.map(id => getOfflineProducts(id))).then(results => {
      if (!live) return;
      const loaded: Record<string, LoadedShop> = {};
      const failed: Record<string, string> = {};
      results.forEach((result, i) => {
        if (result.status === "fulfilled") loaded[ids[i]] = { shop: result.value.shop, products: result.value.products || [] };
        else failed[ids[i]] = result.reason instanceof Error ? result.reason.message : "Shop cannot be loaded.";
      });
      setShopData(old => ({ ...old, ...loaded }));
      setErrors(old => ({ ...old, ...failed }));
    }).finally(() => { if (live) setPending(false); });
    return () => { live = false; };
  }, [carts, shopData, errors]);

  const lines = useMemo(() => (cart?.items || []).map(row => ({
    ...row, product: selected?.products.find(product => product.id === row.itemId),
  })), [cart?.items, selected]);
  const subtotal = lines.reduce((sum, row) => sum + row.quantity * Number(row.product?.price || 0), 0);
  const invalidStock = !selected || lines.some(row => !row.product || row.quantity > Number(row.product.stock));
  const count = cart?.items.reduce((sum, row) => sum + row.quantity, 0) || 0;
  const mode: OfflineCartMode = cart?.mode || "home_delivery";

  function choose(id: string) {
    setParams({ delivery: "offline", shop: id });
  }
  function chooseMode(value: OfflineCartMode) {
    if (!shopId) return;
    setOfflineShopMode(shopId, value);
    refreshCarts();
  }
  function changeQuantity(row: OfflineCartEntry, next: number) {
    if (!shopId || busy) return;
    setBusy(true);
    try {
      const stock = selected?.products.find(x => x.id === row.itemId)?.stock || 0;
      setOfflineShopQuantity(shopId, row.itemId, next, stock);
      refreshCarts();
    } catch (e) {
      setErrors(old => ({ ...old, [shopId]: e instanceof Error ? e.message : "Quantity update failed" }));
    } finally { setBusy(false); }
  }
  function retryShop(id: string) {
    setErrors(old => { const next = { ...old }; delete next[id]; return next; });
  }

  return <main className="market-cart shop-cart-unified os-unified-cart">
    <header className="market-cart-header shop-cart-header">
      <div><span className="shop-cart-eyebrow">Separate delivery carts</span><h1>Store Cart</h1></div>
      <nav className="shop-cart-delivery-links" aria-label="Choose cart type">
        <Link to={modeCartPath("quick")}>⚡ Quick Commerce</Link>
        <Link to={modeCartPath("general")}>📅 RoverMart</Link>
        <Link to={modeCartPath("farmer")}>🌾 Farmer Products</Link>
        <Link to="/store/cart?delivery=offline" aria-current="page">🏪 Stores · {offlineShopCartCount()}</Link>
      </nav>
    </header>
    <p className="market-note">Switch delivery carts without losing any items. Each Store keeps its own independent seller-specific cart.</p>
    {!carts.length ? <section className="market-empty"><h2>Your Store cart is empty</h2>
      <p>Browse nearby Stores, select one and add Quick Commerce products to its cart.</p>
      <Link className="market-main-btn" to="/offline-shops">Browse Stores</Link></section> : <>
      <div className="os-cart-switcher" role="group" aria-label="Choose offline seller cart">
        {carts.map(entry => <button key={entry.sellerId} type="button" aria-pressed={shopId === entry.sellerId}
          onClick={() => choose(entry.sellerId)} className={shopId === entry.sellerId ? "is-active" : ""}>
          <span>🏪 {shopData[entry.sellerId]?.shop.name || `Shop ${entry.sellerId.slice(0, 8)}`}</span>
          <small>{entry.items.reduce((sum, x) => sum + x.quantity, 0)} items</small>
        </button>)}
        <Link to="/offline-shops">+ Browse shops</Link>
      </div>
      {errors[shopId] && <div role="alert" className="shop-cart-alert">{errors[shopId]} <button type="button" onClick={() => retryShop(shopId)}>Retry</button></div>}
      {pending && !selected ? <div role="status" className="market-loading">Checking this shop's live stock…</div> : selected ? <div className="market-cart-layout">
        <section className="market-cart-list" aria-label={`Items from ${selected.shop.name}`}>
          <div className="os-cart-shop-intro"><h2>{selected.shop.name}</h2><p>{selected.shop.address}</p>
            <Link to={`/offline-shops?shop=${encodeURIComponent(shopId)}`}>Continue shopping at this shop</Link></div>
          {lines.map(row => <article key={row.itemId} className="market-cart-row shop-cart-row">
            <div className="market-cart-thumb">{row.product?.image_url ? <img src={row.product.image_url} alt={row.product.name} loading="lazy" /> : <span>🛍️</span>}</div>
            <div className="market-cart-info"><h2>{row.product?.name || "Product no longer available here"}</h2>
              <p>{row.product ? `${row.product.stock} available at this seller` : "Remove the unavailable item"}</p>
              <div className="market-qty"><button disabled={busy} onClick={() => changeQuantity(row, row.quantity - 1)}>−</button>
                <strong>{row.quantity}</strong><button disabled={busy || !row.product || row.quantity >= row.product.stock} onClick={() => changeQuantity(row, row.quantity + 1)}>+</button>
                <button className="market-remove" disabled={busy} onClick={() => changeQuantity(row, 0)}>Remove</button></div>
              {row.product && row.quantity > row.product.stock && <p className="market-error">Stock changed. Reduce the quantity.</p>}
            </div><strong className="shop-cart-line-total">{money(row.quantity * Number(row.product?.price || 0))}</strong>
          </article>)}
        </section>
        <aside className="market-cart-total shop-cart-summary"><h2>Order summary</h2>
          <p>{count} items from <strong>{selected.shop.name}</strong></p><strong className="shop-cart-subtotal">{money(subtotal)}</strong>
          <div className="os-choice-box"><h3>How would you like your order?</h3>
            {selected.shop.home_delivery && <label><input type="radio" name="offline-cart-method" checked={mode === "home_delivery"} onChange={() => chooseMode("home_delivery")} /> Home delivery (Quick rider)</label>}
            {selected.shop.takeaway && <label><input type="radio" name="offline-cart-method" checked={mode === "takeaway"} onChange={() => chooseMode("takeaway")} /> Takeaway / collect at shop</label>}
            <p>Shop preparation estimate: <strong>about {selected.shop.packing_minutes ?? 20} minutes</strong> after acceptance.</p>
          </div>
          <p className="market-muted">{mode === "takeaway" ? "Pickup is free. The seller will confirm when your order is ready." : "Quick rider offers begin after the seller marks your order prepared."}</p>
          <Link className="market-main-btn" aria-disabled={invalidStock} onClick={event => { if (invalidStock) event.preventDefault(); }}
            to={offlineShopCheckoutUrl(shopId)}>Proceed to {mode === "takeaway" ? "Takeaway" : "Home Delivery"} Checkout</Link>
          {invalidStock && <p role="alert" className="market-error">Update unavailable items or stock quantities before checkout.</p>}
        </aside>
      </div> : null}
    </>}
  </main>;
}
