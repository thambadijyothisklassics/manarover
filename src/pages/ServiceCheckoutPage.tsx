import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CalendarDays, CheckCircle2, CreditCard, LockKeyhole, MapPin, ShieldCheck, ShoppingBag, Trash2 } from "lucide-react";
import { getAddresses } from "../lib/api";
import type { SavedAddress } from "../types/commerce";
import { getJwtAuthIdentity } from "../lib/jwtAuth";
import { serviceRequest, type ServiceCategory, type ServiceItem, type ServiceGroupPreview } from "../services/serviceMarketplaceApi";
import { readServiceCart, saveServiceCart, SERVICE_CART_EVENT } from "../services/serviceCart";
import "../styles/service-marketplace.css";
import "../styles/service-customer-bookings.css";

interface CheckoutOrder {
  checkout_id: string;
  booking_ids?: string[];
  message?: string;
  order_id: string;
  amount: number;
  currency: string;
  key_id: string;
  name: string;
}
interface RazorpayResult { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
interface RazorpayInstance { open(): void; on(event: string, handler: (response: unknown) => void): void }
type RazorpayConstructor = new (options: {
  key: string; amount: number; currency: string; name: string; description: string; order_id: string;
  handler: (payment: RazorpayResult) => void; modal?: { ondismiss: () => void }; theme: { color: string };
}) => RazorpayInstance;

function loadRazorpay(): Promise<RazorpayConstructor> {
  const existing = (window as Window & { Razorpay?: RazorpayConstructor }).Razorpay;
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => {
      const constructor = (window as Window & { Razorpay?: RazorpayConstructor }).Razorpay;
      if (constructor) resolve(constructor);
      else reject(new Error("Payment checkout could not be loaded."));
    };
    script.onerror = () => reject(new Error("Payment checkout could not be loaded. Check your connection."));
    document.head.appendChild(script);
  });
}
function dateLocalValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

