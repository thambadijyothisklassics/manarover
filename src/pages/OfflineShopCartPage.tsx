import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getAddresses } from "../lib/api";
import type { SavedAddress } from "../types/commerce";
import { hasValidAddressGps, preferredOwnedAddress, savePreferredAddress, savedAddressLabel } from "../lib/savedAddressChoice";
import { getOfflineProducts, getOfflineCheckoutQuote, placeOfflineOrder,
  verifyOfflineRazorpayPayment, type OfflinePlaceOrderResult,
  type OfflineProduct, type OfflineShop, type OfflineQuote, type OfflineOrder } from "../services/offlineShopApi";
import { clearOfflineShopCart, offlineShopCart, offlineShopCartUrl, offlineShopCheckoutUrl,
  setOfflineShopMode, setOfflineShopQuantity, type OfflineCartEntry, type OfflineCartMode } from "../lib/offlineShopCart";
import "../styles/marketplace.css";
import "../styles/storefront-cart.css";
import "../styles/perf-checkout.css";
import "../styles/offline-shops.css";

const money = (value: number) => `₹${Number(value || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const checkoutRefKey = (shopId: string) => `mana-rover:offline-shop:checkout-ref:${shopId}`;
function checkoutReference(shopId: string): string {
  const key = checkoutRefKey(shopId);
  let ref = window.sessionStorage.getItem(key) || "";
  if (!/^[a-zA-Z0-9_-]{10,80}$/.test(ref)) {
    ref = window.crypto?.randomUUID?.() || `offline_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    window.sessionStorage.setItem(key, ref);
  }
  return ref;
}
const hasGps = hasValidAddressGps;
const RAZORPAY_URL = "https://checkout.razorpay.com/v1/checkout.js";
let razorpayPromise: Promise<void> | null = null;
function readyRazorpay(): Promise<void> {
  if ((window as any).Razorpay) return Promise.resolve();
  if (razorpayPromise) return razorpayPromise;
  razorpayPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = RAZORPAY_URL; script.async = true;
    script.onload = () => resolve();
    script.onerror = () => { razorpayPromise = null; reject(new Error("Unable to load Razorpay. Check your connection and retry.")); };
    document.head.appendChild(script);
  });
  return razorpayPromise;
}
async function openOfflineRazorpay(configuration: NonNullable<OfflinePlaceOrderResult["razorpay"]>): Promise<{
  razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string;
}> {
  await readyRazorpay();
  return new Promise((resolve, reject) => {
    const client = new (window as any).Razorpay({
      key: configuration.key_id, order_id: configuration.order_id,
      amount: configuration.amount, currency: configuration.currency,
      name: configuration.name, description: configuration.description,
      handler: (value: any) => resolve(value),
      modal: { ondismiss: () => reject(new Error("Payment window closed. Your cart is saved; use Retry online payment.")) },
    });
    client.on("payment.failed", (failure: any) =>
      reject(new Error(String(failure?.error?.description || "Payment failed. You can retry."))));
    client.open();
  });
}

/** Cart and checkout use the Quick Buy visual system but are scoped to one seller.
 * Items never enter the multi-seller global cart; backend orders are allocated
 * exclusively to the selected seller and then follow existing Quick rider offers.
 */
