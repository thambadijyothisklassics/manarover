import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { OfflineCartHubPage } from "./OfflineCartHubPage";
import { currentSession, fetchCatalog, findCatalogProduct, setShopQuantity, syncGuestCartIntoAccount } from "../lib/guestCart";
import { JWT_AUTH_CHANGED_EVENT } from "../lib/jwtAuth";
import { getGeneralSellerStock, generalSellerQuantity, type GeneralSellerStockTotals } from "../lib/generalSellerStock";
import { getQuickAvailability, readQuickLocation, type QuickAvailabilityResult } from "../lib/quickAvailability";
import { modeCartPath, modeCheckoutPath, offlineShopCartCount, readModeCart, setModeCartQuantity } from "../lib/modeCart";
import { effectiveRewardPolicy, estimatedRewards, rupeesText } from "../lib/rewardEstimates";
import { shopLandingHref, shopModeFromSearch, shopModeLabel, categoryShopMode, type ShopMode } from "../lib/shopDelivery";
import { RewardEarnings } from "../components/RewardEarnings";
import type { CatalogCategory, CatalogItem } from "../services/coreCommerceApi";
import "../styles/marketplace.css";
import "../styles/storefront-cart.css";

type CartLine = { itemId: string; quantity: number };
type Session = Awaited<ReturnType<typeof currentSession>>;