export function ServiceCheckoutPage() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [cartIds, setCartIds] = useState<string[]>(readServiceCart().map(entry => entry.item_id));
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState("");
  const [preview, setPreview] = useState<{key: string; groups: ServiceGroupPreview[]; error: string} | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressId, setAddressId] = useState("");
  const [addressesLoaded, setAddressesLoaded] = useState(false);
  const [appointment, setAppointment] = useState(() => dateLocalValue(new Date(Date.now() + 86400000)));
  const [busy, setBusy] = useState(false);
  const [paymentMode, setPaymentMode] = useState<"full" | "partial" | "workplace">("full");
  const [partialPercent, setPartialPercent] = useState(20);
  const [gatewayEnabled, setGatewayEnabled] = useState<boolean | null>(null);
  const [gatewayMode, setGatewayMode] = useState<"test" | "live" | "unconfigured">("unconfigured");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<string[]>([]);

  useEffect(() => {
    const sync = () => setCartIds(readServiceCart().map(entry => entry.item_id));
    window.addEventListener(SERVICE_CART_EVENT, sync);
    Promise.all([
      serviceRequest<{ categories: ServiceCategory[]; csrf_token: string }>("/react/api/services/catalog"),
      getJwtAuthIdentity(),
    ]).then(([catalog, identity]) => {
      setCategories(catalog.categories);
      setCsrf(catalog.csrf_token);
      const isCustomer = Boolean(identity.authenticated && identity.user?.role === "user");
      setAuthenticated(isCustomer);
      if (isCustomer) {
        void getAddresses().then(result => {
          setAddresses(result.addresses);
          setAddressId(current => current || result.addresses.find(a => a.is_default && a.latitude != null && a.longitude != null)?.id ||
            result.addresses.find(a => a.latitude != null && a.longitude != null)?.id || "");
        }).catch(error => setMessage(error instanceof Error ? error.message : "Unable to load saved addresses."))
          .finally(() => setAddressesLoaded(true));
      } else setAddressesLoaded(true);
    }).catch(err => setMessage(err instanceof Error ? err.message : "Unable to load checkout."));
    return () => window.removeEventListener(SERVICE_CART_EVENT, sync);
  }, []);

  useEffect(() => {
    let active = true;
    void serviceRequest<{ success: boolean; enabled: boolean; mode: "test" | "live" | "unconfigured"; partial_percent?: number }>(
      "/react/api/services/payment-config",
    ).then(config => {
      if (!active) return;
      setGatewayEnabled(config.enabled);
      setGatewayMode(config.mode);
      setPartialPercent(config.partial_percent || 20);
    }).catch(() => {
      // Never proceed blindly if payment configuration could not be checked.
      if (active) setGatewayEnabled(false);
    });
    return () => { active = false; };
  }, []);

  const catalog = useMemo(() => categories.flatMap(cat => cat.items), [categories]);
  const cart = cartIds.map(id => catalog.find(item => item.id === id)).filter((item): item is ServiceItem => Boolean(item));
  const total = cart.reduce((value, item) => value + (item.price_paise || 0), 0);
  const payNow = paymentMode === "workplace" ? 0 : paymentMode === "partial" ? cart.reduce((sum, item) => sum + Math.ceil((item.price_paise || 0) * partialPercent / 100), 0) : total;
  const balance = total - payNow;
  const priced = cart.every(item => typeof item.price_paise === "number" && item.price_paise >= 100);
  const previewKey = JSON.stringify([cartIds, addressId, appointment, authenticated, csrf]);
  const currentPreview = preview?.key === previewKey ? preview : null;
  const allProvidersAvailable = Boolean(currentPreview?.groups.length && cart.length === cartIds.length);
  const hasVisitCharge = cart.some(item => item.pricing_mode !== "fixed");

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    if (!authenticated || !addressId || !appointment || !cartIds.length || !csrf || Number.isNaN(new Date(appointment).getTime())) return;
    const timer = window.setTimeout(() => {
      void serviceRequest<{ groups: ServiceGroupPreview[] }>("/react/api/services/checkout/preview", csrf, {
        items: cartIds.map(item_id => ({item_id})), address_id: addressId,
        appointment_at: new Date(appointment).toISOString(), payment_mode: "workplace",
      }).then(response => {
        if (!cancelled) setPreview({key: previewKey, groups: response.groups, error: ""});
      }).catch(error => {
        if (!cancelled) setPreview({key: previewKey, groups: [], error: error instanceof Error ? error.message : "Unable to check grouped availability."});
      });
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [previewKey]);

  const remove = (id: string) => saveServiceCart(readServiceCart().filter(item => item.item_id !== id));
  async function pay(event: FormEvent) {
    event.preventDefault();
    if (!authenticated || !addressId || !cart.length || !priced || !allProvidersAvailable || (paymentMode !== "workplace" && gatewayEnabled !== true)) return;
    setBusy(true);
    setMessage("");
    let opened = false;
    try {
      const Razorpay = paymentMode === "workplace" ? null : await loadRazorpay();
      const order = await serviceRequest<CheckoutOrder>("/react/api/services/checkout/create", csrf, {
        items: cart.map(item => ({ item_id: item.id, provider_id: currentPreview?.groups.find(group => group.service_items.some(work => work.item_id === item.id))?.provider_id })),
        address_id: addressId,
        payment_mode: paymentMode,
        appointment_at: new Date(appointment).toISOString(),
      });
      if (order.booking_ids?.length) {
        setReceipt(order.booking_ids); saveServiceCart([]); setMessage(order.message || "Booking placed. Pay at the workplace.");
        window.scrollTo({ top: 0, behavior: "smooth" }); return;
      }
      if (!Razorpay) throw new Error("Unexpected online payment response.");
      const instance = new Razorpay({
        key: order.key_id, amount: order.amount, currency: order.currency,
        name: order.name, description: `${cart.length} home service booking(s)`, order_id: order.order_id,
        theme: { color: "#cf293d" },
        modal: { ondismiss: () => setBusy(false) },
        handler: (payment) => {
          setBusy(true);
          void serviceRequest<{ booking_ids: string[]; message: string }>("/react/api/services/checkout/verify", csrf, {
            checkout_id: order.checkout_id,
            razorpay_order_id: payment.razorpay_order_id,
            razorpay_payment_id: payment.razorpay_payment_id,
            razorpay_signature: payment.razorpay_signature,
          }).then(result => {
            setReceipt(result.booking_ids);
            saveServiceCart([]);
            setMessage(result.message);
            window.scrollTo({ top: 0, behavior: "smooth" });
          }).catch(err => setMessage(`${err instanceof Error ? err.message : "Payment verification failed."} If you were charged, contact support with your payment ID: ${payment.razorpay_payment_id}`))
            .finally(() => setBusy(false));
        },
      });
      instance.on("payment.failed", () => setMessage("Payment failed or was declined. No booking was created."));
      instance.open();
      opened = true;
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to start service payment."); }
    finally { if (!opened) setBusy(false); }
  }

  return <div className="uc-home uc-checkout-page">
    <header className="uc-nav"><Link to="/" className="uc-brand"><span className="uc-brand-symbol">✳</span><span>Mana<span className="uc-brand-accent">Rover</span><small>secure service checkout</small></span></Link><nav className="uc-my-bookings-nav"><Link to="/my-bookings">My Bookings</Link><Link to="/home-services" className="uc-return"><ArrowLeft size={17}/> Continue exploring</Link></nav></header>
    <main className="uc-container uc-checkout-container">
      <div className="uc-checkout-title"><div className="uc-eyebrow"><LockKeyhole size={15}/> SECURE CHECKOUT</div><h1>Book your home services</h1><p>Review full service prices and any inspection-only charges before paying.</p></div>
      {message && <div className={receipt.length ? "uc-success-banner" : "uc-error-banner"} role="status">{message}</div>}
      {receipt.length > 0 ? <section className="uc-checkout-success"><CheckCircle2 size={60}/><h2>Booking confirmed!</h2><p>{paymentMode === "workplace" ? "No online payment was required." : "Your online payment was verified with Razorpay."} Your {receipt.length} service {receipt.length === 1 ? "visit is" : "visits are"} recorded. Each visit includes all assigned works.</p>{hasVisitCharge && <p className="uc-pricing-notice uc-pricing-visit">For site visits or civil consultations, only the visit/consultation charge is included. Any further work or materials require a separate quotation and agreement.</p>}<Link className="uc-primary-button" to="/my-bookings">View your service bookings</Link></section>
      : <div className="uc-checkout-grid"><section className="uc-checkout-details">
        {!cart.length && <div className="uc-checkout-card"><ShoppingBag size={34}/><h2>Your service cart is empty</h2><p>Choose services before heading to checkout.</p><Link to="/home-services" className="uc-primary-button">Browse services</Link></div>}
        {cart.length > 0 && <><div className="uc-checkout-card"><div className="uc-checkout-card-head"><h2>Selected services</h2><span>{cart.length} selected</span></div>{cart.map((item, index) => <div className="uc-checkout-line" key={item.id}><div className="uc-checkout-number">{index + 1}</div><div className="uc-checkout-line-detail"><h3>{item.name}</h3><small>{item.duration_minutes || 60} min estimated · {item.price_paise ? rupees(item.price_paise) : "Price not set"}</small>
          <div className={item.pricing_mode !== "fixed" ? "uc-pricing-notice uc-pricing-visit" : "uc-pricing-notice"}>
            <strong>{item.pricing_mode === "consultation" ? "Civil consultation fee only" : item.pricing_mode === "visit" ? "Visit charge only" : "Fixed service price"}</strong>
            <span>{item.pricing_mode === "consultation" ? "Only the consultation fee is included. Actual construction, other work and materials require a separate quote." : item.pricing_mode === "visit" ? "This payment is for the site inspection. Work and materials are quoted separately after the visit." : "The displayed amount is the listed service price."}</span>
            {item.pricing_note && <span>{item.pricing_note}</span>}
          </div>
          <small>Professional assigned automatically for the whole compatible group.</small></div><button className="uc-remove-button" type="button" onClick={() => remove(item.id)} aria-label={`Remove ${item.name}`}><Trash2 size={18}/></button></div>)}</div>
        <form id="service-payment-form" onSubmit={pay}><div className="uc-checkout-card"><h2><MapPin size={21}/> Service address</h2>
          <p>Select an address already saved in your account. The map coordinates determine which verified professionals can serve you.</p>
          {addressesLoaded && !addresses.length && <p className="uc-red-text">No address found. Add an address with a valid map location before booking.</p>}
          <div className="uc-service-address-options" role="radiogroup" aria-label="Saved service addresses">
            {addresses.map(saved => <label key={saved.id} className={`uc-service-address-card ${addressId === saved.id ? "selected" : ""}`}>
              <input type="radio" checked={addressId === saved.id} disabled={saved.latitude == null || saved.longitude == null}
                onChange={() => setAddressId(saved.id)}/>
              <span><strong>{saved.address_type.toUpperCase()}{saved.is_default ? " · Default" : ""}</strong>
                <small>{[saved.address_line1, saved.address_line2, saved.landmark, saved.city, saved.state, saved.postal_code].filter(Boolean).join(", ")}</small>
                {(saved.latitude == null || saved.longitude == null) && <em>Map location required — edit to add coordinates</em>}
              </span><Link to={`/addresses/${encodeURIComponent(saved.id)}/edit?return=service-checkout`} onClick={event => event.stopPropagation()}>Edit</Link>
            </label>)}
          </div>
          <Link className="uc-primary-button" to="/addresses/new?return=service-checkout">+ Add another address</Link>
        </div>
        <div className="uc-checkout-card"><h2><CalendarDays size={21}/> Appointment date & time</h2><label>Preferred service date and time<input required type="datetime-local" min={dateLocalValue(new Date(Date.now() + 15 * 60000))} value={appointment} onChange={event => setAppointment(event.target.value)}/></label><small>Appointment requests are subject to provider acceptance. Services in the same category are grouped into one continuous visit whenever a verified professional can complete them all. Separate visits start at the selected time.</small></div></form>
        <div className="uc-checkout-card" aria-live="polite"><h2>Service partner assignment</h2><p>We check listed and enabled services, coverage, working hours, blocked time and existing bookings for the combined duration.</p>
          {authenticated && addressId && appointment && !currentPreview && <p>Checking combined availability…</p>}
          {currentPreview?.error && <p className="uc-red-text">{currentPreview.error}</p>}
          {currentPreview?.groups.map((group, index) => <div className="uc-pricing-notice" key={group.provider_id}><strong>Visit {index + 1} · {group.provider_name} · {group.service_items.length} {group.service_items.length === 1 ? "work" : "works"}</strong>
            <span>{group.service_items.map(item => item.name).join(" + ")}</span><span>{group.duration_minutes} min total · {new Date(group.appointment_at).toLocaleString()} – {new Date(group.appointment_end_at).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}</span><span>{rupees(group.price_paise)} total</span></div>)}
          {Boolean(currentPreview?.groups.length) && <small>{currentPreview?.groups.length} proposed visit(s). Assignment is rechecked when you place the booking. Different categories or incompatible works may need separate professionals.</small>}
        </div></>}
      </section><aside className="uc-checkout-summary"><h2>Payment summary</h2>{cart.map(item => <div key={item.id}><span>{item.name}{item.pricing_mode === "consultation" ? " (consultation only)" : item.pricing_mode === "visit" ? " (visit only)" : ""}</span><strong>{item.price_paise ? rupees(item.price_paise) : "—"}</strong></div>)}<hr/><fieldset disabled={busy} style={{border:0,padding:0,margin:"12px 0"}}><legend><strong>Payment option</strong></legend>
          {([{value:"full",label:"Full online payment"},{value:"partial",label:`Partial payment (${partialPercent}% online)`},{value:"workplace",label:"Pay at workplace"}] as const).map(option => <label key={option.value} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 0"}}><input type="radio" name="service-payment-mode" checked={paymentMode === option.value} onChange={() => setPaymentMode(option.value)}/>{option.label}</label>)}
          </fieldset><div><span>Total service charge</span><strong>{priced ? rupees(total) : "—"}</strong></div><div className="uc-grand-total"><span>Pay now</span><strong>{priced ? rupees(payNow) : "Pending pricing"}</strong></div><div><span>Pay at workplace</span><strong>{priced ? rupees(balance) : "—"}</strong></div>{hasVisitCharge && <p className="uc-pricing-notice uc-pricing-visit"><strong>Important: site visits and civil consultation fees do not cover construction or repair work.</strong> Final work, material and project costs are quoted after inspection and are not included in this payment.</p>}
          <p className="uc-payment-note"><ShieldCheck size={17}/> {paymentMode === "workplace" ? "Book without online payment. Confirm the workplace payment when the job is complete." : "Online payment is verified by Razorpay. Any remaining balance is payable at the workplace."}</p>
          {paymentMode !== "workplace" && gatewayEnabled === null && <p className="uc-pricing-notice">Checking secure payment availability…</p>}
          {paymentMode !== "workplace" && gatewayEnabled === false && <p className="uc-login-alert">Online payments are currently unavailable. Ask the administrator to configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the backend.</p>}
          {paymentMode !== "workplace" && gatewayEnabled === true && gatewayMode === "test" && <p className="uc-pricing-notice">Razorpay test mode is active. Payments here are simulated and no real money will be collected.</p>}
          {authenticated === false && <div className="uc-login-alert">Please <Link to="/react/login?next=%2Fservice-checkout">sign in</Link> to complete your booking.</div>}{!priced && cart.length > 0 && <div className="uc-login-alert">The administrator must set a price for every service before booking.</div>}<button type="submit" form="service-payment-form" className="uc-primary-button uc-checkout-pay" disabled={!cart.length || !authenticated || !addressId || !priced || !allProvidersAvailable || (paymentMode !== "workplace" && gatewayEnabled !== true) || busy}><CreditCard size={19}/>{busy ? "Processing…" : paymentMode === "workplace" ? "Confirm booking – pay at workplace" : `Pay securely ${priced ? rupees(payNow) : ""}`}</button><small className="uc-payment-fineprint">{paymentMode === "workplace" ? "No online payment required." : "No charge is made until you confirm the Razorpay payment."}</small></aside></div>}
    </main>
  </div>;
}
