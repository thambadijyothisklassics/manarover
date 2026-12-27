import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, CalendarDays, Check, ChevronRight, Heart, MapPin, Menu, Minus, Plus, Search, ShieldCheck, ShoppingBag, Star, X } from "lucide-react";
import { getJwtAuthIdentity } from "../lib/jwtAuth";
import { serviceRequest, type ServiceCategory, type ServiceBooking, type ServiceIdentity, type ServiceItem } from "../services/serviceMarketplaceApi";
import { readServiceCart, toggleServiceCart, SERVICE_CART_EVENT } from "../services/serviceCart";
import "../styles/service-marketplace.css";

const iconFor = (name: string) => {
  const n = name.toLowerCase();
  if (n.includes("clean") || n.includes("household")) return "🧹";
  if (n.includes("pest")) return "🪳";
  if (n.includes("ac ")) return "❄️";
  if (n.includes("appliance")) return "🛠️";
  if (n.includes("plumb")) return "🚰";
  if (n.includes("electric")) return "💡";
  if (n.includes("carpent")) return "🪚";
  if (n.includes("paint")) return "🎨";
  if (n.includes("salon") || n.includes("beauty") || n.includes("laser")) return "💇";
  if (n.includes("massage") || n.includes("spa")) return "💆";
  if (n.includes("smart")) return "🔐";
  return "🏡";
};
const currency = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const featuredNames = ["InstaHelp", "Women's Salon", "Men's Salon", "Home Cleaning", "Painting", "AC Services", "Electrician", "Smart Home"];

