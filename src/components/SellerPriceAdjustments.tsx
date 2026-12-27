import { useCallback, useEffect, useState } from "react";
import "../styles/seller-price-adjustments.css";

type Policy = {enabled: boolean; minimum: number; maximum: number};
type Product = {item_id: string; pricing_scope?: "quick" | "farmer"; name: string; size?: string; category_name?: string; available_quantity?: number; is_available?: boolean; admin_price: number; price_adjustment: number; price: number};
type Payload = {success: boolean; policy: Policy; products: Product[]; csrf_token: string; message?: string};
const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const rupees = (n: number) => n.toLocaleString("en-IN", {style:"currency",currency:"INR"});
async function call(path: string, body?: object, token?: string): Promise<Payload> {
  const res = await fetch(base + path, {credentials:"include",cache:"no-store",method:body ? "POST" : "GET",headers:{Accept:"application/json", ...(body ? {"Content-Type":"application/json","X-CSRF-Token":token || ""} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  const data = await res.json().catch(()=>({})) as Payload;
  if (!res.ok || !data.success) throw Error(data.message || `Price settings failed (${res.status}).`);
  return data;
}
const errText = (e: unknown) => e instanceof Error ? e.message : "Unable to save price settings.";
export function SellerPriceAdjustments({sellerId, focusedItem, scope}: {sellerId?: string; focusedItem?: {id:string; revision:number}; scope?: "quick" | "farmer"}) {
  const admin = sellerId !== undefined;
  const path = admin ? `/react/api/admin/seller-price-adjustments/${encodeURIComponent(sellerId)}` : "/react/api/seller/price-adjustments";
  const [data, setData] = useState<Payload|null>(null);
  const [enabled,setEnabled] = useState(false), [minimum,setMinimum] = useState("-50"), [maximum,setMaximum] = useState("50");
  const [search,setSearch] = useState("");
  useEffect(()=>{if(focusedItem)setSearch(focusedItem.id);},[focusedItem]);
  const [draft,setDraft] = useState<Record<string,string>>({}), [busy,setBusy] = useState(false), [message,setMessage] = useState(""), [error,setError] = useState(false);
  const apply = (p:Payload) => {setData(p);setEnabled(p.policy.enabled);setMinimum(String(p.policy.minimum));setMaximum(String(p.policy.maximum));setDraft(Object.fromEntries(p.products.map(x=>[x.item_id,String(x.price_adjustment)])));};
  const load = useCallback(async () => {setBusy(true);setMessage("");setError(false);try{apply(await call(path));}catch(e){setError(true);setMessage(errText(e));}finally{setBusy(false);}},[path]);
  useEffect(()=>{setData(null);void load();},[load]);
  async function save(body:object){if(!data||busy)return;setBusy(true);setMessage("");setError(false);try{const next=await call(path,body,data.csrf_token);apply(next);if("item_id" in body){setDraft(Object.fromEntries(next.products.map(p=>[p.item_id,p.item_id===body.item_id||draft[p.item_id]===String(data.products.find(x=>x.item_id===p.item_id)?.price_adjustment)?String(p.price_adjustment):draft[p.item_id]??String(p.price_adjustment)])));}setMessage("item_id" in body?"Product selling price saved.":"Seller price permission saved.");}catch(e){setError(true);setMessage(errText(e));}finally{setBusy(false);}}
  function savePolicy(){if(minimum.trim()===""||maximum.trim()===""||!Number.isFinite(Number(minimum))||!Number.isFinite(Number(maximum))||Number(minimum)>0||Number(maximum)<0){setError(true);setMessage("Enter a minimum at or below zero and maximum at or above zero.");return;}void save({enabled,minimum,maximum});}
  const visibleProducts = (data?.products || []).filter(p => !scope || p.pricing_scope === scope);
  return <section id={admin?"seller-product-pricing":undefined} className="spa-panel" aria-label={admin?"Seller inventory and product pricing":"Custom product pricing"}>
    <header className="spa-header"><div><h2>{admin?"Seller inventory & custom product pricing":"Custom product selling prices"}</h2><p>{admin?"Set this seller’s permission and adjustment range, then edit selling prices for their active selected inventory, including shared Quick Commerce and Farm Direct. RoverMart always uses catalogue prices.":"Your adjustments apply to your selected Quick Commerce or Farm Direct only. RoverMart and the admin catalogue remain unchanged."}</p></div><button type="button" onClick={()=>void load()} disabled={busy}>Refresh</button></header>
    {message && <p role={error?"alert":"status"} className={error?"spa-error":"spa-success"}>{message}</p>}
    {!data ? <p>{busy?"Loading price settings…":"Price settings unavailable. Refresh to retry."}</p> : admin ? <>
      <label className="spa-check"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)} disabled={busy}/> Allow seller to customize Quick Commerce / Farm Direct prices</label>
      <div className="spa-fields"><label>Minimum adjustment (₹)<input type="number" step="0.01" max="0" value={minimum} onChange={e=>setMinimum(e.target.value)} disabled={busy}/></label><label>Maximum adjustment (₹)<input type="number" step="0.01" min="0" value={maximum} onChange={e=>setMaximum(e.target.value)} disabled={busy}/></label><button type="button" disabled={busy} onClick={savePolicy}>Save permission</button></div>
      <p>Disabling permission clears existing adjustments. Reducing the range resets adjustments outside the new range to zero.</p>
    </> : <p className="spa-status">{data.policy.enabled?`Allowed adjustment: ${rupees(data.policy.minimum)} to ${rupees(data.policy.maximum)} per unit.`:admin?"Custom pricing is disabled. Enable permission before editing product prices.":"Custom pricing is disabled by your administrator. Products use the catalogue price."}</p>}
    {data && (admin || data.policy.enabled) && <>
      {admin&&<p className="spa-status">{data.policy.enabled?`Current allowed adjustment: ${rupees(data.policy.minimum)} to ${rupees(data.policy.maximum)} per unit. Admin and seller can both edit within this range.`:"Enable and save custom pricing permission to edit prices."} The last saved adjustment applies to this seller only.</p>}
      <label className="spa-search">Find product <input type="search" placeholder="Search product or category" value={search} onChange={e=>setSearch(e.target.value)}/>{search&&<button type="button" onClick={()=>setSearch("")}>Clear filter</button>}</label>
      <div className="spa-table-wrap"><table><thead><tr><th>Product</th>{admin&&<th>Available stock</th>}<th>Catalogue price</th><th>Adjustment (₹)</th><th>Selling price</th><th>Action</th></tr></thead><tbody>{visibleProducts.filter(p=>`${p.name} ${p.category_name||""} ${p.size||""} ${p.item_id}`.toLowerCase().includes(search.trim().toLowerCase())).map(p=>{
        const value=draft[p.item_id]??"0", n=Number(value), valid=value.trim()!==""&&Number.isFinite(n)&&Math.abs(n*100-Math.round(n*100))<0.00001&&n>=data.policy.minimum&&n<=data.policy.maximum&&(n===0||Math.round((p.admin_price+n)*100)>=1);
        const canEdit=data.policy.enabled&&!busy;
        return <tr key={p.item_id}><td><strong>{p.name}</strong>{p.size&&<small> · {p.size}</small>}{p.category_name&&<small style={{display:"block"}}>{p.category_name}</small>}<small style={{display:"block"}}>{p.pricing_scope==="farmer"?"Farm Direct":"Quick Commerce"}</small></td>
          {admin&&<td>{p.available_quantity??"—"}{p.is_available===false&&<small style={{display:"block"}}>Selling off</small>}</td>}
          <td>{rupees(p.admin_price)}</td><td><input aria-label={`Adjustment for ${p.name}`} type="number" step="0.01" min={data.policy.minimum} max={data.policy.maximum} value={value} onChange={e=>setDraft(d=>({...d,[p.item_id]:e.target.value}))} disabled={!canEdit}/></td>
          <td>{!data.policy.enabled?rupees(p.price):valid?rupees(p.admin_price+n):"Invalid amount"}</td>
          <td><button type="button" disabled={!canEdit||!valid||n===p.price_adjustment} onClick={()=>void save({item_id:p.item_id,adjustment:value})}>Save price</button>{p.price_adjustment!==0&&<button type="button" className="spa-reset" disabled={!canEdit} onClick={()=>void save({item_id:p.item_id,adjustment:0})}>Reset</button>}</td></tr>;
      })}</tbody></table>{!visibleProducts.length?<p>No eligible Quick Commerce or Farm Direct selected. RoverMart products cannot be adjusted.</p>:!visibleProducts.some(p=>`${p.name} ${p.category_name||""} ${p.size||""} ${p.item_id}`.toLowerCase().includes(search.trim().toLowerCase()))?<p>No matching active selected products. Only active selected Quick Commerce or Farm Direct can receive a seller adjustment.</p>:null}</div>
    </>}

  </section>;
}
