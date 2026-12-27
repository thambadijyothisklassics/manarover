import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowRight, ChevronDown, Package, Sprout, Store, Zap } from "lucide-react";
import { fetchCatalog } from "../lib/guestCart";
import { JWT_AUTH_CHANGED_EVENT } from "../lib/jwtAuth";
import type { CatalogCategory } from "../services/coreCommerceApi";
import {
  categoriesForShopMode, categoryRoots, categoryShopHref,
  modeForLocation, shopLandingHref, type ShopMode,
} from "../lib/shopDelivery";
import "../styles/shop-delivery-navigation.css";

export function useShopNavigationCategories() {
  const [categories, setCategories] = useState<CatalogCategory[]>([]);
  useEffect(() => {
    let live = true, version = 0;
    const reload = () => { const id=++version; setCategories([]); void fetchCatalog().then(rows=>{if(live&&id===version)setCategories(rows)}).catch(()=>{}); };
    reload(); window.addEventListener(JWT_AUTH_CHANGED_EVENT,reload);
    return()=>{live=false;window.removeEventListener(JWT_AUTH_CHANGED_EVENT,reload)};
  }, []);
  return categories;
}

function ModeIcon({ mode }: { mode: ShopMode }) {
  if (mode === "quick") return <Zap className="shop-mode-icon" aria-hidden="true" />;
  if (mode === "farmer") return <Sprout className="shop-mode-icon" aria-hidden="true" />;
  return <Package className="shop-mode-icon" aria-hidden="true" />;
}

function ModeDropdown({ mode, categories, close }: {
  mode: ShopMode; categories: CatalogCategory[]; close: () => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const location = useLocation();
  useEffect(() => { if (ref.current) ref.current.open = false; }, [location.pathname, location.search]);

  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(event.target as Node)) {
        ref.current.open = false;
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const roots = useMemo(() => categoryRoots(categoriesForShopMode(categories, mode)), [categories, mode]);
  const headerLabel = mode === "quick" ? "Quick Commerce" : mode === "general" ? "RoverMart" : "Farm Direct";
  const isRouteActive = modeForLocation(location.pathname, location.search, categories) === mode &&
    (location.pathname.startsWith("/quick-buy") || location.pathname.startsWith("/general-buy") || location.pathname.startsWith("/farmer-products"));

  const finish = () => { if (ref.current) ref.current.open = false; close(); };
  return (
    <details ref={ref} className={`shop-header-dropdown${isRouteActive ? " is-active" : ""}`}>
      <summary>
        <ModeIcon mode={mode} />
        <span>{headerLabel}</span>
        <ChevronDown className="shop-header-chevron" aria-hidden="true" />
      </summary>
      <div className="shop-header-dropdown-panel">
        <Link to={shopLandingHref(mode)} onClick={finish} className="shop-header-view-all">
          All {headerLabel} products
        </Link>
        {roots.map(category => (
          <Link key={category.id} to={categoryShopHref(category, mode)} onClick={finish}>
            {category.name}
          </Link>
        ))}
        {roots.length === 0 && <span className="shop-header-empty">No published categories yet</span>}
      </div>
    </details>
  );
}

/** Used by SiteHeader: three independent category dropdown menus. */
export function ShopCategoryMenu({ close }: { close: () => void }) {
  const categories = useShopNavigationCategories();
  return (
    <div className="shop-header-menus">
      <ModeDropdown mode="quick" categories={categories} close={close} />
      <ModeDropdown mode="general" categories={categories} close={close} />
      <ModeDropdown mode="farmer" categories={categories} close={close} />
    </div>
  );
}

/** Supporting unified commerce and nearby-shop entry cards below the hero. */
export function ShopDeliveryLanding() {
  return (
    <section className="shop-delivery-landing" aria-label="Choose shopping mode">
      <div className="shop-delivery-landing-title">
        <span className="shop-delivery-landing-eyebrow">Shop By Mode</span>
        <h2>Four ways to shop on Mana Rover</h2>
        <p>Choose Quick Commerce, RoverMart, Farm Direct, or browse approved Stores near your location.</p>
      </div>
      <div className="shop-delivery-landing-grid">
        <Link to={shopLandingHref("quick")} className="shop-delivery-landing-card shop-entry-card">
          <span className="shop-entry-icon" aria-hidden="true"><Zap /></span>
          <strong>Quick Commerce</strong>
          <small>Order everyday essentials from nearby sellers for fast local delivery.</small>
          <b>Browse Quick Commerce <ArrowRight aria-hidden="true" /></b>
        </Link>
        <Link to={shopLandingHref("general")} className="shop-delivery-landing-card shop-entry-card">
          <span className="shop-entry-icon" aria-hidden="true"><Package /></span>
          <strong>RoverMart</strong>
          <small>Explore the full grocery &amp; home catalogue with scheduled delivery dates.</small>
          <b>Explore RoverMart <ArrowRight aria-hidden="true" /></b>
        </Link>
        <Link to={shopLandingHref("farmer")} className="shop-delivery-landing-card shop-entry-card">
          <span className="shop-entry-icon" aria-hidden="true"><Sprout /></span>
          <strong>Farm Direct</strong>
          <small>Buy fresh farm-direct produce sourced directly from approved farmers.</small>
          <b>Shop Farm Direct <ArrowRight aria-hidden="true" /></b>
        </Link>
        <Link to="/offline-shops" className="shop-delivery-landing-card shop-entry-card">
          <span className="shop-entry-icon" aria-hidden="true"><Store /></span>
          <strong>Stores</strong>
          <small>Find approved physical shops near you and choose home delivery or takeaway.</small>
          <b>Explore Stores <ArrowRight aria-hidden="true" /></b>
        </Link>
      </div>
    </section>
  );
}