export function ServiceMarketplacePage() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [identity, setIdentity] = useState<ServiceIdentity | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [cartIds, setCartIds] = useState<string[]>(() => readServiceCart().map(x => x.item_id));
  const [cartOpen, setCartOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [csrf, setCsrf] = useState("");
  const [history, setHistory] = useState<Record<string, { action: string; to_status?: string; note: string; created_at: string }[]>>({});
  const [timeRequest, setTimeRequest] = useState<Record<string, { when: string; reason: string }>>({});
  const [timeChangeNotice, setTimeChangeNotice] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const servicesRef = useRef<HTMLElement>(null);
  const [params] = useSearchParams();

  const fetchBookings = () => serviceRequest<{ bookings: ServiceBooking[]; csrf_token: string }>("/react/api/services/bookings")
    .then(result => { setBookings(result.bookings); setCsrf(result.csrf_token); });
  useEffect(() => {
    const sync = () => setCartIds(readServiceCart().map(x => x.item_id));
    window.addEventListener(SERVICE_CART_EVENT, sync);
    Promise.all([
      serviceRequest<{ categories: ServiceCategory[]; csrf_token: string; enabled: boolean }>("/react/api/services/catalog"),
      getJwtAuthIdentity(),
    ]).then(([catalog, auth]) => {
      setCategories(catalog.categories);
      setEnabled(catalog.enabled);
      setIdentity(auth.authenticated ? auth.user as ServiceIdentity : null);
      if (auth.authenticated && auth.user && ["user", "seller", "admin"].includes(auth.user.role)) {
        void fetchBookings().catch(() => {});
      }
    }).catch(err => setError(err instanceof Error ? err.message : "Unable to load services."))
      .finally(() => setLoading(false));
    return () => window.removeEventListener(SERVICE_CART_EVENT, sync);
  }, []);
  useEffect(() => {
    if (!identity) return;
    const timer = window.setInterval(() => { void fetchBookings().catch(() => {}); }, 20_000);
    return () => window.clearInterval(timer);
  }, [identity?.id]);
  async function showVisitHistory(bookingId: string) {
    try {
      const result = await serviceRequest<{ events: { action: string; to_status?: string; note: string; created_at: string }[] }>(
        `/react/api/services/bookings/${encodeURIComponent(bookingId)}/history`);
      setHistory(old => ({ ...old, [bookingId]: result.events }));
    } catch (error) { setTimeChangeNotice(error instanceof Error ? error.message : "Unable to load visit history."); }
  }
  async function askTimeChange(bookingId: string) {
    const request = timeRequest[bookingId];
    if (!request?.when || (request.reason || "").trim().length < 10) return;
    try {
      const result = await serviceRequest<{ message: string }>(`/react/api/services/bookings/${encodeURIComponent(bookingId)}/request-time`, csrf,
        { appointment_at: new Date(request.when).toISOString(), reason: request.reason });
      setTimeChangeNotice(result.message);
      await fetchBookings();
    } catch (error) { setTimeChangeNotice(error instanceof Error ? error.message : "Time-change request failed."); }
  }
  const allItems = useMemo(() => categories.flatMap(category => category.items.map(item => ({ ...item, categoryName: category.name }))), [categories]);
  const visible = useMemo(() => allItems.filter(item =>
    (selectedCategory === "all" || item.category_id === selectedCategory)
    && (!query.trim() || `${item.name} ${item.description} ${item.categoryName}`.toLowerCase().includes(query.toLowerCase().trim()))
  ), [allItems, query, selectedCategory]);
  const cartItems = allItems.filter(item => cartIds.includes(item.id));
  const cartTotal = cartItems.reduce((sum, item) => sum + (item.price_paise || 0), 0);
  const featured = featuredNames.map(term => categories.find(category => category.name.toLowerCase().includes(term.toLowerCase())))
    .filter((cat): cat is ServiceCategory => Boolean(cat));
  const orderedCategories = [...featured, ...categories.filter(category => !featured.some(f => f.id === category.id))];
  const heroCategories = orderedCategories.slice(0, 8);
  const moreCategories = orderedCategories.slice(8);

  const jumpToCategory = (id: string) => {
    setSelectedCategory(id);
    setMenuOpen(false);
    window.requestAnimationFrame(() => servicesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const handleToggle = (item: ServiceItem) => {
    if (!cartIds.includes(item.id) && cartIds.length >= 20) { setError("You can book up to 20 services at once."); return; }
    toggleServiceCart(item.id);
  };


  return <div className="uc-home">
    <header className="uc-nav">
      <Link className="uc-brand" to="/"><span className="uc-brand-symbol">✳</span> <span>Mana<span className="uc-brand-accent">Rover</span><small>services at your doorstep</small></span></Link>
      <nav className={menuOpen ? "uc-navlinks open" : "uc-navlinks"} aria-label="Main navigation">
        <button type="button" onClick={() => jumpToCategory("all")}>Explore services</button>
        <Link to="/register/service-provider">Become a professional</Link>
        {(!identity || identity.role === "user") && <Link to="/my-bookings">My Bookings{identity?.role === "user" && bookings.length > 0 ? ` (${bookings.length})` : ""}</Link>}
        {identity?.role === "admin" && <><Link to="/admin/services">Manage services</Link><Link to="/admin/services/jobs/complaints">Service complaints</Link></>}
        {identity?.role === "seller" && <Link to="/seller/services">Provider dashboard</Link>}
        {identity?.role === "complaint_manager" && <><Link to="/admin/services/jobs/current">Service jobs</Link><Link to="/admin/services/jobs/complaints">Service complaints</Link></>}
        {identity ? <Link to="/dashboard">My account</Link> : <Link to="/react/login?next=%2Fhome-services">Log in / Sign up</Link>}
      </nav>
      <div className="uc-nav-actions">
        <button className="uc-cart-trigger" type="button" onClick={() => setCartOpen(true)} aria-label={`Open cart, ${cartIds.length} services`}><ShoppingBag size={21}/>{cartIds.length > 0 && <span>{cartIds.length}</span>}</button>
        <button type="button" className="uc-menu-button" aria-label="Menu" onClick={() => setMenuOpen(v => !v)}><Menu size={23}/></button>
      </div>
    </header>
    <div className="uc-container">
      {!enabled && <p role="status" className="uc-error-banner">Home services are temporarily paused. You can still view your existing bookings.</p>}
      <section className="uc-hero-layout">
        <div className="uc-hero-copy">
          <h1>Home services at your <span>doorstep</span></h1>
          <div className="uc-hero-categories">
            <div className="uc-hero-category-grid">
              {heroCategories.map(category => <Link key={category.id} className="uc-hero-category" to={`/home-services/category/${encodeURIComponent(category.id)}`}>
                <span className="uc-hero-category-art">{category.image_url ? <img src={category.image_url} alt="" loading="lazy"/> : <span aria-hidden="true">{iconFor(category.name)}</span>}</span><span>{category.name.replace(" Services", "").replace(" and ", " & ")}</span>
              </Link>)}
            </div>
            {moreCategories.length > 0 && <><div className="uc-hero-divider"/>
            <div className="uc-category-minititle">More home services</div>
            <div className="uc-mini-categories">
              {moreCategories.map(cat => <Link key={cat.id} to={`/home-services/category/${encodeURIComponent(cat.id)}`}><span>{cat.image_url ? <img src={cat.image_url} alt="" loading="lazy"/> : iconFor(cat.name)}</span>{cat.name}</Link>)}
            </div></>}
          </div>
          <div className="uc-hero-proof"><span><ShieldCheck size={17}/> Verified professionals</span><span><Star size={17}/> Add to cart &amp; book online</span></div>
        </div>
        <div className="uc-hero-images" aria-label="Home cleaning, salon, massage and appliance services">
          <div className="uc-photo uc-photo-one" role="img" aria-label="Salon and beauty care at home"/>
          <div className="uc-photo uc-photo-two" role="img" aria-label="Home massage and spa service"/>
          <div className="uc-photo uc-photo-three" role="img" aria-label="Professional home appliance repair"/>
          <div className="uc-photo uc-photo-four" role="img" aria-label="Professional air conditioner cleaning"/>
        </div>
      </section>
      {params.get("booking") === "success" && <div className="uc-success-banner" role="status"><Check size={22}/> View your payment and appointment status in <Link to="/my-bookings">My Bookings</Link>.</div>}
      {error && <div className="uc-error-banner" role="alert"><span>{error}</span><button type="button" onClick={() => setError("")} aria-label="Dismiss"><X size={17}/></button></div>}
      <section className="uc-services" ref={servicesRef} id="explore-services">
        <div className="uc-section-top"><div><div className="uc-eyebrow">WHAT CAN WE HELP WITH?</div><h2>Explore our services</h2><p>Pick the services you need, add them to your cart, and book in one go.</p></div><div className="uc-search"><Search size={20}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search cleaning, AC repair, salon…" aria-label="Search services"/></div></div>
        <div className="uc-filter-row" role="group" aria-label="Service categories">
          <button className={selectedCategory === "all" ? "selected" : ""} onClick={() => setSelectedCategory("all")}>All services</button>
          {categories.map(cat => <button key={cat.id} className={selectedCategory === cat.id ? "selected" : ""} onClick={() => setSelectedCategory(cat.id)}>{iconFor(cat.name)} {cat.name}</button>)}
        </div>
        {loading ? <div className="uc-empty">Loading all home services…</div> : !visible.length ? <div className="uc-empty">No services match your search. Try another category.</div> :
          <div className="uc-service-grid">{visible.map(item => <article key={item.id} className="uc-service-tile">
            <Link className="uc-service-tile-detail" to={`/home-services/category/${encodeURIComponent(item.category_id)}?service=${encodeURIComponent(item.id)}`} aria-label={`View ${item.name} and related services`}>
              <div className="uc-service-tile-header"><span className="uc-service-icon">{item.image_url ? <img src={item.image_url} alt="" loading="lazy"/> : iconFor(item.categoryName)}</span><span className="uc-service-group">{item.categoryName}</span></div>
              <h3>{item.name}</h3><p>{item.description || "Professional home service, delivered at your convenience."}</p>
            </Link>
            <div className="uc-service-tile-bottom"><div><strong>{item.price_paise ? currency(item.price_paise) : "Price not set"}</strong><small>{item.pricing_mode === "consultation" ? "Civil consultation fee · project quoted separately" : item.pricing_mode === "visit" ? "Visit charge · work quoted separately" : "Fixed service price"}</small></div>
              <button type="button" className={cartIds.includes(item.id) ? "uc-add active" : "uc-add"} aria-label={`${cartIds.includes(item.id) ? "Remove" : "Add"} ${item.name}`} onClick={() => handleToggle(item)}>{cartIds.includes(item.id) ? <><Minus size={15}/> Remove</> : <><Plus size={16}/> Add</>}</button>
            </div>
          </article>)}</div>}
      </section>
      <section className="uc-trust-ribbon"><div><ShieldCheck/><strong>Verified experts</strong><span>Approved and KYC-verified professionals</span></div><div><CalendarDays/><strong>Book your time</strong><span>Choose a date and time that suits you</span></div><div><Heart/><strong>Care at every step</strong><span>Support available for your bookings</span></div></section>
      {timeChangeNotice && <p className="uc-success-banner" role="status">{timeChangeNotice}</p>}
      {identity && ["user", "seller", "admin", "complaint_manager"].includes(identity.role) && <section className="uc-booking-section"><div className="uc-section-top"><div><div className="uc-eyebrow">YOUR ACTIVITIES</div><h2>{identity.role === "seller" ? "Assigned service requests" : "Your service bookings"}</h2></div></div>{!bookings.length ? <p>No service bookings yet.</p> : <div className="uc-bookings-list">{bookings.map(booking => <article key={booking.id} className="uc-booking-entry"><div><strong>{booking.service_name}</strong><small>{booking.appointment_at ? new Date(booking.appointment_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : new Date(booking.created_at).toLocaleString("en-IN")}</small><span><MapPin size={14}/>{booking.address}</span></div><div className="uc-booking-actions"><span className="uc-status">{booking.status_label || booking.status.replaceAll("_", " ")}</span><small>Updated {new Date(booking.updated_at || booking.created_at).toLocaleString("en-IN")}</small>
                <button type="button" onClick={() => void showVisitHistory(booking.id)}>Visit updates</button>
                {history[booking.id] && <div className="uc-visit-history">{history[booking.id].map((event, n) => <div key={n}>
                  <strong>{(event.to_status || event.action).replaceAll("_", " ")}</strong>
                  <small>{new Date(event.created_at).toLocaleString("en-IN")}</small>
                  {event.note && <p>{event.note}</p>}
                </div>)}</div>}{identity.role === "seller" && <Link to="/seller/services#my-service-bookings">Manage visit</Link>}{identity.role === "user" && <Link to="/my-bookings">Payment details &amp; visit OTPs</Link>}
                {identity.role === "user" && ["requested", "accepted", "on_the_way"].includes(booking.status) &&
                  <details className="uc-service-time-request"><summary>Request another appointment time</summary>
                    <input type="datetime-local" value={timeRequest[booking.id]?.when || ""}
                      onChange={e => setTimeRequest(old => ({...old, [booking.id]: {when: e.target.value, reason: old[booking.id]?.reason || ""}}))}/>
                    <input placeholder="Reason for change" minLength={10} value={timeRequest[booking.id]?.reason || ""}
                      onChange={e => setTimeRequest(old => ({...old, [booking.id]: {when: old[booking.id]?.when || "", reason: e.target.value}}))}/>
                    <button type="button" disabled={!timeRequest[booking.id]?.when || (timeRequest[booking.id]?.reason || "").length < 10} onClick={() => void askTimeChange(booking.id)}>Send to admin / manager</button>
                  </details>}</div></article>)}</div>}<Link className="uc-support-link" to={identity.role === "seller" ? "/seller/support/tickets" : "/support/tickets"}>Help & support <ArrowRight size={15}/></Link></section>}
      <footer className="uc-footer"><strong>✳ ManaRover</strong><span>Home services, without the hassle.</span><div><Link to="/register/service-provider">Join as a professional</Link><Link to="/support/tickets">Support</Link><Link to="/privacy-policy">Privacy</Link></div></footer>
    </div>
    {cartIds.length > 0 && <div className="uc-cart-bar"><div><ShoppingBag size={22}/><strong>{cartIds.length} {cartIds.length === 1 ? "service" : "services"} selected</strong><span>{cartItems.every(item => item.price_paise) ? currency(cartTotal) : "Some prices pending"}</span></div><button onClick={() => setCartOpen(true)}>View cart <ChevronRight size={19}/></button></div>}
    {cartOpen && <div className="uc-drawer-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setCartOpen(false); }}><aside className="uc-cart-drawer" role="dialog" aria-modal="true" aria-label="Your service cart"><header><div><small>YOUR SELECTION</small><h2>My service cart ({cartItems.length})</h2></div><button onClick={() => setCartOpen(false)} aria-label="Close cart"><X/></button></header>{cartItems.length ? <><div className="uc-drawer-items">{cartItems.map(item => <div className="uc-drawer-item" key={item.id}><span className="uc-service-icon">{item.image_url ? <img src={item.image_url} alt=""/> : iconFor(item.categoryName)}</span><div><strong>{item.name}</strong><small>{item.categoryName}</small><b>{item.price_paise ? currency(item.price_paise) : "Price pending"}</b>{item.pricing_mode !== "fixed" && <small>{item.pricing_mode === "consultation" ? "Civil consultation fee only" : "Site visit fee only"}</small>}</div><button onClick={() => handleToggle(item)} aria-label={`Remove ${item.name}`}><X size={17}/></button></div>)}</div><div className="uc-drawer-total"><span>Total listed service fees</span><strong>{cartItems.every(item => item.price_paise) ? currency(cartTotal) : "Set by admin"}</strong></div><p className="uc-drawer-note">Final prices are validated at checkout. Civil consultation and site-visit charges cover only the consultation or inspection; construction, other work and materials are quoted separately. Unpriced services cannot be booked yet.</p><Link className="uc-primary-button" to="/service-checkout" onClick={() => setCartOpen(false)}>Continue to checkout <ArrowRight size={19}/></Link></> : <div className="uc-empty">Your cart is empty. Choose some services to get started.</div>}</aside></div>}
  </div>;
}
