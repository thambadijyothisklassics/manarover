import { RewardPolicyFields } from "../components/RewardPolicyFields";
import {type FormEvent,useEffect,useMemo,useState} from "react";
import {Link,useLocation,useNavigate,useParams} from "react-router-dom";
import {sellerDraftApi,type SellerOwnedCategory} from "../services/sellerCatalogApprovalsApi";
import "../styles/core-admin.css";
import "../styles/seller-admin-catalogue.css";

type Mode="quick"|"general"|"farmer";
const modeOf=(c:SellerOwnedCategory):Mode=>c.catalogue_channel==="farmer"?"farmer":c.delivery_type==="instant_delivery"?"quick":"general";
const stringify=(v:unknown)=>String(v??"");
const initial={bonus_eligible:null as boolean|null,bonus_commission_percent:"",bonus_fixed_rupees:"",cp_points:"",name:"",description:"",price:"",compare_price:"",stock_quantity:"0",delivery_days:"2",quick_delivery_minutes:"60",
  delivery_extra_fee:"0",delivery_size:"small",delivery_fee_mode:"inherit",brand:"",group_name:"",size:"",unit_label:"unit",
  highlights:"",specifications:"",warranty:"",return_days:"0",sort_order:"0",is_featured:false,is_active:true};
type Fields=typeof initial;
const fromRecord=(r:Record<string,unknown>):Fields=>({
  ...initial,bonus_eligible:r.bonus_eligible==null?null:r.bonus_eligible===true,
  bonus_commission_percent:r.bonus_commission_percent==null?"":stringify(r.bonus_commission_percent),
  bonus_fixed_rupees:r.bonus_fixed_rupees==null?"":stringify(r.bonus_fixed_rupees),
  cp_points:r.cp_points==null?"":stringify(r.cp_points),name:stringify(r.name),description:stringify(r.description),price:stringify(r.price),
  compare_price:r.compare_price==null?"":stringify(r.compare_price),stock_quantity:stringify(r.stock_quantity??0),
  delivery_days:stringify(r.delivery_days??2),quick_delivery_minutes:stringify(r.quick_delivery_minutes??60),
  delivery_extra_fee:stringify(r.delivery_extra_fee??0),delivery_size:stringify(r.delivery_size||"small"),
  delivery_fee_mode:stringify(r.delivery_fee_mode||"inherit"),brand:stringify(r.brand),group_name:stringify(r.group_name),
  size:stringify(r.size),unit_label:stringify(r.unit_label||"unit"),highlights:stringify(r.highlights),
  specifications:stringify(r.specifications),warranty:stringify(r.warranty),return_days:stringify(r.return_days??0),
  sort_order:stringify(r.sort_order??0),is_featured:r.is_featured===true,is_active:r.is_active===true,
});

