import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarClock, Check, ChevronRight, MapPin, Minus, Plus, Search, ShieldCheck, ShoppingBag, Wrench, X } from "lucide-react";
import { serviceRequest, type ServiceCategory, type ServiceItem } from "../services/serviceMarketplaceApi";
import { readServiceCart, toggleServiceCart, SERVICE_CART_EVENT } from "../services/serviceCart";
import "../styles/service-marketplace.css";
import "../styles/service-media.css";

const formatRupees = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
function priceText(item: ServiceItem) {
  if (item.price_paise === null || item.price_paise === undefined) return "Price not set";
  return formatRupees(item.price_paise);
}
function priceType(item: ServiceItem) {
  return item.pricing_mode === "consultation" ? "Civil-work consultation fee" : item.pricing_mode !== "fixed" ? "Site visit / inspection fee" : "Fixed service price";
}

/** Dedicated category page: all public items are sourced from the admin-managed service catalogue. */
export function ServiceCategoryPage() {
  const { categoryId } = useParams<{ categoryId: string }>();
  const [params] = useSearchParams();
  const focusedId = params.get("service");
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [cartIds, setCartIds] = useState<string[]>(() => readServiceCart().map(entry => entry.item_id));
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const focusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;
    const syncCart = () => setCartIds(readServiceCart().map(entry => entry.item_id));
    window.addEventListener(SERVICE_CART_EVENT, syncCart);
    serviceRequest<{ categories: ServiceCategory[] }>("/react/api/services/catalog")
      .then(result => { if (active) setCategories(result.categories); })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : "Unable to load category."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; window.removeEventListener(SERVICE_CART_EVENT, syncCart); };
  }, []);

  const category = categories.find(row => row.id === categoryId);
  const categoryItems = category?.items || [];
  const visible = useMemo(() => categoryItems.filter(item => `${item.name} ${item.description}`.toLowerCase().includes(query.toLowerCase().trim())), [categoryItems, query]);
  const allItems = categories.flatMap(group => group.items);
  const cartItems = cartIds.map(id => allItems.find(item => item.id === id)).filter((item): item is ServiceItem => Boolean(item));
  const cartAmount = cartItems.reduce((total, item) => total + (item.price_paise || 0), 0);
  const cartIsPriced = cartItems.every(item => typeof item.price_paise === "number" && item.price_paise >= 100);
  const hasVisit = cartItems.some(item => item.pricing_mode !== "fixed");

  useEffect(() => {
    if (focusedId && category && category.items.some(item => item.id === focusedId)) {
      const frame = window.requestAnimationFrame(() => focusRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }));
      return () => window.cancelAnimationFrame(frame);
    }
  }, [category?.id, focusedId]);
  function toggle(item: ServiceItem) {
    if (!cartIds.includes(item.id) && cartIds.length >= 20) {
      setError("You can book up to 20 different services together.");
      return;
    }
    setError("");
    toggleServiceCart(item.id);
  }
  function remove(id: string) { toggleServiceCart(id); }

  return <div className="uc-home uc-category-page">
    <header className="uc-nav">
      <Link className="uc-brand" to="/"><span className="uc-brand-symbol">✳</span><span>Mana<span className="uc-brand-accent">Rover</span><small>your home, taken care of</small></span></Link>
      <nav className="uc-detail-nav"><Link to="/home-services"><ArrowLeft size={17}/> All services</Link><Link to="/my-bookings">My Bookings</Link><Link to="/react/login?next=%2Fservice-checkout">Sign in</Link></nav>
      <Link className="uc-category-cart-top" to="/service-checkout" aria-label={`Checkout cart with ${cartIds.length} services`}><ShoppingBag size={20}/><span>Cart ({cartIds.length})</span></Link>
    </header>
    <div className="uc-container uc-category-container">
      <nav className="uc-category-breadcrumb" aria-label="Breadcrumb"><Link to="/home-services">Home services</Link><ChevronRight size={15}/><span>{category?.name || "Service category"}</span></nav>
      {error && <div role="alert" className="uc-error-banner"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss"><X size={17}/></button></div>}
      {loading ? <div className="uc-detail-loading">Loading available services…</div>
      : !category ? <section className="uc-detail-loading"><h1>Category not found</h1><p>It may have been unpublished by the administrator.</p><Link className="uc-primary-button" to="/home-services">Browse categories</Link></section>
      : <div className="uc-category-columns">
        <aside className="uc-category-left">
          <div className="uc-category-left-inner">
            <div className="uc-detail-verified"><ShieldCheck size={17}/> Verified service professionals</div>
            <div className="uc-category-cover">{category.image_url ? <img src={category.image_url} alt=""/> : <span><Wrench size={52}/></span>}</div>
            <h1>{category.name}</h1>
            <p>{category.description || `Choose from ${categoryItems.length} professional services in this category.`}</p>
            <div className="uc-category-stat"><CalendarClock size={18}/> Select a convenient appointment at checkout</div>
            <h3>Explore this category</h3>
            <div className="uc-detail-index">{categoryItems.map(item => <a key={item.id} href={`#service-${item.id}`} className={focusedId === item.id ? "active" : ""}>{item.name}<ChevronRight size={15}/></a>)}</div>
          </div>
        </aside>
        <main className="uc-category-center">
          <div className="uc-detail-topline"><span><BadgeCheck size={17}/> Admin-listed services and transparent prices</span><span>{categoryItems.length} services</span></div>
          <h2>{category.name} — Services &amp; Pricing</h2>
          <p className="uc-detail-intro">Add the services you need. Fixed-price services are paid in full. Inspection and civil consultation bookings charge only the listed visit or consultation fee; project work is quoted separately.</p>
          <div className="uc-detail-search"><Search size={18}/><input aria-label="Search services in category" value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${category.name.toLowerCase()} services`}/></div>
          {!visible.length ? <p className="uc-detail-no-items">There are no matching published services in this category.</p> :
          <div className="uc-detail-offerings">
            {visible.map(item => <article id={`service-${item.id}`} key={item.id} ref={item.id === focusedId ? focusRef : undefined} className={`uc-detail-offering${item.id === focusedId ? " uc-offering-highlight" : ""}`}>
              <div className="uc-detail-offering-image">{item.image_url ? <img src={item.image_url} alt="" loading="lazy"/> : <Wrench size={29}/>}</div>
              <div className="uc-detail-offering-content">
                <h3>{item.name}</h3>
                <div className="uc-detail-price-row"><strong>{priceText(item)}</strong><span className={item.pricing_mode !== "fixed" ? "uc-visit-chip" : "uc-fixed-chip"}>{item.pricing_mode === "consultation" ? "CONSULTATION FEE" : item.pricing_mode === "visit" ? "VISIT ONLY" : "FIXED PRICE"}</span></div>
                <p>{item.description || "Professional service performed by an eligible service provider."}</p>
                <small><CalendarClock size={14}/>{item.duration_minutes || 60} min estimated · {priceType(item)}</small>
                {item.pricing_mode !== "fixed" && <div className="uc-detail-visit-note"><strong>What you pay today:</strong> only the {item.pricing_mode === "consultation" ? "civil-work consultation fee" : "visit/inspection charge"}. Any construction, repairs or materials are quoted separately.</div>}
                {item.pricing_note && <div className="uc-detail-extra-note">{item.pricing_note}</div>}
                {!!item.media?.length && <div className="sa-public-media-gallery" aria-label={`${item.name} photos and videos`}>
                  {item.media.map(asset => <div className="sa-public-media" key={asset.id}>
                    {asset.kind === "image" ? <a href={asset.url} target="_blank" rel="noreferrer" aria-label={`Open ${asset.name}`}><img src={asset.url} alt={asset.name} loading="lazy"/></a>
                      : <video src={asset.url} controls playsInline preload="metadata" aria-label={asset.name} />}
                  </div>)}
                </div>}
              </div>
              <button className={`uc-detail-add${cartIds.includes(item.id) ? " selected" : ""}`} type="button" onClick={() => toggle(item)} aria-label={`${cartIds.includes(item.id) ? "Remove" : "Add"} ${item.name} ${priceText(item)}`}>
                {cartIds.includes(item.id) ? <><Minus size={17}/> Remove</> : <><Plus size={18}/> Add</>}
              </button>
            </article>)}
          </div>}
          <div className="uc-detail-explainer"><BadgeCheck size={23}/><div><h3>Know what you are paying for</h3><p>For fixed-price services, the amount shown is the service charge. For site inspections or civil consultations, the displayed amount covers only that visit or consultation. Work and material costs are quoted separately and are not charged by this checkout.</p></div></div>
        </main>
        <aside className="uc-category-right">
          <div className="uc-detail-promise"><h3><ShieldCheck size={21}/> Our service promise</h3><p><Check size={18}/> Verified, approved professionals</p><p><Check size={18}/> Service pricing shown before payment</p><p><Check size={18}/> Full, partial or workplace payment</p><p><Check size={18}/> Preferred appointment at checkout</p></div>
          <div className="uc-detail-cart"><h3><ShoppingBag size={20}/> Your cart <span>{cartItems.length}</span></h3>
            {cartItems.length ? <><div className="uc-detail-cart-items">{cartItems.map(item => <div key={item.id} className="uc-detail-cart-item"><div><strong>{item.name}</strong><small>{item.pricing_mode === "consultation" ? "Civil consultation fee" : item.pricing_mode === "visit" ? "Visit charge" : "Fixed service"}</small></div><b>{priceText(item)}</b><button type="button" onClick={() => remove(item.id)} aria-label={`Remove ${item.name}`}><X size={15}/></button></div>)}</div>
            <div className="uc-detail-cart-total"><span>Pay now</span><strong>{cartIsPriced ? formatRupees(cartAmount) : "Price pending"}</strong></div>
            {hasVisit && <p className="uc-detail-cart-warning">Includes inspection fees only for visit-based services. Final work quote is separate.</p>}
            <Link className="uc-primary-button" to="/service-checkout">Continue to checkout <ArrowRight size={17}/></Link></>
            : <div className="uc-detail-empty-cart">Click <strong>Add</strong> next to any service to begin. You can include services from different categories.</div>}
          </div>
          <div className="uc-detail-help"><MapPin size={19}/><span>You'll choose the service address, date and professional during checkout.</span></div>
        </aside>
      </div>}
      {categories.length > 1 && <section className="uc-related-categories"><h2>Explore other services</h2><div>{categories.filter(row => row.id !== categoryId).slice(0, 8).map(row => <Link key={row.id} to={`/home-services/category/${encodeURIComponent(row.id)}`}>{row.image_url ? <img src={row.image_url} alt="" loading="lazy"/> : <Wrench size={24}/>}<span>{row.name}</span><ChevronRight size={18}/></Link>)}</div></section>}
    </div>
    {cartItems.length > 0 && <div className="uc-detail-mobile-cart"><span><ShoppingBag size={19}/> {cartItems.length} selected · {cartIsPriced ? formatRupees(cartAmount) : "Price pending"}</span><Link to="/service-checkout">Checkout <ArrowRight size={16}/></Link></div>}
  </div>;
}
