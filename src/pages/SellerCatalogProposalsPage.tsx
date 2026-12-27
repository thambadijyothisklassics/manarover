import {useCallback, useEffect, useMemo, useState} from "react";
import {Link, useLocation, useSearchParams} from "react-router-dom";
import {sellerDraftApi, proposalMediaLink, type CatalogProposal, type SellerOwnedCategory} from "../services/sellerCatalogApprovalsApi";
import {indexSellerPendingItems, matchingPendingItems, proposedChangeSummary, proposedCategorySummary} from "../lib/sellerPendingCatalogue";
import "../styles/core-admin.css";
import "../styles/catalog-delivery-admin.css";
import "../styles/seller-admin-catalogue.css";

type Mode = "quick" | "general" | "farmer";
type Scope = "all" | "categories" | "items";
const MODES: {id:Mode; name:string; description:string; icon:string}[] = [
  {id:"quick",name:"Quick Delivery",description:"Express products & categories",icon:"⚡"},
  {id:"general",name:"General Delivery",description:"Expected-date products & categories",icon:"📅"},
  {id:"farmer",name:"Farmer Products",description:"Farm products & categories",icon:"🌾"},
];
const categoryMode = (c:{catalogue_channel?:unknown;delivery_type?:unknown}):Mode =>
  c.catalogue_channel === "farmer" ? "farmer" : c.delivery_type === "instant_delivery" ? "quick" : "general";
const cash = (n:unknown) => `₹${Number(n || 0).toFixed(2)}`;
const string = (v:unknown) => String(v ?? "");
const serial = (c:SellerOwnedCategory) => Number(c.serial_number) > 0 ? Number(c.serial_number) : Number.MAX_SAFE_INTEGER;
const kindLabel = (p:CatalogProposal) => p.kind === "category" ? "Category" : "Product";

