import { useEffect,useMemo,useState } from "react";
import { Link,useLocation,useNavigate,useParams } from "react-router-dom";
import { BookOpen, Headphones, House, PackageSearch, Search, Shirt } from "lucide-react";
import type { CatalogCategory,CatalogItem } from "../services/coreCommerceApi";
import { fetchCatalog, currentSession, setShopQuantity, syncGuestCartIntoAccount } from "../lib/guestCart";
import { readModeCart, modeCartPath } from "../lib/modeCart";
import { getGeneralSellerStock, type GeneralSellerStockTotals, type GeneralSellerStock } from "../lib/generalSellerStock";
import { JWT_AUTH_CHANGED_EVENT } from "../lib/jwtAuth";
import { estimatedDelivery } from "../lib/estimatedDelivery";
import { DEALER_CATALOGUE, dealerCategories, dealerCategoryHref, dealerProductHref, bulkMinimum, bulkStockLimit } from "../lib/dealerCatalogue";
import { productDetailHref } from "../lib/productLinks";
import "../styles/marketplace.css";
import "../styles/storefront-cart.css";
import { RewardEarnings } from "../components/RewardEarnings";
import { effectiveRewardPolicy } from "../lib/rewardEstimates";
import { QuickLocationPanel } from "../components/QuickLocationPanel";
import { getQuickAvailability, readQuickLocation, type QuickLocation, type NearbyItem } from "../lib/quickAvailability";
import {
 categoriesForShopMode, categoryRoots, categoryShopHref,
 modeForLocation, shopLandingHref, shopModeLabel, deliveryModeLabel, withShopQuery, type ShopMode,
} from "../lib/shopDelivery";