/** One cart per delivery method. Offline-shop carts are separate again per seller. */
function StandardModeCartPage() {
  const location = useLocation();
  const mode: ShopMode = shopModeFromSearch(location.search, "general");
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [generalStock, setGeneralStock] = useState<GeneralSellerStockTotals | null>(null);
  const [quickStock, setQuickStock] = useState<QuickAvailabilityResult | null>(null);
  const [stockError, setStockError] = useState("");
  const seq = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++seq.current;
    setLoading(true);
    try {
      const [catalogue, identity] = await Promise.all([fetchCatalog(), currentSession()]);
      if (identity.authenticated && ["user","dealer"].includes(identity.user?.role || "")) await syncGuestCartIntoAccount();
      const cartLines = readModeCart(mode, identity.user?.id);
      const stockPromise = mode === "quick" ?
        (readQuickLocation() ? getQuickAvailability(readQuickLocation()!).then(result => ({quick:result,general:null})) : Promise.resolve({quick:null,general:null})) :
        getGeneralSellerStock().then(result => ({quick:null,general:result}));
      let availability: {quick:QuickAvailabilityResult|null;general:GeneralSellerStockTotals|null} = {quick:null,general:null};
      let availabilityError = "";
      try { availability = await stockPromise; }
      catch (err) { availabilityError = err instanceof Error ? err.message : "Seller inventory unavailable"; }
      if (id !== seq.current) return;
      setSession(identity); setCategories(catalogue); setLines(cartLines);
      setQuickStock(availability.quick); setGeneralStock(availability.general);
      setStockError(availabilityError); setError("");
    } catch (err) {
      if (id !== seq.current) return;
      setError(err instanceof Error ? err.message : "Unable to load cart.");
      setLines(readModeCart(mode, session?.user?.id));
    } finally { if (id === seq.current) setLoading(false); }
  }, [mode]);

  useEffect(() => {
    void refresh();
    const onChange = () => void refresh();
    window.addEventListener("cart-updated", onChange);
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, onChange);
    window.addEventListener("storage", onChange);
    return () => { seq.current++; window.removeEventListener("cart-updated", onChange);
      window.removeEventListener(JWT_AUTH_CHANGED_EVENT, onChange); window.removeEventListener("storage", onChange); };
  }, [refresh]);

  const enriched = useMemo(() => lines.map(line => ({...line, found:findCatalogProduct(categories, line.itemId)})), [lines, categories]);
  const isDealer = session?.user?.role === "dealer";
  const isCustomer = Boolean(session?.authenticated && ["user","dealer"].includes(session.user?.role || ""));
  const isOtherRole = Boolean(session?.authenticated && !isCustomer);
  const unitPrice = (itemId:string, basePrice:unknown) => Number(mode==="quick" ? (quickStock?.items[itemId]?.price ?? basePrice) : (mode==="farmer" ? (generalStock?.[itemId]?.minimum_price ?? basePrice) : basePrice))||0;
  const subtotal = enriched.reduce((n,row) => n + unitPrice(row.itemId,row.found?.item.price)*row.quantity,0);
  const rewards = enriched.reduce((t,row) => {
    const item = row.found?.item;
    if (!item) return t;
    const values = estimatedRewards(effectiveRewardPolicy(row.found?.category,item),unitPrice(row.itemId,item.price),row.quantity);
    return {bonus:t.bonus+values.bonusRupees,cp:t.cp+values.cpPoints};
  },{bonus:0,cp:0});
  const lineStock = (line:(typeof enriched)[number]): number|null => {
    if (!line.found || categoryShopMode(line.found.category,categories)!==mode) return 0;
    if (mode === "quick") return quickStock ? Math.max(0, Math.trunc(quickStock.items[line.itemId]?.available_quantity||0)) : null;
    return generalStock ? generalSellerQuantity(generalStock,line.itemId) : null;
  };
  const invalidStock = enriched.some(row => {const stock=lineStock(row);return stock === null || stock < row.quantity || (isDealer && (!row.found?.item.bulk_order || row.quantity < (row.found.item.bulk_min_quantity||2)));});

  const updateQuantity = async (line:CartLine,item:CatalogItem|undefined,quantity:number) => {
    if (busyId) return;
    setBusyId(line.itemId);setError("");
    try {
      if (!item && quantity > 0) throw new Error("Product unavailable. Remove it from this cart.");
      if (quantity > 0 && item) {
        const stock = lineStock({...line, found:findCatalogProduct(categories,line.itemId)});
        if (stock === null) throw new Error("Live seller stock is unavailable. Try again.");
        await setShopQuantity({...item,stock_quantity:stock},quantity,mode);
      } else {
        setModeCartQuantity(mode,line.itemId,0,session?.user?.id);
      }
      setLines(readModeCart(mode,session?.user?.id));
    } catch(err) { setError(err instanceof Error ? err.message : "Unable to update cart."); }
    finally { setBusyId(""); }
  };
  const checkoutPath = modeCheckoutPath(mode);
  const signedInPath = `/react/login?next=${encodeURIComponent(checkoutPath)}`;
  const offlineCount = offlineShopCartCount();
  return <main className="market-cart shop-cart-unified">
    <header className="market-cart-header shop-cart-header">
      <div><span className="shop-cart-eyebrow">Independent delivery carts</span><h1>{isDealer?"Dealer bulk":shopModeLabel(mode)} cart</h1></div>
      {!isDealer && <nav aria-label="Choose a separate shopping cart" className="shop-cart-delivery-links">
        <Link to={modeCartPath("quick")} aria-current={mode==="quick"?"page":undefined}>⚡ Quick Commerce</Link>
        <Link to={modeCartPath("general")} aria-current={mode==="general"?"page":undefined}>📅 RoverMart</Link>
        <Link to={modeCartPath("farmer")} aria-current={mode==="farmer"?"page":undefined}>🌾 Farm Direct</Link>
        <Link to="/store/cart?delivery=offline">🏪 Stores{offlineCount?` · ${offlineCount}`:""}</Link>
      </nav>}
    </header>
    <p className="market-note">Each delivery method retains its own products and quantities. Offline-shop baskets stay separately attached to each seller. Changing carts will not remove items from the others.</p>
    {error && <div role="alert" className="shop-cart-alert">{error} <button type="button" onClick={()=>void refresh()}>Retry</button></div>}
    {loading ? <p role="status" className="market-loading">Checking this cart and live stock…</p> : isOtherRole ?
      <div className="shop-cart-alert" role="alert">Use a customer account to place orders. <Link to="/react/login">Sign in as customer</Link></div> :
      !lines.length ? <div className="market-empty">Your {isDealer?"Bulk Buy":shopModeLabel(mode)} cart is empty. <Link to={isDealer?"/dealer/bulk-buy":shopLandingHref(mode)}>Browse {isDealer?"bulk":shopModeLabel(mode)} products</Link>.</div> :
      <div className="market-cart-layout">
        <section className="market-cart-list" aria-label="Items in this delivery cart">
          {enriched.map(row => {
            const product=row.found?.item,category=row.found?.category,price=unitPrice(row.itemId,product?.price),stock=lineStock(row);
            const isBusy=busyId===row.itemId;
            return <article key={row.itemId} className="market-cart-row shop-cart-row">
              <div className="market-cart-thumb">{product?.image_url?<img src={product.image_url} alt={product.name} loading="lazy"/>:<span>📦</span>}</div>
              <div className="market-cart-info">
                <h2>{product?.name||"Product unavailable"}</h2>
                <p>{category?.name||"Product"} · {isDealer?"Bulk Buy":shopModeLabel(mode)}</p>
                <strong className="shop-cart-unit-price">{rupeesText(price)} <small>each</small></strong>
                {product && <RewardEarnings policy={effectiveRewardPolicy(category,product)} unitPrice={price} quantity={row.quantity} showZeroCp />}
                <p className={stock===null || row.quantity>stock?"market-error":"market-stock"}>
                  {!product?"This product is unavailable.":stock===null?stockError||"Select a Quick Commerce location or retry seller stock.":row.quantity>stock?`Only ${stock} available; reduce quantity.`:`${stock} available ${mode==="quick"?"near you":"across sellers"}`}
                </p>
                <div className="market-qty" aria-label={`Quantity for ${product?.name||"item"}`}>
                  <button type="button" disabled={isBusy||(isDealer&&row.quantity<=(product?.bulk_min_quantity||2))} onClick={()=>void updateQuantity(row,product,row.quantity-1)}>−</button>
                  <span>{row.quantity}</span>
                  <button type="button" disabled={isBusy||!product||stock===null||row.quantity>=stock||(isDealer&&row.quantity>=10000)} onClick={()=>void updateQuantity(row,product,row.quantity+1)}>+</button>
                  <button type="button" disabled={isBusy} className="market-remove" onClick={()=>void updateQuantity(row,product,0)}>{isBusy?"Updating…":"Remove"}</button>
                </div>
              </div>
              <strong className="shop-cart-line-total">{rupeesText(price*row.quantity)}</strong>
            </article>;
          })}
        </section>
        <aside className="market-cart-total shop-cart-summary">
          <h2>{isDealer?"Bulk Buy":shopModeLabel(mode)} order summary</h2>
          <p>Subtotal ({lines.reduce((n,x)=>n+x.quantity,0)} items)</p>
          <strong className="shop-cart-subtotal">{rupeesText(subtotal)}</strong>
          <div className="shop-cart-earned"><h3>Rewards you may earn</h3><p>🎁 Bonus: <strong>{rupeesText(rewards.bonus)}</strong></p><p>✦ CP Points: <strong>{rewards.cp.toLocaleString("en-IN")} CP</strong></p><small>Final eligibility is verified by checkout.</small></div>
          <p>{isDealer?"Bulk prices and seller allocation are confirmed at checkout. ":mode!=="quick"?"Prices shown are the lowest available seller prices. Final seller allocation and prices are confirmed at checkout. ":""}Delivery charges and wallet redemption are calculated at checkout.</p>
          {invalidStock && <p role="alert" className="market-error">Live seller stock or quantity needs checking. Update this cart before checkout.</p>}
          {isCustomer ? <Link className="market-main-btn" aria-disabled={invalidStock} onClick={e=>{if(invalidStock)e.preventDefault();}} to={checkoutPath}>Proceed to {isDealer?"Bulk Buy":shopModeLabel(mode)} Checkout</Link>:
            <Link className="market-main-btn" aria-disabled={invalidStock} onClick={e=>{if(invalidStock)e.preventDefault();}} to={signedInPath}>Sign in & Checkout</Link>}
          <p className="market-muted">{isDealer?"Your bulk cart remains saved until checkout.":"Items in your other delivery carts remain saved."}</p>
        </aside>
      </div>}
  </main>;
}

/** The Offline tab stays on the cart route instead of opening the shop directory. */
export function GuestCartPage() {
  const location = useLocation();
  return new URLSearchParams(location.search).get("delivery") === "offline"
    ? <OfflineCartHubPage />
    : <StandardModeCartPage />;
}