export function SellerCatalogProposalsPage() {
  const location = useLocation();
  const [params,setParams] = useSearchParams();
  const [state,setState] = useState<Awaited<ReturnType<typeof sellerDraftApi.list>> | null>(null);
  const [loading,setLoading] = useState(true);
  const [working,setWorking] = useState("");
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [search,setSearch] = useState("");
  const [scope,setScope] = useState<Scope>("all");
  const [start,setStart] = useState("");
  const [end,setEnd] = useState("");
  const [status,setStatus] = useState<"all"|"active"|"inactive">("all");
  const incomingNotice=(location.state as {message?:string}|null)?.message;
  const requestsOnly = location.pathname === "/seller/catalog-proposals";
  const selected:Mode = params.get("delivery") === "quick" ? "quick" : params.get("delivery") === "farmer" ? "farmer" : "general";
  const allowed:Mode[] = (state?.permitted_channels || []).filter((x):x is Mode=>x === "quick" || x === "general" || x === "farmer");
  const permitted = allowed.includes(selected);
  const config = MODES.find(x=>x.id===selected)!;
  const listUrl = (mode:Mode) => `/seller/custom-catalogues?delivery=${mode}`;
  const routeCategory = (categoryId?:string, proposalId?:string) =>
    `/seller/custom-catalogues/categories/${categoryId || "new"}${proposalId ? `?proposal=${encodeURIComponent(proposalId)}&delivery=${selected}` : `?delivery=${selected}`}`;
  const routeItem = (categoryId:string, itemId?:string, proposalId?:string) =>
    `/seller/custom-catalogues/categories/${encodeURIComponent(categoryId)}/items/${itemId || "new"}${proposalId ? `?proposal=${encodeURIComponent(proposalId)}&delivery=${selected}` : `?delivery=${selected}`}`;

  const reload = useCallback(async () => {
    setLoading(true);
    try {setState(await sellerDraftApi.list());setError("");}
    catch(e) {setError(e instanceof Error ? e.message : "Unable to load your catalogue.");}
    finally {setLoading(false);}
  },[]);
  useEffect(()=>{void reload();},[reload]);
  useEffect(()=>{
    if (!state || allowed.includes(selected)) return;
    const next=allowed[0];
    if (next) setParams({delivery:next},{replace:true});
  },[state,selected,allowed.join("|"),setParams]);

  const allCategories = useMemo(() => (state?.custom_catalogue || [])
    .filter(c=>allowed.includes(categoryMode(c)))
    .sort((a,b)=>serial(a)-serial(b)||string(a.name).localeCompare(string(b.name))),[state,allowed.join("|")]);
  const rows = useMemo(()=>allCategories.filter(c=>categoryMode(c)===selected),[allCategories,selected]);
  const proposalRows = useMemo(()=>{
    return (state?.proposals || []).filter(p=>{
      if (p.kind === "category") return categoryMode(p.data)===selected;
      const owner=allCategories.find(c=>c.id===p.category_id);
      return !!owner && categoryMode(owner)===selected;
    }).sort((a,b)=>string(b.created_at).localeCompare(string(a.created_at)));
  },[state,allCategories,selected]);
  // Only the seller's pending submissions, within categories returned by the
  // role-scoped API, can appear here. They are previews, never published items.
  const pendingIndex = useMemo(() => indexSellerPendingItems(allCategories, proposalRows), [allCategories, proposalRows]);
  const pendingItemsFor = (categoryId:string) => pendingIndex.createsByCategory.get(categoryId) || [];
  const pendingChangeFor = (itemId:string) => pendingIndex.changesByItemId.get(itemId);
  const categoryMatchesSearch = (category:SellerOwnedCategory) => [category.name,category.slug,category.description,category.serial_number]
    .some(x=>string(x).toLowerCase().includes(search.trim().toLowerCase()));
  const visibleDraftsFor = (category:SellerOwnedCategory) => matchingPendingItems(
    pendingItemsFor(category.id), search, scope === "categories" || categoryMatchesSearch(category));
  const pendingCategoryCreates = proposalRows.filter(p=>p.status==="pending" && p.kind==="category" && (!p.operation || p.operation==="create"));
  const counts = useMemo(()=>Object.fromEntries(MODES.map(m=>{
    const cats=allCategories.filter(c=>categoryMode(c)===m.id);
    return [m.id,{categories:cats.length,items:cats.reduce((n,c)=>n+(c.items?.length||0),0)}];
  })) as Record<Mode,{categories:number;items:number}>,[allCategories]);
  const summary = useMemo(()=>{
    const items=rows.flatMap(c=>c.items || []);
    const submittedItems=rows.reduce((n,c)=>n+(pendingIndex.createsByCategory.get(c.id)?.length||0),0);
    return {categories:rows.length,activeCategories:rows.filter(c=>c.is_active!==false).length,
      items:items.length,submittedItems,activeItems:items.filter(i=>i.is_active!==false).length,
      pending:proposalRows.filter(p=>p.status==="pending").length};
  },[rows,proposalRows,pendingIndex]);
  const badRange=!!start && !!end && Number(start)>Number(end);
  const filtered = useMemo(()=>rows.flatMap(c=>{
    const n=Number(c.serial_number||0);
    if ((start && n<Number(start)) || (end && n>Number(end))) return [];
    if (status==="active" && c.is_active===false) return [];
    if (status==="inactive" && c.is_active!==false) return [];
    const q=search.trim().toLowerCase();
    if(!q) return [c];
    const matchesCategory=[c.name,c.slug,c.description,c.serial_number].some(x=>string(x).toLowerCase().includes(q));
    const matchingItems=(c.items||[]).filter(i=>[i.name,i.sku,i.slug,i.group_name,i.size].some(x=>string(x).toLowerCase().includes(q)));
    const matchingDrafts = matchingPendingItems(pendingIndex.createsByCategory.get(c.id) || [], q, matchesCategory);
    if (scope==="categories") return matchesCategory ? [c] : [];
    if (scope==="items") return matchingItems.length || matchingDrafts.length ? [{...c,items:matchingItems}] : [];
    return matchesCategory ? [c] : matchingItems.length || matchingDrafts.length ? [{...c,items:matchingItems}] : [];
  }),[rows,search,scope,start,end,status,pendingIndex]);
  const shownItems=filtered.reduce((n,c)=>n+(c.items?.length||0)+visibleDraftsFor(c).length,0);
  const pendingCount=proposalRows.filter(p=>p.status==="pending").length;
  const clearFilters=()=>{setSearch("");setScope("all");setStart("");setEnd("");setStatus("all");};

  async function setLive(kind:"category"|"item",categoryId:string,itemId:string|undefined,active:boolean,name:string){
    if(!state?.csrf_token || working || !permitted) return;
    if(!window.confirm(`${active ? "Make live" : "Deactivate"} ${name} immediately? This action does not require admin approval.`)) return;
    setWorking(`${kind}:${itemId || categoryId}`);setError("");setNotice("");
    try {
      await sellerDraftApi.setStatus({kind,category_id:categoryId,item_id:itemId,is_active:active},state.csrf_token);
      await reload();setNotice(`${name}: ${active ? "activated" : "deactivated"} immediately.`);
    } catch(e){setError(e instanceof Error?e.message:"Unable to change listing status.");}
    finally{setWorking("");}
  }
  async function requestDelete(kind:"category"|"item",categoryId:string,itemId:string|undefined,name:string){
    if(!state?.access || !state.csrf_token || working || !permitted) return;
    if(!window.confirm(`Request removal of ${name}? The listing stays unchanged until admin approval. Previous orders will be preserved.`))return;
    setWorking(`delete:${itemId || categoryId}`);setError("");setNotice("");
    try{
      await sellerDraftApi.change({kind,category_id:categoryId,item_id:itemId,operation:"delete"},state.csrf_token);
      await reload();setNotice(`${name}: deletion submitted for admin approval.`);
    }catch(e){setError(e instanceof Error?e.message:"Unable to submit delete request.");}
    finally{setWorking("");}
  }
  const pendingFor=(kind:"category"|"item",id:string)=>proposalRows.some(p=>p.status==="pending" && p.kind===kind && p.target_id===id);
  const pendingCategoryChangeFor=(categoryId:string)=>proposalRows.find(p=>p.status==="pending" && p.kind==="category" && p.target_id===categoryId);
  // Only offer an approved Edit link after verifying the published record is
  // actually in this seller's server-scoped catalogue. The approval request by
  // itself must not grant editing access to a missing or foreign record.
  const approvedEditHref=(p:CatalogProposal):string|""=>{
    if(p.status!=="approved" || p.operation==="delete" || !p.published_id)return "";
    if(p.kind==="category"){
      const owned=allCategories.find(c=>c.id===p.published_id && c.can_edit);
      return owned ? routeCategory(owned.id) : "";
    }
    const parent=allCategories.find(c=>c.id===p.category_id);
    return parent?.items?.some(i=>string(i.id)===p.published_id && i.can_edit === true) ? routeItem(parent.id,p.published_id) : "";
  };
  const missingApproved=proposalRows.filter(p=>p.status==="approved" &&
    p.operation!=="delete" && !approvedEditHref(p));
  async function withdraw(p:CatalogProposal){
    if(!state?.csrf_token || working || !window.confirm(`Withdraw ${string(p.data.name || p.current_name)}?`))return;
    setWorking(p.id);setError("");
    try {await sellerDraftApi.withdraw(p.id,state.csrf_token);await reload();setNotice("Request withdrawn.");}
    catch(e){setError(e instanceof Error?e.message:"Unable to withdraw request.");}
    finally{setWorking("");}
  }
  if (loading && !state) return <main className="ca-page"><div className="ca-page-container"><div className="ca-loading">Loading your catalogue…</div></div></main>;
  return <main className="ca-page seller-admin-catalogue"><div className="ca-page-container">
    <section className="ca-heading"><div><span className="ca-eyebrow">Seller management · approval required for new listings</span>
      <h1>{requestsOnly ? "My Catalogue Requests" : `${config.name} — Categories & Items`}</h1>
      <p>Only listings created by your seller account appear here. New listings and content edits require admin approval; status changes to your approved listings are immediate.</p></div>
      <div className="ca-actions"><Link className="ca-button secondary" to="/seller/catalog-selection">Shared Catalogue</Link>
        <Link className="ca-button secondary" to={listUrl(selected)}>My Custom Catalogues</Link>
        <Link className="ca-button secondary" to={`/seller/catalog-proposals?delivery=${selected}`}>My Requests{pendingCount?` (${pendingCount})`:""}</Link>
        {!requestsOnly && state?.access && permitted && <Link className="ca-button primary" to={routeCategory()}>Create Category</Link>}
      </div></section>
    <nav className="ca-delivery-switch seller-parity-switch" aria-label="Your authorized catalogue sections">
      {MODES.filter(m=>allowed.includes(m.id)).map(m=><Link key={m.id} to={requestsOnly?`/seller/catalog-proposals?delivery=${m.id}`:listUrl(m.id)}
        className={`ca-delivery-tab ${selected===m.id?"is-selected":""}`} aria-current={selected===m.id?"page":undefined}
        onClick={clearFilters}><span className="ca-delivery-symbol" aria-hidden="true">{m.icon}</span>
        <span className="ca-delivery-tab-label"><strong>{m.name}</strong><small>{m.description}</small></span>
        <span className="ca-delivery-count">{counts[m.id].categories} categories · {counts[m.id].items} items</span></Link>)}
    </nav>
    {state && <p className="seller-parity-role-note">Assigned roles: {state.business_roles?.join(", ") || "None"}. Authorized catalogues: {allowed.map(m=>MODES.find(v=>v.id===m)?.name).join(", ") || "None"}.</p>}
    {!!error && <div className="ca-alert danger" role="alert">{error}</div>}
    {!!(notice||incomingNotice) && <div className="ca-alert success" role="status">{notice||incomingNotice}</div>}
    {(!permitted) && <section className="ca-empty"><h2>Admin role required</h2><p>An administrator must assign a seller role to view this delivery catalogue.</p></section>}
    {permitted && !state?.access && <div className="ca-alert warning">View-only access. Your administrator must enable catalogue changes before you can submit category or item requests.</div>}
    {permitted && !requestsOnly && <>
      <section className="ca-catalog-card seller-parity-search" aria-labelledby="seller-catalogue-search-title">
        <div className="seller-parity-filter-heading"><div><span className="ca-eyebrow">Catalogue search</span><h2 id="seller-catalogue-search-title">Find a category or product</h2><p>Search your approved seller-created catalogue by category, product, SKU, slug, or group.</p></div></div>
        <label className="seller-parity-search-field">Search<input type="search" value={search} placeholder="Category, item, SKU, slug, group…" onChange={e=>setSearch(e.target.value)}/></label>
      </section>
      <section className="ca-stat-grid five seller-parity-stat-grid" aria-label={`${config.name} catalogue summary`}><article><strong>{summary.categories}</strong><span>Total categories</span></article>
        <article><strong>{summary.activeCategories}</strong><span>Active categories</span></article>
        <article><strong>{summary.items}</strong><span>Approved items</span>{summary.submittedItems>0 && <small>{summary.submittedItems} new awaiting approval</small>}</article>
        <article><strong>{summary.activeItems}</strong><span>Active items</span></article>
        <article><strong>{summary.pending}</strong><span>Awaiting approval</span></article></section>
      <section className="ca-catalog-card seller-parity-filters"><div className="seller-parity-filter-heading"><div><span className="ca-eyebrow">Advanced filters</span><h2>Refine catalogue results</h2><p>Narrow the results by content type, category serial range, or publication status. Admin products remain managed separately in Shared Catalogue.</p></div>
        <button type="button" className="ca-button secondary small" onClick={clearFilters}>Clear Filters</button></div>
        <div className="seller-parity-filter-grid">
          <label>Search in<select value={scope} onChange={e=>setScope(e.target.value as Scope)}><option value="all">Categories + Items</option><option value="categories">Categories only</option><option value="items">Items only</option></select></label>
          <label>Start serial<input type="number" min="0" value={start} placeholder="e.g. 10" onChange={e=>setStart(e.target.value)}/></label>
          <label>End serial<input type="number" min="0" value={end} placeholder="e.g. 25" onChange={e=>setEnd(e.target.value)}/></label>
          <label>Category status<select value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="all">All categories</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
        </div>{badRange && <p className="ca-alert danger">Start serial must not exceed end serial.</p>}
        <div className="ca-meta-row"><span>Showing {badRange?0:filtered.length} of {rows.length} categories</span><span>{badRange?0:shownItems} visible item(s)</span></div>
      </section>
      {badRange || (!filtered.length && rows.length) ? <section className="ca-empty"><h2>No matching entries</h2><button type="button" className="ca-button secondary" onClick={clearFilters}>Clear Filters</button></section>
       : !rows.length ? <section className="ca-empty"><h2>No {config.name} categories yet</h2>
          {missingApproved.length ? <p role="alert">{missingApproved.length} approved request(s) cannot be matched to a published seller-owned listing. An administrator should check the approved catalogue records before you submit a duplicate. The repair utility included with this update can diagnose missing records.</p>
          : <p>Create your own category for admin approval. Use Shared Catalogue to select admin-managed products for your shop.</p>}
          <Link className="ca-button primary" to={routeCategory()}>Create First Category</Link></section>
       : <section className="ca-catalog-list">{filtered.map(cat=><article className="ca-catalog-card" key={cat.id}>
        <div className="ca-catalog-header"><div className="ca-catalog-title">
          {cat.image_url?<img className="ca-category-thumb" src={string(cat.image_url)} alt={cat.name}/>:<div className="ca-category-thumb placeholder">{cat.name.charAt(0).toUpperCase()}</div>}
          <div><div className="ca-title-line"><h2>{cat.name}</h2><span className="ca-status success">Approved</span>{cat.is_shared && <span className="ca-mini-tag">Admin category · only your products shown</span>}{pendingFor("category",cat.id)&&<span className="ca-status warning">Change awaiting approval</span>}
            <span className={`ca-status ${cat.is_active!==false?"success":"danger"}`}>{cat.is_active!==false?"Live":"Inactive"}</span></div>
          <p>{cat.description || "No category description added."}</p>
          {pendingCategoryChangeFor(cat.id) && <p className="seller-pending-delta"><span className="ca-status warning">Category update pending</span>
            <small>{proposedCategorySummary(cat,pendingCategoryChangeFor(cat.id)!)}</small></p>}
          <div className="ca-meta-row"><span className="ca-delivery-category-label">{config.name}</span><span>Slug: {string(cat.slug)}</span><span>Serial: #{string(cat.serial_number || "—")}</span><span>{cat.items?.length||0} approved item(s){pendingItemsFor(cat.id).length>0 ? ` · ${pendingItemsFor(cat.id).length} awaiting approval` : ""}</span></div></div>
        </div><div className="ca-actions">{state?.access && cat.can_add_item && <Link className="ca-button success small" to={routeItem(cat.id)}>Add Item</Link>}
        {state?.access && cat.can_edit && <>
          <Link className="ca-button secondary small" to={routeCategory(cat.id,pendingCategoryChangeFor(cat.id)?.operation==="update" ? pendingCategoryChangeFor(cat.id)?.id : undefined)}>
            {pendingCategoryChangeFor(cat.id)?.operation==="update" ? "Edit Pending Category Change" : "Edit Category"}
          </Link>
          <button type="button" className="ca-button danger small" disabled={!!working || pendingFor("category",cat.id)}
            onClick={()=>void requestDelete("category",cat.id,undefined,cat.name)}>Delete Category</button>
        </>}
        {state?.access && cat.is_owned && <button className={`ca-button ${cat.is_active===false?"success":"danger"} small`} type="button" disabled={!!working}
            onClick={()=>void setLive("category",cat.id,undefined,cat.is_active===false,cat.name)}>{cat.is_active===false?"Make Live":"Deactivate"}</button>}</div></div>
        {(cat.items?.length || visibleDraftsFor(cat).length) ? <div className="ca-table-wrap"><table className="ca-table"><thead><tr>
          <th>Item</th><th>SKU</th><th>Size</th><th>Price</th><th>Stock</th><th>Delivery ETA</th><th>Approval</th><th>Status</th><th>Actions</th>
        </tr></thead><tbody>{cat.items.map(item=><tr key={string(item.id)}><td><div className="ca-item-cell">
          {item.image_url?<img className="ca-item-thumb" src={string(item.image_url)} alt={string(item.name)}/>:<div className="ca-item-thumb placeholder">{string(item.name).charAt(0)}</div>}
          <div><strong>{string(item.name)}</strong>{item.is_featured === true && <span className="ca-mini-tag"> Featured</span>}<small>{string(item.group_name)} /{string(item.slug)}</small>
            {pendingChangeFor(string(item.id)) && <div className="seller-pending-delta"><span className="ca-status warning">Proposed update</span><small>{proposedChangeSummary(item, pendingChangeFor(string(item.id))!)}</small></div>}</div></div></td>
          <td>{string(item.sku)||"—"}</td><td>{string(item.size)||"—"} / {string(item.unit_label)||"unit"}</td>
          <td><strong>{cash(item.price)}</strong>{item.compare_price!=null&&Number(item.compare_price)>Number(item.price||0)&&<small><s>{cash(item.compare_price)}</s></small>}</td>
          <td className={Number(item.stock_quantity||0)<=5?"ca-low-stock":""}>{string(item.stock_quantity ?? 0)}</td>
          <td><span className="ca-delivery-eta">{selected==="quick"?`${Number(item.quick_delivery_minutes||60)} min`:`${Number(item.delivery_days||2)} day(s)`}</span></td>
          <td><span className="ca-status success">Approved</span>{pendingFor("item",string(item.id))&&<span className="ca-status warning">Change awaiting approval</span>}</td>
          <td><span className={`ca-status ${item.is_active!==false?"success":"danger"}`}>{item.is_active===false?"Inactive":cat.is_active===false?"Category inactive":"Live"}</span></td>
          <td><div className="ca-actions">{state?.access && item.can_edit === true && <>
            {pendingChangeFor(string(item.id))?.operation === "update" ?
              <Link className="ca-button secondary small" to={routeItem(cat.id,string(item.id),pendingChangeFor(string(item.id))!.id)}>Edit Pending Change</Link> :
              <Link className="ca-button secondary small" to={routeItem(cat.id,string(item.id))}>Edit</Link>}
            <button type="button" className="ca-button danger small" disabled={!!working || pendingFor("item",string(item.id))}
              onClick={()=>void requestDelete("item",cat.id,string(item.id),string(item.name))}>Delete</button></>}
            {state?.access && item.is_owned === true && <button type="button" className={`ca-button ${item.is_active===false?"success":"danger"} small`} disabled={!!working}
              onClick={()=>void setLive("item",cat.id,string(item.id),item.is_active===false,string(item.name))}>{item.is_active===false?"Make Live":"Deactivate"}</button>}</div></td>
        </tr>)}
        {visibleDraftsFor(cat).map(draft=><tr key={`pending-${draft.id}`} id={`pending-${draft.id}`} className="seller-parity-pending-row">
          <td><div className="ca-item-cell">
            {draft.media?.find(m=>m.type==="image") ? <img className="ca-item-thumb" alt={string(draft.data.name||"Proposed item")}
              src={proposalMediaLink(draft.id,draft.media!.find(m=>m.type==="image")!.url)}/> :
              <div className="ca-item-thumb placeholder">{string(draft.data.name||"N").charAt(0).toUpperCase()}</div>}
            <div><strong>{string(draft.data.name||"New product")}</strong><small>New seller item · Not yet published</small></div>
          </div></td>
          <td>Pending SKU</td><td>{string(draft.data.size||"—")} / {string(draft.data.unit_label||"unit")}</td>
          <td><strong>{cash(draft.data.price)}</strong><small>Proposed</small></td>
          <td>{string(draft.data.stock_quantity??0)}</td>
          <td>{selected==="quick"?`${Number(draft.data.quick_delivery_minutes||60)} min`:`${Number(draft.data.delivery_days||2)} day(s)`}</td>
          <td><span className="ca-status warning">Waiting for Admin Approval</span></td>
          <td><span className="ca-status warning">Not Live</span></td>
          <td><div className="ca-actions">
            <Link className="ca-button secondary small" to={routeItem(cat.id,undefined,draft.id)}>Edit Request</Link>
            <button className="ca-button danger small" type="button" disabled={!!working} onClick={()=>void withdraw(draft)}>Withdraw</button>
          </div></td>
        </tr>)}
        </tbody></table></div> : <div className="ca-empty compact"><p>No approved items in this category.</p>{state?.access && cat.can_add_item && <Link className="ca-button primary small" to={routeItem(cat.id)}>Add First Item</Link>}</div>}
      </article>)}</section>}
    </>}
    {state?.access && permitted && pendingCategoryCreates.length>0 && <section className="seller-pending-categories" aria-label="Categories awaiting approval">
      <h2>Submitted categories awaiting approval</h2>
      <p>These are visible only in your seller dashboard until the administrator approves them. Add Item will become available after approval.</p>
      <div className="ca-catalog-list">{pendingCategoryCreates.map(p=><article className="ca-catalog-card seller-parity-draft-category" key={p.id}>
        <div className="ca-catalog-header"><div className="ca-catalog-title">
          <div className="ca-category-thumb placeholder">{string(p.data.name||"N").charAt(0).toUpperCase()}</div>
          <div><div className="ca-title-line"><h3>{string(p.data.name||"New category")}</h3><span className="ca-status warning">Waiting for Admin Approval</span></div>
            <p>{string(p.data.description||"New seller category")}</p><div className="ca-meta-row"><span>{config.name}</span><span>Not visible to customers</span></div></div>
        </div><div className="ca-actions"><Link className="ca-button secondary small" to={routeCategory(undefined,p.id)}>Edit Request</Link>
          <button className="ca-button danger small" type="button" disabled={!!working} onClick={()=>void withdraw(p)}>Withdraw</button></div></div>
      </article>)}</div>
    </section>}
    {state?.access && permitted && <section className="ca-catalog-card seller-parity-requests" id="pending-requests">
      <div className="seller-parity-filter-heading"><div><span className="ca-eyebrow">Approval queue</span><h2>My Requests · {config.name}</h2>
      <p>New listings, content edits and deletions require admin approval. Active/Inactive changes to your own approved listings take effect immediately.</p></div></div>
      {proposalRows.length ? <div className="ca-table-wrap"><table className="ca-table"><thead><tr><th>Category / Product</th><th>Request</th><th>Submitted</th><th>Approval status</th><th>Action</th></tr></thead><tbody>
        {proposalRows.map(p=><tr key={p.id}><td><strong>{string(p.data.name || p.current_name || "Unnamed")}</strong></td>
        <td>{kindLabel(p)} · {p.operation === "update" ? "Change" : p.operation === "delete" ? "Deactivate" : "New"}</td>
        <td>{p.created_at ? new Date(p.created_at).toLocaleString("en-IN") : "—"}</td>
        <td><span className={`ca-status ${p.status==="approved"?"success":p.status==="pending"?"warning":"danger"}`}>{p.status==="pending"?"Waiting for admin approval":p.status}</span>{p.reason && <small>{p.reason}</small>}</td>
        <td><div className="ca-actions">{p.status==="pending" && p.operation!=="delete" && <Link className="ca-button secondary small" to={p.kind==="category"?routeCategory(p.operation==="update"?p.target_id:undefined,p.id):routeItem(string(p.category_id),p.operation==="update"?p.target_id:undefined,p.id)}>Edit Request</Link>}
          {approvedEditHref(p) && <Link className="ca-button secondary small" to={approvedEditHref(p)}>{p.kind==="category"?"Edit Category":"Edit Product"}</Link>}
          {p.status==="approved" && p.operation!=="delete" && !approvedEditHref(p) &&
            <small className="seller-parity-missing-record" role="status">Approved request does not link to an editable owned listing. Ask admin to check ownership or published status.</small>}
          {p.status==="pending" && <button className="ca-button danger small" type="button" disabled={!!working} onClick={()=>void withdraw(p)}>Withdraw</button>}</div></td>
        </tr>)}</tbody></table></div> : <div className="ca-empty compact">No new-listing requests for {config.name}.</div>}
    </section>}
  </div></main>;
}
export default SellerCatalogProposalsPage;