type PublicProductOffer = {code:string; product_ids:string[];discount_type:string;discount_value:number;minimum_order_amount:number;applicable_to?:string};
function ProductTile({dealer=false,item,category,mode,offer,quantity,onQuantityChange,nearby,generalStock,generalStockLoading,generalStockError}:{dealer?:boolean;item:CatalogItem;category:CatalogCategory;rootName:string;mode:ShopMode;offer?:PublicProductOffer;quantity:number;nearby?: NearbyItem;generalStock?: GeneralSellerStock;generalStockLoading:boolean;generalStockError:string;onQuantityChange:(item:CatalogItem,quantity:number)=>Promise<void>}){
 // Both Farmer Products and General Buy use eligible sellers' available inventory,
 // never the administrator's catalogue stock_quantity.
 const sellerMode=mode==="general" || mode==="farmer";
 const availableStock=sellerMode ? Math.max(0,Math.floor(Number(generalStock?.available_quantity)||0)) :
   Math.max(0,Math.floor(Number(nearby?.available_quantity)||0));
 const stock=dealer?bulkStockLimit(availableStock):availableStock;
 const minimum=dealer?bulkMinimum(item):1;
 const detailHref=dealer?dealerProductHref(item.id):productDetailHref(item.id);
 const sellerNotReady=sellerMode && (generalStockLoading || Boolean(generalStockError));
 const price=Number(mode==="quick" ? (nearby?.price ?? item.price) : (mode==="farmer" ? (generalStock?.minimum_price ?? item.price) : item.price))||0;
 const variablePrice=mode==="farmer" && generalStock?.maximum_price!==undefined && generalStock.maximum_price>price;
 const mrp=dealer?price:Math.max(Number(item.compare_price)||0,Number(item.regular_price)||0,price);
 const discount=mrp>price?Math.round((mrp-price)*100/mrp):0;
 const money=(value:number)=>dealer?value.toLocaleString("en-IN",{maximumFractionDigits:2}):Math.round(value).toLocaleString("en-IN");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const change=async(next:number)=>{if(busy)return;setBusy(true);setError("");
   try{await onQuantityChange(mode === "quick" ? {...item,price,stock_quantity:stock,delivery_type:"instant_delivery"} :
     sellerMode ? {...item,stock_quantity:stock,delivery_type:"one_day_delivery"} : item,next)}catch(e){setError(e instanceof Error?e.message:"Unable to update cart")}
   finally{setBusy(false)}
 };
 return <article className="market-product market-amazon-card" data-product-id={item.id}>
  <Link to={detailHref} className="market-product-photo">
   {item.image_url?<img src={item.image_url} alt={item.name} loading="lazy" onError={e=>{e.currentTarget.style.display="none";e.currentTarget.parentElement?.classList.add("market-fallback")}}/>:null}
   <span className="market-emoji" aria-hidden="true"><PackageSearch /></span>
   {item.is_featured?<span className="market-choice-badge">Featured</span>:null}
   {item.sku?.startsWith("DEMO-")?<small className="market-demo-tag">Demo</small>:null}
  </Link>
  <div className="market-product-content">
   <Link className="market-product-title" to={detailHref}>{item.name}</Link>
   <div className="market-rating-placeholder" aria-label="No customer ratings yet"><span aria-hidden="true">☆☆☆☆☆</span> <small>No ratings yet</small></div>
   {discount>0?<div className="market-deal-line"><span className="market-deal-badge">{discount}% off</span> <span className="market-deal-caption">{item.sale_active?"Limited-time sale":"Special price"}</span></div>:null}
   <div className="market-price-line">{variablePrice&&<span>From </span>}<span className="market-rupee">₹</span><strong>{money(price)}</strong>{dealer&&<small> / {item.unit_label||"unit"}</small>}</div>
   {dealer&&<p className="market-product-stock">Minimum bulk order: <strong>{minimum} units</strong></p>}
   <RewardEarnings policy={effectiveRewardPolicy(category, item)} unitPrice={price} showZeroCp />
   {mrp>price?<div className="market-mrp">M.R.P.: <s>₹{money(mrp)}</s> <span>({discount}% off)</span></div>:null}
   {!dealer&&offer&&<div className="market-product-coupon">Coupon <strong>{offer.code}</strong> · {offer.discount_type==="fixed"?`₹${offer.discount_value}`:`${offer.discount_value}%`} extra off</div>}
   {item.variants?.length ? <div className="rv-card-colors" aria-label="Available product colors">
     {Array.from(new Map(item.variants.filter(v=>v.color).map(v=>[v.color!.toLowerCase(),v])).values()).map(v=><Link key={v.color} to={productDetailHref(item.id, v.id)} title={`${v.color} · from ₹${v.price}`} aria-label={`View ${v.color} color`}><span className="rv-color-dot" style={{backgroundColor:v.color || '#ddd'}} />{v.color}</Link>)}
   </div> : null}
   <p className="market-product-delivery">{mode === "quick" ? "Quick delivery" : mode === "farmer" ? "Farmer estimated delivery" : dealer?"Expected bulk delivery":"Estimated general delivery"} <strong>{mode === "quick" ? `About ${Math.max(1, Number(item.quick_delivery_minutes) || 45)} minutes` : estimatedDelivery(dealer?item.bulk_delivery_days:item.delivery_days)}</strong></p>
   <p className="market-product-stock">{sellerMode ?
     (generalStockError ? "Seller inventory temporarily unavailable" : generalStockLoading ? "Checking seller inventory…" :
       stock>0 ? `${stock} available across ${generalStock?.seller_count||0} seller${generalStock?.seller_count===1?"":"s"}` : "Out of stock across sellers") :
     (stock?`${stock} available at nearest Quick shop` : "Not available near this location")}</p>
   {item.variants?.length ? <Link className="market-tile-add" to={detailHref}>Choose color / size</Link> : quantity>0?<div className="market-tile-qty" aria-label={`Cart quantity for ${item.name}`}><button type="button" aria-label={`Decrease ${item.name}`} disabled={busy} onClick={()=>void change(dealer&&quantity<=minimum?0:quantity-1)}>−</button><strong>{quantity}</strong><button type="button" aria-label={`Increase ${item.name}`} disabled={busy||sellerNotReady||quantity>=stock} onClick={()=>void change(dealer?Math.max(minimum,quantity+1):quantity+1)}>+</button></div>:
    <button type="button" className="market-tile-add" disabled={busy||sellerNotReady||stock<minimum} onClick={()=>void change(minimum)}>{busy?"Adding…":sellerNotReady?"Checking Stock…":stock>=minimum?(dealer?`Add ${minimum} to Cart`:"Add to Cart"):dealer&&stock>0?"Below minimum stock":"Out of Stock"}</button>}
   {quantity>0&&<Link className="market-card-cart-link" to={modeCartPath(mode)}>View Cart · {quantity} in basket →</Link>}
   {error&&<small role="alert" className="market-tile-error">{error}</small>}
   <Link to={detailHref} className="market-card-detail-link">View product details</Link>
  </div>
 </article>
}