/** Seller equivalent of the admin's product editor, with initial creation behind admin review. */
export function SellerItemFormPage(){
  const {categoryId="",itemId}=useParams();
  const loc=useLocation(),navigate=useNavigate();
  const params=new URLSearchParams(loc.search),draftId=params.get("proposal")||"";
  const [category,setCategory]=useState<SellerOwnedCategory|null>(null);
  const [current,setCurrent]=useState<Record<string,unknown>|null>(null);
  const [form,setForm]=useState<Fields>(initial);
  const [files,setFiles]=useState<File[]>([]);
  const [keepMedia,setKeepMedia]=useState<string[]>([]);
  const [csrf,setCsrf]=useState("");
  const [permitted,setPermitted]=useState(false);
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
  const [error,setError]=useState("");
  // If file upload fails after the proposal was created, retry by updating
  // that pending proposal rather than submitting an accidental duplicate.
  const [savedProposalId,setSavedProposalId]=useState("");
  const approvedEdit=Boolean(itemId);
  const mode:Mode=category?modeOf(category):(params.get("delivery")==="quick"?"quick":params.get("delivery")==="farmer"?"farmer":"general");
  const back=`/seller/custom-catalogues?delivery=${mode}`;
  const change=<K extends keyof Fields>(field:K,value:Fields[K])=>setForm(old=>({...old,[field]:value}));
  useEffect(()=>{
    setSavedProposalId("");
    let live=true;setLoading(true);setError("");
    sellerDraftApi.list().then(data=>{
      if(!live)return;
      const cat=data.custom_catalogue.find(c=>c.id===categoryId);
      const allowed=(data.permitted_channels||[]).includes(cat?modeOf(cat):"none");
      if(!cat||!allowed||(!cat.can_add_item&&!itemId))throw new Error("Choose an approved category in your permitted catalogue. Categories awaiting admin approval cannot contain products yet.");
      setCategory(cat);setCsrf(data.csrf_token);setPermitted(data.access&&allowed);
      if(draftId){
        const pending=data.proposals.find(p=>p.id===draftId&&p.kind==="item"&&p.status==="pending"&&p.category_id===categoryId);
        if(!pending)throw new Error("Pending request was not found.");
        setForm(fromRecord(pending.data));
        if(itemId){
          const item=cat.items.find(x=>stringify(x.id)===itemId);
          if(!item||item.can_edit!==true)throw new Error("You cannot edit this product.");
          setCurrent(item);
          setKeepMedia(Array.isArray(item.media) ? item.media.filter((m:any)=>m && typeof m.url==="string").map((m:any)=>m.url) : []);
        }
      }else if(itemId){
        const item=cat.items.find(x=>stringify(x.id)===itemId);
        if(!item||item.can_edit!==true)throw new Error("You cannot edit this product.");
        setCurrent(item);setForm(fromRecord(item));
        setKeepMedia(Array.isArray(item.media) ? item.media.filter((m:any)=>m && typeof m.url==="string").map((m:any)=>m.url) : []);
      }else setForm({...initial,delivery_size:stringify(cat.default_parcel_size||"small")});
    }).catch(e=>{if(live)setError(e instanceof Error?e.message:"Unable to load product editor.");})
      .finally(()=>{if(live)setLoading(false);});
    return()=>{live=false};
  },[categoryId,itemId,draftId]);
  const preview=useMemo(()=>files.filter(f=>f.type.startsWith("image/")).map(f=>({name:f.name,blob:URL.createObjectURL(f)})),[files]);
  useEffect(()=>()=>{for(const item of preview)URL.revokeObjectURL(item.blob);},[preview]);
  async function submit(event:FormEvent){
    event.preventDefault();
    if(!permitted||!csrf||saving||!category)return;
    const price=Number(form.price),compare=form.compare_price.trim()?Number(form.compare_price):null;
    if(!form.name.trim()||!Number.isFinite(price)||price<0||(compare!=null&&(!Number.isFinite(compare)||compare<price))){
      setError("Enter a name, valid selling price and original price not less than the selling price.");return;
    }
    if(files.length>12||files.some(f=>f.size<=0||f.size>50*1024*1024)){
      setError("Choose no more than 12 nonempty files, each under 50 MB.");return;
    }
    const data:Record<string,unknown>={bonus_eligible:form.bonus_eligible,
      bonus_commission_percent:form.bonus_commission_percent===""?null:Number(form.bonus_commission_percent),
      bonus_fixed_rupees:form.bonus_fixed_rupees===""?null:Number(form.bonus_fixed_rupees),
      cp_points:form.cp_points===""?null:Number(form.cp_points),name:form.name.trim(),description:form.description,price,compare_price:compare,
      stock_quantity:Number(form.stock_quantity),delivery_days:Number(form.delivery_days),
      quick_delivery_minutes:Number(form.quick_delivery_minutes),delivery_extra_fee:Number(form.delivery_extra_fee),
      delivery_size:form.delivery_size,delivery_fee_mode:form.delivery_fee_mode,brand:form.brand,group_name:form.group_name,
      size:form.size,unit_label:form.unit_label,highlights:form.highlights,specifications:form.specifications,warranty:form.warranty,
      return_days:Number(form.return_days),sort_order:Number(form.sort_order),is_featured:form.is_featured,
      is_active:approvedEdit?Boolean(current?.is_active):true,delivery_type:category.delivery_type,
      ...(approvedEdit ? {keep_media:keepMedia} : {})};
    setSaving(true);setError("");
    try{
      const effectiveDraftId = draftId || savedProposalId;
      const result = effectiveDraftId ? await sellerDraftApi.edit(effectiveDraftId,data,csrf)
        : itemId ? await sellerDraftApi.change({kind:"item",operation:"update",category_id:categoryId,item_id:itemId,data},csrf)
        : await sellerDraftApi.create({kind:"item",category_id:categoryId,...data},csrf);
      setSavedProposalId(result.proposal.id);
      if(files.length){
        try { await sellerDraftApi.upload(result.proposal.id,files,csrf); }
        catch(e){
          setError(`Your product request was saved (request ${result.proposal.id}), but the file upload failed: ${e instanceof Error?e.message:"Upload failed."} Retry Save to attach the files to the same request, or open My Requests.`);
          return;
        }
      }
      navigate(`/seller/custom-catalogues?delivery=${mode}&pending=${encodeURIComponent(result.proposal.id)}#pending-${encodeURIComponent(result.proposal.id)}`,
        {state:{message:"Product request submitted. It appears beneath its category as Waiting for Admin Approval; customers still see the previously approved listing."}});
    }catch(e){setError(e instanceof Error ? e.message : "Unable to save product. Please review the selected category.");}
    finally{setSaving(false);}
  }
  const media=Array.isArray(current?.media)?current.media as Array<Record<string,unknown>>:[];
  const cover=stringify(current?.image_url);
  const savedMedia=cover && !media.some(item=>item.url===cover) ? [{name:"Main product photo",url:cover},...media] : media;
  if(loading)return <main className="ca-page"><div className="ca-page-container"><div className="ca-loading">Loading seller product form…</div></div></main>;
  return <main className="ca-page seller-admin-catalogue"><div className="ca-page-container"><section className="ca-form-shell">
    <form className="ca-form-card seller-parity-form" onSubmit={submit} encType="multipart/form-data">
      <div className="ca-section-heading"><div><span className="ca-eyebrow">{category?.name||"Seller catalogue"}</span>
        <h1>{approvedEdit?"Edit Product":draftId?"Edit Pending Product":"Add Product"}</h1>
        <p>Add product details, prices, stock, delivery timeline, photos and documents just like the admin product form.</p></div>
        <Link className="ca-button secondary small" to={back}>Cancel</Link></div>
      <RewardPolicyFields item value={form} onChange={(key,value)=>setForm(current=>({...current,[key]:value}))} />
      <div className="seller-parity-role-note">Product content, pricing, media and deletion require approval. Use Make Live/Deactivate in My Custom Catalogues for immediate status changes.</div>
      {category?.is_shared === true && <div className="ca-alert warning" role="status">This is an admin-managed category. You may submit your own new products here, but cannot edit its shared admin products or category details.</div>}
      {!permitted&&<div className="ca-alert danger">Admin must enable catalogue creation and assign the corresponding seller role.</div>}
      {error&&<div className="ca-alert danger" role="alert">{error}</div>}
      <div className="ca-two-column seller-parity-fields"><label>Product name<input required maxLength={140} value={form.name} onChange={e=>change("name",e.target.value)}/></label>
        <label>Category (admin approved)<input readOnly value={category?.name||""}/></label></div>
      <label>Description<textarea rows={4} value={form.description} onChange={e=>change("description",e.target.value)}/></label>
      <section className="seller-parity-product-section"><h2>Pricing & Stock</h2><div className="seller-parity-three-col">
        <label>Selling price (₹)<input required min="0" type="number" step="0.01" value={form.price} onChange={e=>change("price",e.target.value)}/></label>
        <label>Original price (₹)<input type="number" min="0" step="0.01" value={form.compare_price} onChange={e=>change("compare_price",e.target.value)}/></label>
        <label>Stock quantity<input type="number" min="0" step="1" value={form.stock_quantity} onChange={e=>change("stock_quantity",e.target.value)}/></label>
      </div></section>
      <section className="seller-parity-product-section"><h2>Delivery & Package Settings</h2><div className="ca-two-column seller-parity-fields">
        <label>{mode==="quick"?"Quick Delivery (minutes)":"Expected delivery timeline (days)"}
          <input required type="number" min={mode==="quick"?5:1} max={mode==="quick"?1440:3650} step={1}
            value={mode==="quick"?form.quick_delivery_minutes:form.delivery_days}
            onChange={e=>change(mode==="quick"?"quick_delivery_minutes":"delivery_days",e.target.value)}/>
          <small>Shown to customers on product details and at checkout.</small></label>
        <label>Product parcel size<select value={form.delivery_size} onChange={e=>change("delivery_size",e.target.value)}>
          <option value="small">Small</option><option value="medium">Medium</option><option value="large">Large / bulky</option></select></label>
        <label>Extra delivery fee (₹ per unit)<input type="number" min="0" step="0.01" value={form.delivery_extra_fee} onChange={e=>change("delivery_extra_fee",e.target.value)}/></label>
        <label>Fee precedence<select value={form.delivery_fee_mode} onChange={e=>change("delivery_fee_mode",e.target.value)}><option value="inherit">Inherit category fee</option><option value="override">Use product-specific fee</option></select></label>
      </div></section>
      <section className="seller-parity-product-section"><h2>Product details & specifications</h2><div className="ca-two-column seller-parity-fields">
        <label>Brand / manufacturer<input value={form.brand} onChange={e=>change("brand",e.target.value)}/></label>
        <label>Return window (days, 0 = not offered)<input type="number" min="0" max="365" value={form.return_days} onChange={e=>change("return_days",e.target.value)}/></label>
        <label>Product group<input value={form.group_name} onChange={e=>change("group_name",e.target.value)}/></label>
        <label>Size / variant label<input value={form.size} onChange={e=>change("size",e.target.value)}/></label>
        <label>Unit label<select value={form.unit_label} onChange={e=>change("unit_label",e.target.value)}>
          {["unit","piece","pair","set","pack","box","kg","g","litre","ml","bottle","cup"].map(u=><option key={u} value={u}>{u}</option>)}</select></label>
        <label>Sort order<input type="number" min="0" step="1" value={form.sort_order} onChange={e=>change("sort_order",e.target.value)}/></label>
      </div><label>About this item — one feature per line<textarea rows={4} value={form.highlights} onChange={e=>change("highlights",e.target.value)}/></label>
        <label>Technical specifications — Key: Value per line<textarea rows={4} value={form.specifications} onChange={e=>change("specifications",e.target.value)}/></label>
        <label>Warranty / support<textarea rows={3} value={form.warranty} onChange={e=>change("warranty",e.target.value)}/></label></section>
      <section className="seller-parity-product-section"><h2>Product gallery, videos and documents</h2>
        <p>Upload multiple photos, videos and files to OneDrive. New-listing files remain private until admin approval.</p>
        <input type="file" multiple accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
          onChange={e=>setFiles(Array.from(e.target.files||[]))}/>
        {!!files.length&&<div className="seller-parity-media-list"><strong>{files.length} new file(s)</strong>{files.map((f,i)=><span key={`${f.name}-${i}`}>{f.name}</span>)}
          {preview.map(p=><img key={p.blob} src={p.blob} alt={p.name} loading="lazy"/>)}</div>}
        {!!savedMedia.length&&<div className="seller-parity-media-list"><strong>Existing saved media</strong>
          {savedMedia.map((f,i)=><div key={i} className="seller-parity-saved-media">
            <a href={stringify(f.url)} target="_blank" rel="noopener noreferrer">{stringify(f.name||f.type||"Attachment")}</a>
            {approvedEdit && <label><input type="checkbox" checked={keepMedia.includes(stringify(f.url))}
              onChange={e=>setKeepMedia(prev=>e.target.checked?[...prev,stringify(f.url)]:prev.filter(x=>x!==stringify(f.url)))} /> Keep this file after approval</label>}
          </div>)}</div>}
      </section>
      <div className="seller-parity-options"><label className="ca-checkbox-card"><input type="checkbox" checked={form.is_featured} onChange={e=>change("is_featured",e.target.checked)}/><span><strong>Featured product</strong></span></label>
        <label className="ca-checkbox-card"><input type="checkbox" checked={form.is_active} disabled onChange={e=>change("is_active",e.target.checked)}/>
          <span><strong>Active item</strong><small>Use Make Live / Deactivate in the catalogue. This form submits content changes for review.</small></span></label></div>
      <div className="ca-actions end"><Link to={back} className="ca-button secondary">Cancel</Link>
        <button type="submit" className="ca-button primary" disabled={!permitted||saving||!form.name.trim()||!form.price.trim()}>
          {saving?"Saving…":approvedEdit?"Submit Changes for Approval":draftId?"Update Pending Request":"Submit for Admin Approval"}</button></div>
    </form></section></div></main>;
}
export default SellerItemFormPage;