export function OfflineShopCartPage({ view = "cart" }: { view?: "cart" | "checkout" }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const shopId = params.get("shop") || "";
  const [shop, setShop] = useState<OfflineShop | null>(null);
  const [products, setProducts] = useState<OfflineProduct[]>([]);
  const [lines, setLines] = useState<OfflineCartEntry[]>([]);
  const [mode, setMode] = useState<OfflineCartMode>("home_delivery");
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState("");
  const [addressError, setAddressError] = useState("");
  const [quote, setQuote] = useState<OfflineQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<OfflineOrder | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"offline" | "razorpay">("offline");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCouponCode, setAppliedCouponCode] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState("");
  const [pendingPayment, setPendingPayment] = useState<OfflinePlaceOrderResult | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{
    razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
  } | null>(null);
  const quoteRequest = useRef(0);

  const readCart = useCallback(() => {
    const cart = offlineShopCart(shopId);
    setLines(cart.items);
    setMode(cart.mode);
  }, [shopId]);

  useEffect(() => {
    if (!shopId) { setError("Choose a Store first."); setLoading(false); return; }
    let active = true;
    setLoading(true); setError(""); setShop(null); setProducts([]); setPlaced(null); setPendingPayment(null); setPendingVerification(null);
    readCart();
    void getOfflineProducts(shopId).then(data => {
      if (!active) return;
      setShop(data.shop); setProducts(data.products || []);
      const cart = offlineShopCart(shopId);
      const method = cart.mode === "home_delivery" && data.shop.home_delivery ? "home_delivery" : data.shop.takeaway ? "takeaway" : "home_delivery";
      if (method !== cart.mode) setOfflineShopMode(shopId, method);
      readCart();
    }).catch(e => { if (active) setError((e as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    const onCartChanged = () => { if (active) readCart(); };
    window.addEventListener("offline-shop-cart-updated", onCartChanged);
    return () => { active = false; window.removeEventListener("offline-shop-cart-updated", onCartChanged); };
  }, [shopId, readCart]);

  useEffect(() => {
    if (view !== "checkout" || !shopId) return;
    let active = true;
    setAddressError("");
    void getAddresses().then(result => {
      if (!active) return;
      const rows = result.addresses || [];
      setAddresses(rows);
      setSelectedAddress(prev => rows.some(row => row.id === prev && hasGps(row)) ? prev : preferredOwnedAddress(rows, "offline")?.id || "");
    }).catch(e => { if (active) setAddressError((e as Error).message); });
    return () => { active = false; };
  }, [view, shopId]);

  const linesWithProducts = useMemo(() => lines.map(line => ({
    ...line, product: products.find(p => p.id === line.itemId),
  })), [lines, products]);
  const invalidCart = Boolean(linesWithProducts.some(row => !row.product || row.quantity > Math.max(0, Number(row.product.stock))));
  const subtotal = linesWithProducts.reduce((sum, row) => sum + Number(row.product?.price || 0) * row.quantity, 0);
  const itemCount = lines.reduce((sum, row) => sum + row.quantity, 0);

  const payload = useMemo(() => ({
    mode, items: lines.map(x => ({ item_id: x.itemId, quantity: x.quantity })),
    ...(mode === "home_delivery" ? { address_id: selectedAddress } : {}),
    coupon_code: appliedCouponCode,
  }), [lines, mode, selectedAddress, appliedCouponCode]);

  useEffect(() => {
    const serial = ++quoteRequest.current;
    setQuote(null);
    if (view !== "checkout" || !shop || !lines.length || invalidCart || (mode === "home_delivery" && !selectedAddress)) return;
    setQuoteLoading(true);
    const timer = window.setTimeout(() => {
      void getOfflineCheckoutQuote(shopId, payload).then(value => {
        if (serial === quoteRequest.current) { setQuote(value); setError(""); }
      }).catch(e => { if (serial === quoteRequest.current) setError((e as Error).message); })
        .finally(() => { if (serial === quoteRequest.current) setQuoteLoading(false); });
    }, 120);
    return () => { quoteRequest.current++; clearTimeout(timer); setQuoteLoading(false); };
  }, [view, shopId, shop, payload, lines.length, invalidCart, selectedAddress, mode]);

  function changeQuantity(product: OfflineProduct, number: number) {
    try { setOfflineShopQuantity(shopId, product.id, number, product.stock); setError(""); }
    catch (e) { setError((e as Error).message); }
  }
  function changeMode(next: OfflineCartMode) {
    setOfflineShopMode(shopId, next); setError(""); setQuote(null);
  }
  async function applyCoupon(clear = false) {
    if (busy || couponBusy || !shop || !lines.length || invalidCart) return;
    const code = clear ? "" : couponInput.trim().toUpperCase();
    if (!code && !clear) { setCouponFeedback("Enter a coupon code."); return; }
    setCouponBusy(true); setCouponFeedback("");
    try {
      const nextQuote = await getOfflineCheckoutQuote(shopId, { ...payload, coupon_code: code });
      setAppliedCouponCode(code); setQuote(nextQuote); setCouponInput(code);
      setCouponFeedback(code ? `Coupon ${code} applied.` : "Coupon removed.");
    } catch (e) { setCouponFeedback((e as Error).message); }
    finally { setCouponBusy(false); }
  }

  function completeOrder(order: OfflineOrder) {
    setPendingPayment(null); setPendingVerification(null); setPlaced(order); clearOfflineShopCart(shopId);
    window.sessionStorage.removeItem(checkoutRefKey(shopId)); setQuote(null);
    navigate(`/orders/${encodeURIComponent(order.id)}`, { replace: true });
  }

  async function finishOnlinePayment(result: OfflinePlaceOrderResult) {
    if (result.order.payment_status === "paid") { completeOrder(result.order); return; }
    if (!result.razorpay?.order_id || !result.razorpay?.key_id) {
      throw new Error("Payment configuration missing. Your shop cart is still saved.");
    }
    // The server rechecks stock/coupons and creates the precise gateway amount.
    // Browser cannot change the signed order amount or verify its own payment.
    const payment = pendingVerification || await openOfflineRazorpay(result.razorpay);
    setPendingVerification(payment);
    const verified = await verifyOfflineRazorpayPayment(result.order.id, payment);
    completeOrder(verified.order);
  }

  async function submit() {
    if (!shop || !quote || !lines.length || invalidCart || busy || quoteLoading || (mode === "home_delivery" && !selectedAddress)) return;
    setBusy(true); setError("");
    try {
      const result = pendingPayment || await placeOfflineOrder(shopId, {
        ...payload, payment_method: paymentMethod === "razorpay" ? "razorpay" : mode === "takeaway" ? "pay_at_shop" : "cash_on_delivery",
        client_order_ref: checkoutReference(shopId),
      });
      if (result.payment_required) {
        setPendingPayment(result);
        await finishOnlinePayment(result);
      } else {
        completeOrder(result.order);
      }
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }

  const browse = `/offline-shops?shop=${encodeURIComponent(shopId)}`;
  const cartUrl = offlineShopCartUrl(shopId);
  const checkoutUrl = offlineShopCheckoutUrl(shopId);
  if (!shopId) return <main className="market-cart"><h1>Choose a Store</h1><Link to="/offline-shops">Browse Stores</Link></main>;

  return view === "cart" ? <main className="market-cart shop-cart-unified os-shop-cart">
    <header className="market-cart-header shop-cart-header"><div><span className="shop-cart-eyebrow">Quick Commerce cart · One selected seller</span><h1>{shop?.name || "Store"} — Shopping Cart</h1></div>
      <nav className="shop-cart-delivery-links"><Link to="/store/cart?delivery=offline">All Offline Carts</Link><Link to={browse}>Continue shopping</Link><Link to="/orders">My shop orders</Link></nav></header>
    {error && <div className="shop-cart-alert" role="alert">{error}</div>}
    {loading ? <p className="market-loading">Checking this seller's available stock…</p> : !lines.length ? <div className="market-empty">Your cart at this shop is empty. <Link to={browse}>View products</Link></div> : <div className="market-cart-layout">
      <section className="market-cart-list">{linesWithProducts.map(row => <article key={row.itemId} className="market-cart-row shop-cart-row">
        <div className="market-cart-thumb">{row.product?.image_url ? <img src={row.product.image_url} alt={row.product.name} loading="lazy" /> : <span>🛍️</span>}</div>
        <div className="market-cart-info"><h2>{row.product?.name || "Product unavailable from this shop"}</h2><p>{shop?.name || "Selected seller"} · {row.product?.stock || 0} in stock</p>
          {row.product && <div className="os-qty"><button onClick={() => changeQuantity(row.product!, row.quantity - 1)}>−</button><strong>{row.quantity}</strong><button disabled={row.quantity >= row.product.stock || row.quantity >= 50} onClick={() => changeQuantity(row.product!, row.quantity + 1)}>+</button><button onClick={() => changeQuantity(row.product!, 0)}>Remove</button></div>}
          {!row.product && <p className="market-error">This product is no longer available at this shop. <button type="button" onClick={() => { const cart = offlineShopCart(shopId); setOfflineShopQuantity(shopId, row.itemId, 0, 0); setLines(cart.items.filter(l => l.itemId !== row.itemId)); }}>Remove</button></p>}
          {row.product && row.quantity > row.product.stock && <p className="market-error">Only {row.product.stock} remaining at this seller.</p>}
        </div><strong>{money(Number(row.product?.price || 0) * row.quantity)}</strong>
      </article>)}</section>
      <aside className="os-cart-summary os-card"><h2>Order summary</h2><p>{itemCount} item{itemCount === 1 ? "" : "s"} · <strong>{money(subtotal)}</strong></p>
        <p className="os-prep-meta">Shop preparation / packing: <strong>about {shop?.packing_minutes ?? 20} min</strong> after acceptance.</p>
        <div className="os-radio">{shop?.home_delivery && <label><input type="radio" checked={mode === "home_delivery"} onChange={() => changeMode("home_delivery")}/> Quick home delivery</label>}
          {shop?.takeaway && <label><input type="radio" checked={mode === "takeaway"} onChange={() => changeMode("takeaway")}/> Takeaway</label>}</div>
        <p className="os-hint">Only inventory belonging to {shop?.name} is used. Delivery charges are calculated at checkout.</p>
        <Link className={`os-btn os-primary os-full ${invalidCart ? "os-disabled" : ""}`} aria-disabled={invalidCart} onClick={e => { if (invalidCart) e.preventDefault(); }} to={checkoutUrl}>Proceed to Checkout</Link>
      </aside></div>}
  </main> : <main className="react-checkout-page os-quick-checkout">
    <header className="os-heading"><div><p className="os-eyebrow">Quick delivery checkout · {shop?.name || "Offline shop"}</p><h1>{mode === "takeaway" ? "Takeaway Checkout" : "Home Delivery Checkout"}</h1>
      <p>Same customer checkout steps; no separate recipient-details form. Orders stay with your selected seller.</p></div>
      <Link to={cartUrl} className="os-btn os-secondary">← Back to Cart</Link></header>
    {error && <div className="checkout-alert" role="alert">{error}</div>}
    {placed ? <section className="checkout-page-card"><h2>Order placed successfully</h2><p>Order number: <strong>{placed.order_number}</strong></p>
      <p>{placed.mode === "takeaway" ? "The seller will prepare your order for collection." : "The seller will prepare your order before it enters the Quick Delivery rider-offer flow."}</p>
      {placed.pickup_code && <p className="os-pickup-code">Pickup verification code: <strong>{placed.pickup_code}</strong></p>}
      <Link className="os-btn os-primary" to="/orders">Track shop order</Link></section>
    : loading ? <p>Checking shop stock…</p> : !lines.length ? <section className="checkout-page-card"><p>Your shop cart is empty.</p><Link to={browse}>Browse shop products</Link></section> : <div className="checkout-page-layout">
      <div className="checkout-page-main">
        <section className="checkout-page-card"><div className="checkout-step-title"><span className="checkout-step-number">1</span><div className="checkout-step-copy"><h2>Delivery method</h2><p>Products will come only from {shop?.name}.</p></div></div>
          <p className="os-choice-summary"><strong>{mode === "takeaway" ? "Takeaway / collect at shop" : "Quick home delivery"}</strong> · <Link to={cartUrl}>Change delivery method in cart</Link></p>
          <p className="os-prep-meta">Estimated shop packing: <strong>{shop?.packing_minutes ?? 20} min</strong> after seller acceptance.</p>
        </section>
        <section className="checkout-page-card"><div className="checkout-step-title"><span className="checkout-step-number">2</span><div className="checkout-step-copy"><h2>{mode === "takeaway" ? "Pickup location" : "Select saved delivery address"}</h2>
          <p>{mode === "takeaway" ? "No address needed. Visit the shop when your order is ready." : "Your profile's saved addresses are used. No details need to be entered again."}</p></div></div>
          {mode === "takeaway" ? <p><strong>{shop?.name}</strong><br/>{shop?.address}</p> : <>
            {addressError && <div className="checkout-alert"><p>{addressError}</p><Link to={`/react/login?next=${encodeURIComponent(checkoutUrl)}`}>Sign in as customer</Link></div>}
            {addresses.length > 0 && <label className="checkout-field" style={{ marginBottom: 14 }}>
              Select saved address (Home / Work / Other)
              <select aria-label="Select saved Store delivery address" value={selectedAddress} onChange={event => {
                setSelectedAddress(event.target.value);
                savePreferredAddress("offline", event.target.value);
              }}>
                <option value="">Choose your delivery address</option>
                {addresses.map(a => <option key={a.id} value={a.id} disabled={!hasGps(a)}>
                  {savedAddressLabel(a)} {!hasGps(a) ? "(GPS required)" : ""}
                </option>)}
              </select>
            </label>}
            {addresses.filter(hasGps).length ? <div className="checkout-saved-grid">{addresses.map(a => <label key={a.id} className={`checkout-saved-address ${selectedAddress === a.id ? "selected" : ""}`}>
              <input type="radio" name="saved-offline-address" checked={selectedAddress === a.id} onChange={() => { setSelectedAddress(a.id); savePreferredAddress("offline", a.id); }} disabled={!hasGps(a)}/>
              <div className="checkout-saved-copy"><div className="checkout-address-top"><strong>{a.recipient_name}</strong><span className="checkout-address-type">{a.address_type}</span></div>
                <p>{a.address_line1}, {a.city}, {a.state} {a.postal_code}</p><p>{a.phone}</p>
                {!hasGps(a) && <small className="checkout-gps-missing">Add GPS coordinates to use this address</small>}</div>
            </label>)}</div> : <p>No saved address with GPS available. Add one using the existing address page.</p>}
            <Link to="/addresses/new" className="checkout-manage-link">+ Add a saved address</Link> · <Link to="/addresses" className="checkout-manage-link">Manage addresses</Link>
          </>}
        </section>
        <section className="checkout-page-card"><div className="checkout-step-title"><span className="checkout-step-number">3</span><div className="checkout-step-copy"><h2>Payment method</h2>
          <p>Choose online payment with Razorpay or pay when your order is handed over.</p></div></div>
          <div className="checkout-payment-list">
            <label className={`checkout-payment-option ${paymentMethod === "offline" ? "selected" : ""}`}>
              <input type="radio" name="offline-payment" checked={paymentMethod === "offline"} disabled={Boolean(pendingPayment)} onChange={() => setPaymentMethod("offline")}/>
              <div><strong>{mode === "takeaway" ? "Pay at Shop" : "Cash on Delivery"}</strong><p>{mode === "takeaway" ? "Pay when collecting your packed order." : "Pay when your Quick Delivery order arrives."}</p></div>
            </label>
            <label className={`checkout-payment-option ${paymentMethod === "razorpay" ? "selected" : ""}`}>
              <input type="radio" name="offline-payment" checked={paymentMethod === "razorpay"} disabled={Boolean(pendingPayment) || !quote?.online_payment_enabled} onChange={() => setPaymentMethod("razorpay")}/>
              <div><strong>Pay Online · Razorpay</strong><p>{quote?.online_payment_enabled ? "Secure online payment for takeaway and home delivery." : "Online payment is available once this shop has an admin-activated Razorpay gateway."}</p></div>
            </label>
          </div>
        </section>
        <section className="checkout-page-card"><div className="checkout-step-title"><span className="checkout-step-number">4</span><div className="checkout-step-copy"><h2>Apply coupon</h2><p>Use the same coupon eligibility rules as the main checkout.</p></div></div>
          <div className="checkout-coupon-row"><input aria-label="Coupon code" className="checkout-coupon-input" value={couponInput} disabled={busy || couponBusy || Boolean(pendingPayment)} placeholder="Enter coupon code" onChange={e => { setCouponInput(e.target.value.toUpperCase()); setCouponFeedback(""); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void applyCoupon(); } }}/>
            <button type="button" className="checkout-button checkout-button-secondary" disabled={busy || couponBusy || Boolean(pendingPayment)} onClick={() => void applyCoupon(Boolean(appliedCouponCode))}>{couponBusy ? "Checking…" : appliedCouponCode ? "Remove" : "Apply"}</button></div>
          {couponFeedback && <p className="checkout-coupon-message" role="status">{couponFeedback}</p>}
          {quote?.coupon && <p className="checkout-coupon-applied"><strong>{quote.coupon.code} </strong> — saved {money(quote.discount)}</p>}
        </section>
      </div>
      <aside className="checkout-page-card checkout-summary"><h2>Order summary</h2><p className="os-eyebrow">Seller: {shop?.name}</p>
        {linesWithProducts.map(row => <div className="checkout-summary-line" key={row.itemId}><span>{row.product?.name || "Unavailable product"} × {row.quantity}</span><strong>{money(Number(row.product?.price || 0) * row.quantity)}</strong></div>)}
        <div className="checkout-summary-line"><span>Subtotal</span><strong>{money(quote?.subtotal ?? subtotal)}</strong></div>
        <div className="checkout-summary-line"><span>Delivery charges</span><strong>{mode === "takeaway" ? "Free" : quote ? money(quote.delivery_fee) : "Calculating…"}</strong></div>
        {Boolean(quote?.discount) && <div className="checkout-summary-line checkout-summary-discount"><span>Coupon discount {quote?.coupon?.code ? `(${quote.coupon.code})` : ""}</span><strong>− {money(quote?.discount || 0)}</strong></div>}
        <div className="checkout-summary-line checkout-summary-grand"><span>Total</span><strong>{quote ? money(quote.total) : "—"}</strong></div>
        <p className="os-hint">{quoteLoading ? "Rechecking seller availability and delivery fee…" : "Inventory and address are verified again before placing the order."}</p>
        <p className="os-prep-meta">{mode === "takeaway" ? "You can collect once the shop marks your order ready." : "The shop prepares your order before Quick rider pickup."} Typical preparation: {shop?.packing_minutes ?? 20} minutes after seller acceptance.</p>
        {invalidCart && <p className="market-error">A product is unavailable at this seller. Update your cart.</p>}
        <button type="button" className="checkout-button checkout-button-primary checkout-button-full" disabled={busy || !quote || invalidCart || quoteLoading || couponBusy || (mode === "home_delivery" && !selectedAddress) || (paymentMethod === "razorpay" && !quote?.online_payment_enabled)} onClick={() => void submit()}>
          {busy ? "Processing…" : pendingPayment ? "Retry Online Payment" : paymentMethod === "razorpay" ? `Pay ${money(quote?.total || 0)} Online` : mode === "takeaway" ? "Confirm Takeaway Order" : "Place Quick Home Delivery Order"}</button>
        {pendingPayment && <p className="os-hint" role="status">Order {pendingPayment.order.order_number} is waiting for verified online payment. Your cart is preserved until payment succeeds. Do not create a second order. If your bank was charged but verification cannot be completed, contact support before retrying payment.</p>}
        <small>Seller acceptance and preparation are required before rider pickup.</small>
      </aside>
    </div>}
  </main>;
}