/** Both dedicated pages share a tested sidebar/cart implementation. */
export function CategoriesPage({ forcedMode, dealer=false }: { forcedMode?: ShopMode; dealer?: boolean } = {}){
 const {slug}=useParams();const location=useLocation(),navigate=useNavigate();
 const q=new URLSearchParams(location.search).get("q")?.trim().toLowerCase()||"";
 const group=new URLSearchParams(location.search).get("group")?.trim().toLowerCase()||"";
 const [quickLocation,setQuickLocation]=useState<QuickLocation|null>(()=>readQuickLocation());
 const [quickAvailable,setQuickAvailable]=useState<Record<string,NearbyItem>|null>(null);
 const [generalStock,setGeneralStock]=useState<GeneralSellerStockTotals|null>(null);
 const [generalStockLoading,setGeneralStockLoading]=useState(true);
 const [generalStockError,setGeneralStockError]=useState("");
 const [quickLoading,setQuickLoading]=useState(false);
 const [quickError,setQuickError]=useState("");
 const [quickRadius,setQuickRadius]=useState<number|undefined>();
 const [quickNearestDistance,setQuickNearestDistance]=useState<number|null>(null);
 const [offers,setOffers]=useState<PublicProductOffer[]>([]);
 const [cartError,setCartError]=useState("");
 const [categories,setCategories]=useState<CatalogCategory[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[query,setQuery]=useState(q),[viewCount,setViewCount]=useState(24),[,setCartCount]=useState(0);
 const [guestQuantities,setGuestQuantities]=useState<Record<string,number>>({}),[accountQuantities,setAccountQuantities]=useState<Record<string,number>>({});
 const mode=forcedMode || modeForLocation(location.pathname,location.search,categories);
 const landing=dealer?DEALER_CATALOGUE:shopLandingHref(mode);
 const label=dealer?"Bulk Buy":shopModeLabel(mode);
 const deliveryLabel=dealer?"Bulk Delivery · Expected Date":deliveryModeLabel(mode);
 useEffect(()=>{let live=true;fetchCatalog().then(x=>{if(live)setCategories(x)}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Could not load catalogue")}).finally(()=>{if(live)setLoading(false)});return()=>{live=false}},[]);
 useEffect(()=>{const base=(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/,"");fetch(`${base}/react/api/store/product-offers`,{cache:"no-store"}).then(r=>r.ok?r.json() as Promise<{offers?:PublicProductOffer[]}>:{offers:[]}).then(data=>{if(Array.isArray(data.offers))setOffers(data.offers)}).catch(()=>{});},[]);
 useEffect(()=>{setQuery(q);setViewCount(24)},[slug,q,group]);
 useEffect(()=>{let active=true;
  const refresh=async()=>{
    try{const session=await currentSession();if(!active)return;
      if(session.authenticated&&session.user?.role==="user") await syncGuestCartIntoAccount();
      const rows=readModeCart(mode,session.user?.id);
      if(active){
        setAccountQuantities(session.authenticated ? Object.fromEntries(rows.map(x=>[x.itemId,x.quantity])) : {});
        setGuestQuantities(session.authenticated ? {} : Object.fromEntries(rows.map(x=>[x.itemId,x.quantity])));
        setCartCount(rows.reduce((sum,x)=>sum+x.quantity,0));setCartError("");
      }
    }catch(err){if(active){setAccountQuantities({});setGuestQuantities(Object.fromEntries(readModeCart(mode).map(x=>[x.itemId,x.quantity])));setCartError(err instanceof Error ? err.message : "Unable to refresh cart.")}}
  };void refresh();const listener=()=>void refresh();window.addEventListener("cart-updated",listener);window.addEventListener(JWT_AUTH_CHANGED_EVENT,listener);window.addEventListener("storage",listener);
  return()=>{active=false;window.removeEventListener("cart-updated",listener);window.removeEventListener(JWT_AUTH_CHANGED_EVENT,listener);window.removeEventListener("storage",listener)};
 },[mode]);
 // Refresh seller-owned stock after cart changes, on focus, and periodically.
 // Fail closed if the endpoint is unavailable, instead of displaying catalogue quantity.
 useEffect(()=>{
   if(mode!=="general" && mode!=="farmer"){
     setGeneralStock(null);setGeneralStockLoading(false);setGeneralStockError("");return;
   }
   let active=true;
   let requestId=0;
   const reload=()=>{
     const id=++requestId;
     void getGeneralSellerStock().then(items=>{
       if(active && id===requestId){setGeneralStock(items);setGeneralStockError("");}
     }).catch(err=>{
       if(active && id===requestId){setGeneralStock(null);setGeneralStockError(err instanceof Error?err.message:"Unable to check seller inventory");}
     }).finally(()=>{if(active && id===requestId)setGeneralStockLoading(false)});
   };
   setGeneralStock(null);setGeneralStockLoading(true);setGeneralStockError("");reload();
   const timer=window.setInterval(()=>{if(document.visibilityState==="visible") reload();},15000);
   window.addEventListener("focus",reload);
   window.addEventListener("cart-updated",reload);
   return()=>{active=false;window.clearInterval(timer);window.removeEventListener("focus",reload);window.removeEventListener("cart-updated",reload);};
 },[mode]);
 useEffect(()=>{
   if(mode!=="quick" || !quickLocation){setQuickAvailable(null);setQuickNearestDistance(null);setQuickLoading(false);setQuickError("");return;}
   const controller=new AbortController();setQuickLoading(true);setQuickError("");setQuickAvailable(null);setQuickNearestDistance(null);
   getQuickAvailability(quickLocation,controller.signal).then(result=>{
     if(controller.signal.aborted)return;
     setQuickAvailable(result.items);setQuickRadius(result.radius_km);setQuickNearestDistance(result.nearest_distance_km ?? null);
   }).catch(e=>{if(!controller.signal.aborted)setQuickError(e instanceof Error?e.message:"Unable to check nearby stock.");})
     .finally(()=>{if(!controller.signal.aborted)setQuickLoading(false)});
   return()=>controller.abort();
 },[mode,quickLocation?.latitude,quickLocation?.longitude]);
 const changeCart=async(item:CatalogItem,requested:number)=>{
   await setShopQuantity(item, requested, mode);
   // The cart-updated event refreshes both guest and signed-in quantities.
 };
 const visibleCategories=useMemo(()=>{
   const modeRows = dealer?dealerCategories(categories):categoriesForShopMode(categories,mode);
   if(mode !== "quick") return modeRows;
   if(!quickAvailable) return [];
   const stocked = new Set(modeRows.filter(category => (category.items||[]).some(item =>
     item.is_active !== false && quickAvailable[item.id]?.is_available && quickAvailable[item.id].available_quantity>0
   )).map(category=>category.id));
   // Keep parent category links only when at least one descendant has nearby stock.
   let changed=true;
   while(changed){changed=false; for(const c of modeRows){if(c.parent_id && stocked.has(c.id) && !stocked.has(c.parent_id)){stocked.add(c.parent_id);changed=true;}}}
   return modeRows.filter(category => stocked.has(category.id));
 },[categories,mode,quickAvailable,dealer]);
 const chosen=visibleCategories.find(x=>x.slug===slug);
 const roots=categoryRoots(visibleCategories);
 const linkTo=(c:CatalogCategory)=>dealer?dealerCategoryHref(c):categoryShopHref(c,mode);
 const getKids=(id:string)=>visibleCategories.filter(x=>x.parent_id===id);
 const getAncestor=(c:CatalogCategory):CatalogCategory=>{let node=c;const seen=new Set<string>();while(node.parent_id&&!seen.has(node.id)){seen.add(node.id);const parent=visibleCategories.find(x=>x.id===node.parent_id);if(!parent)break;node=parent}return node};
 const activeRoot=chosen?getAncestor(chosen):null;
 const isInTree=(c:CatalogCategory,parent:CatalogCategory):boolean=>{let node=c;const seen=new Set<string>();while(node.parent_id&&!seen.has(node.id)){if(node.parent_id===parent.id)return true;seen.add(node.id);const next=visibleCategories.find(x=>x.id===node.parent_id);if(!next)break;node=next}return false};
 const list=visibleCategories.flatMap(category=>(category.items||[]).filter(item=>item.is_active!==false).map(item=>({item,category,root:getAncestor(category)})));
 const filtered=list.filter(({item,category})=>(mode!=="quick" || !!quickAvailable?.[item.id]?.is_available && (quickAvailable[item.id].available_quantity||0)>0)&&(!chosen||category.id===chosen.id||isInTree(category,chosen))&&(!q||`${item.name} ${category.name} ${item.description||""}`.toLowerCase().includes(q))&&(!group||(item.group_name||"").toLowerCase()===group));
 const availableGroups=[...new Set(list.filter(x=>!chosen||x.category.id===chosen.id||isInTree(x.category,chosen)).map(x=>x.item.group_name?.trim()).filter((x):x is string=>!!x))];
 const rootTitle=chosen?.name||`${label} products from every category`;
 return <div className="market-store market-store-wide">
  <div className="market-search-row"><form role="search" onSubmit={e=>{e.preventDefault();navigate(withShopQuery(landing, { q: query.trim() }))}}><label htmlFor="market-search" className="market-sr-only">Search products</label><input id="market-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={`Search ${label.toLowerCase()} products and categories`}/><button type="submit"><Search aria-hidden="true" />Search</button></form><p>{dealer?"Dealer catalogue · Bulk prices · Scheduled delivery":"Explore collections · Shop at your pace · Sign in at checkout"}</p></div>
  <div className="market-layout"><aside className="market-sidebar" aria-label="Categories and subcategories">
    {dealer?<div className="market-sidebar-modes"><Link className="active" to={landing}>Bulk Buy</Link><Link to={modeCartPath(mode)}>Cart</Link><Link to="/orders">Orders</Link></div>:null}
    <h2>{label} Categories</h2><Link to={landing} className={!chosen?"market-side-selected":""}>All {label} products <span>›</span></Link>
    {roots.map(root=><div key={root.id} className="market-side-branch"><Link to={linkTo(root)} className={`market-side-root ${activeRoot?.id===root.id?"market-side-selected":""}`}>{root.name}<span>›</span></Link>
    {(activeRoot?.id===root.id||!chosen)&&getKids(root.id).map(child=><div className="market-side-child" key={child.id}><Link className={chosen?.id===child.id?"market-side-selected":""} to={linkTo(child)}>{child.name}</Link>{chosen?.id===child.id&&getKids(child.id).map(grand=><Link className="market-side-grand" key={grand.id} to={linkTo(grand)}>{grand.name}</Link>)}</div>)}</div>)}
    {availableGroups.length>0&&<div className="market-side-extra"><h3>Product groups</h3>{availableGroups.map(x=><Link key={x} to={withShopQuery(chosen ? linkTo(chosen) : landing, { group: x })}>{x}</Link>)}</div>}
    <div className="market-side-help">Secure checkout<br/><small>{dealer?"Complete business KYC before checkout.":"Guest cart is saved on this browser until you sign in."}</small></div>
   </aside><main className="market-main">
    {mode==="quick"&&<QuickLocationPanel location={quickLocation} loading={quickLoading} error={quickError} radiusKm={quickRadius} nearestDistanceKm={quickNearestDistance} onLocation={setQuickLocation} />}
    <div className="market-breadcrumb"><Link to={landing}>{label}</Link>{activeRoot&&<> / <Link to={linkTo(activeRoot)}>{activeRoot.name}</Link></>}{chosen&&chosen.id!==activeRoot?.id&&` / ${chosen.name}`}</div>
    {!slug&&!q&&<section className="market-promo"><div className="market-promo-content"><span>{deliveryLabel}</span><h1>{mode==="quick"?"Shop fast. Get it sooner.":mode==="farmer"?"Fresh from farmers.":dealer?"Shop more. Buy in bulk.":"Everything you love."}<br/>{mode==="quick"?"Quick Commerce collection":mode==="farmer"?"Farm Direct":dealer?"Dealer Bulk Buy collection":"RoverMart collection"}</h1><p>{dealer?"Browse eligible bulk products, check minimum quantities and plan your expected delivery.":`Browse ${label.toLowerCase()} categories and products. Add to cart now and sign in at checkout.`}</p><a href="#market-products">Explore products <span>→</span></a></div><div className="market-promo-visual" aria-hidden="true"><span><Shirt /></span><span><Headphones /></span><span><House /></span><span><BookOpen /></span></div></section>}
    <div id="market-products" className="market-section-title"><div><span className="market-service-name">{deliveryLabel}</span><span className="market-kicker">EXPLORE OUR CATALOGUE</span><h1>{q?`Search: ${q}`:rootTitle}</h1><p>{filtered.length} products {chosen?`in ${chosen.name}`:"across our store"}</p></div>{chosen&&<Link className="market-clear-category" to={landing}>Clear category</Link>}</div>
    {cartError && <p role="alert" className="market-error">Cart sync: {cartError} <Link to={modeCartPath(mode)}>Open Cart</Link></p>}
    {(mode==="general"||mode==="farmer")&&generalStockError&&<p role="alert" className="market-error">Unable to verify {mode==="farmer"?"Farm Direct":"RoverMart"} seller inventory: {generalStockError}. Stock cannot be purchased until verification succeeds.</p>}
    {loading?<p className="market-loading">Loading products…</p>:error?<p role="alert" className="market-error">{error}</p>:!filtered.length?<div className="market-empty">{mode==="quick" ? (!quickLocation?"Select a delivery location above to see available Quick Commerce products.":quickLoading?"Checking nearby Stores…":quickError?"Unable to check nearby Stores. Retry the location check above.":"No Quick Commerce products are available at the nearest eligible Store for this location.") : `No products found for ${label}.`} <Link to={landing}>Show all products</Link></div>:<><div className="market-grid">{filtered.slice(0,viewCount).map(({item,root,category})=><ProductTile dealer={dealer} key={item.id} item={item} category={category} mode={mode} rootName={root.name} offer={offers.find(o=>o.applicable_to==="all"||o.applicable_to==="catalogue"||o.product_ids.includes(item.id))} quantity={(guestQuantities[item.id]||0)+(accountQuantities[item.id]||0)} nearby={quickAvailable?.[item.id]} generalStock={generalStock?.[item.id]} generalStockLoading={generalStockLoading || generalStock===null && !generalStockError} generalStockError={generalStockError} onQuantityChange={changeCart}/>)}</div>{filtered.length>viewCount&&<button type="button" className="market-load-more" onClick={()=>setViewCount(v=>v+24)}>Show more products</button>}</>}
   </main></div>
 </div>
}
