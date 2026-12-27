import { useCallback, useEffect, useRef, useState } from "react";
import "../styles/order-cancellation.css";

export type CancellationSummary = {
  id: string; return_collection_tasks?: {booking_id:string;seller_name:string;status:string;collector?:string;scheduled_at?:string}[]; case_type?: string; return_status?: string; request_status: string; reason_code: string; refund_status: string;
  requested_at?: string; updated_at?: string; refund_amount_paise?: number | null;
  request_note?: string; decision_note?: string; refund_reference?: string; refund_note?: string;
  damaged_items?: { index: number; name: string; quantity: number }[];
  events?: { action: string; at: string }[];
  proofs?: {id:string;name:string;mime:string;size:number;role:string;at:string}[];
};
export function latestCancellation(...values: (CancellationSummary | null | undefined)[]): CancellationSummary | undefined {
  return values.filter((v): v is CancellationSummary => !!v).reduce<CancellationSummary | undefined>((best, v) => {
    if (!best) return v;
    const a=Date.parse(best.updated_at || best.requested_at || "") || 0, b=Date.parse(v.updated_at || v.requested_at || "") || 0;
    if (best.id===v.id) {
      if (best.refund_status==="refunded") return best;
      if (v.refund_status==="refunded") return v;
      if (best.request_status==="approved" && v.request_status==="requested") return best;
      if (v.request_status==="approved" && best.request_status==="requested") return v;
    }
    if (a!==b) return b>a?v:best;
    return v;
  },undefined);
}
export type CaseView = { order_id: string; order_number?: string; status?: string; payment_status?: string;
  booking_id?: string; case?: CancellationSummary | null; items?: {name?: string; quantity?: number}[];
  post_delivery?: boolean; settlement_statuses?: string[]; can_cancel?: boolean; requires_stock_reconciliation?: boolean; blocked_reason?: string; csrf_token?: string; };
type Role = "seller" | "admin" | "customer";
const API = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "") + "/react/api/order-cancellations";
const clean = (s: unknown) => String(s || "").toLowerCase().replace(/ /g,"_");
const pretty = (s: unknown) => String(s || "").replace(/_/g," ").replace(/^./, c => c.toUpperCase());
const CANCELLED = new Set(["cancelled","canceled","rejected"]);
const DELIVERED = new Set(["delivered","completed","collected","fulfilled"]);
const closed = (s: unknown) => CANCELLED.has(clean(s)) || DELIVERED.has(clean(s)) || ["replaced","expired","failed","refunded"].includes(clean(s));
const requestText: Record<string,string> = {requested:"Cancellation requested", approved:"Cancellation approved", rejected:"Cancellation request rejected"};
const refundText: Record<string,string> = {not_assessed:"Refund not yet assessed",not_required:"No refund required",pending:"Refund pending",processing:"Refund processing",failed:"Refund failed — admin review",refunded:"Refunded"};
function tone(status: string) { return ["cancelled","canceled","rejected","failed","approved","damaged_item","requested"].includes(status) ? "red" : ["delivered","completed","collected","refunded","not_required"].includes(status) ? "green" : status === "processing" ? "blue" : "amber"; }
function date(value?: string) { if (!value) return ""; const d = new Date(value); return Number.isNaN(+d) ? "" : d.toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}); }
function money(paise: number) { return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(paise/100); }
async function api<T>(path: string, body?: Record<string, unknown>, csrf?: string): Promise<T> {
  const r = await fetch(API + path, {credentials:"include",cache:"no-store", method: body ? "POST" : "GET", headers:{Accept:"application/json",...(body ? {"Content-Type":"application/json","X-CSRF-Token":csrf || ""} : {})}, ...(body ? {body:JSON.stringify(body)} : {})});
  const data = await r.json().catch(()=>({}));
  if (!r.ok || data.success !== true) throw new Error(`${typeof data.message === "string" ? data.message : typeof data.detail === "string" ? data.detail : "Cancellation API failed"} (HTTP ${r.status})`);
  return data as T;
}
export function BookingLifecycleBadge({status, deliveryStatus, phase}:{status?: unknown;deliveryStatus?: unknown;phase?: unknown}) {
  const values = [status,deliveryStatus,phase].map(clean);
  const state = values.find(v=>CANCELLED.has(v)) || values.find(v=>DELIVERED.has(v)) || "";
  if (!state) return null;
  return <span className={`oc-badge oc-${tone(state)}`}>{CANCELLED.has(state) ? (state === "rejected" ? "Rejected" : "Cancelled") : state === "collected" ? "Collected" : "Delivered"}</span>;
}
export function CancellationBadges({value}:{value?: CancellationSummary | null}) {
  if (!value) return null;
  return <div className="oc-badges"><span className={`oc-badge oc-${tone(value.request_status)}`}>{(value.case_type==="return" ? `Return ${value.request_status}` : requestText[value.request_status]) || pretty(value.request_status)}</span>
    {value.reason_code === "damaged_item" && <span className="oc-badge oc-red">Damaged item</span>}
    {value.refund_status && value.refund_status !== "not_assessed" && <span className={`oc-badge oc-${tone(value.refund_status)}`}>{refundText[value.refund_status] || pretty(value.refund_status)}</span>}</div>;
}
export function OrderCancellationPanel({recordId,kind="booking",role,status,deliveryStatus,phase,initial,onChanged,onObserved,defaultOpen=false}:{recordId:string;kind?:"booking"|"order";role:Role;status?:unknown;deliveryStatus?:unknown;phase?:unknown;initial?:CancellationSummary|null;onChanged?:()=>void|Promise<void>;onObserved?:(value:CaseView)=>void;defaultOpen?:boolean}) {
  const [open,setOpen]=useState(defaultOpen),[view,setView]=useState<CaseView|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [reason,setReason]=useState(kind==="booking"?"damaged_item":"other"),[note,setNote]=useState(""),[damage,setDamage]=useState<Record<number,string>>({});
  const [stockMode,setStockMode]=useState(""),[stockVerified,setStockVerified]=useState(false);
  const [returnMode,setReturnMode]=useState(""),[returnVerified,setReturnVerified]=useState(false),[returnNote,setReturnNote]=useState("");
  const [proofs,setProofs]=useState<File[]>([]);
  const [reference,setReference]=useState(""),[verified,setVerified]=useState(false),[amount,setAmount]=useState("");
  const [refundDraft,setRefundDraft]=useState("");
  const observedRef=useRef(onObserved);
  const changedRef=useRef(onChanged);
  const initialRef=useRef(initial);
  useEffect(()=>{
    observedRef.current=onObserved;
    changedRef.current=onChanged;
    initialRef.current=initial;
  },[onObserved,onChanged,initial]);
  const lastObserved=useRef<string>("");
  const path=`/${kind}/${encodeURIComponent(recordId)}`;
  const refresh=useCallback(async()=>{try {const result=await api<CaseView>(path);setView(result);
    const fingerprint=JSON.stringify([path,result.status,result.payment_status,result.case?.id,result.case?.request_status,result.case?.refund_status,result.case?.updated_at,result.settlement_statuses]);
    const previous=lastObserved.current;
    if(role==="customer" && kind==="order" && result.order_id===recordId && previous!==fingerprint) observedRef.current?.(result);
    lastObserved.current=fingerprint;
    const original=initialRef.current;
    const firstMismatch=!previous && !!result.case && (original?.id!==result.case.id || original?.request_status!==result.case.request_status || original?.refund_status!==result.case.refund_status);
    if(role==="customer" && (firstMismatch || (!!previous && previous!==fingerprint))) void changedRef.current?.();return result;}catch(e){setError(e instanceof Error?e.message:"Unable to load cancellation details.");return null;}},[path,role,kind,recordId]);
  useEffect(()=>{lastObserved.current="";setView(null);setReturnMode("");setReturnVerified(false);setReturnNote("");setError("");setStockMode("");setStockVerified(false);setNote("");setDamage({});setProofs([]);setVerified(false);setAmount("");setReference("");},[path]);
  useEffect(()=>{if(open || (role==="customer" && (initial?.id || onObserved))) void refresh();},[open,refresh,role,initial?.id,initial?.updated_at,onObserved]);
  const c=latestCancellation(initial,view?.case);
  useEffect(()=>{
    setRefundDraft("");
    setReference(c?.refund_reference || "");
    setAmount(typeof c?.refund_amount_paise === "number" && Number.isSafeInteger(c.refund_amount_paise) && c.refund_amount_paise > 0 ? (c.refund_amount_paise / 100).toFixed(2) : "");
    setVerified(false);
  },[path,c?.id,c?.refund_status,c?.refund_reference,c?.refund_amount_paise]);
  useEffect(()=>{if((!open && !(role==="customer" && (initial?.id || onObserved))) || busy) return;const timer=window.setInterval(()=>{if(!document.hidden)void refresh();},15000);return()=>window.clearInterval(timer);},[open,role,refresh,busy,initial?.id,onObserved]);
  const canStart=!c || c.request_status === "rejected";
  const delivered = view ? view.post_delivery === true : [status,deliveryStatus,phase].some(v=>DELIVERED.has(clean(v)));
  const terminal=view ? (closed(view.status) && !(view.post_delivery && role!=="seller")) : (closed(status) || closed(deliveryStatus) || closed(phase)) && !(delivered && role!=="seller");
  const collectionTasks=c?.return_collection_tasks || []; const collectionPending=collectionTasks.some(t=>t.status!=="received_by_seller");
  const returnReady=!!returnMode && returnVerified && returnNote.trim().length>=10 && !collectionPending && (!collectionTasks.length || returnMode==="received_quarantined");
  const returnFields={return_disposition:returnMode,return_verified:returnVerified,return_reconciliation_note:returnNote};
  const returnControls=<div className="oc-info"><strong>Post-delivery reconciliation</strong><p>Confirm the physical return or explicitly waive it. Do not add returned products to sellable stock here. Verify the original payment, any seller payout, delivery charges and reward credits separately.</p><label>Return disposition<select value={returnMode} onChange={e=>{setReturnMode(e.target.value);setReturnVerified(false);}}><option value="">Choose disposition</option><option value="received_quarantined">Goods received and quarantined for inspection</option><option value="return_waived">Physical return waived by administrator</option></select></label><label>Reconciliation reference / note<textarea value={returnNote} onChange={e=>setReturnNote(e.target.value)} maxLength={1000} rows={3}/></label><label><input type="checkbox" checked={returnVerified} onChange={e=>setReturnVerified(e.target.checked)}/> I verified the return disposition, payment, settlement and reward reconciliation.</label></div>;
  async function submit(action:string, extra:Record<string,unknown>={}) {
    if(busy) return;
    if(action!=="proof" && action!=="sync_refund" && note.trim().length<5){setError("Enter at least five characters in the explanation or decision note.");return;}
    if(action==="request" && reason==="damaged_item" && kind==="booking" && !damageValid){setError("Enter valid damaged item quantities.");return;}
    if(action==="request" && !proofs.length){setError("Upload at least one supporting proof.");return;}
    if((action==="approve" || action==="cancel") && delivered && !returnReady){setError(collectionPending?"Manager must complete all return handovers first.":"Choose return disposition, verify reconciliation and enter a note of at least ten characters.");return;}
    if(action==="approve" && view?.requires_stock_reconciliation && (!stockMode||!stockVerified)){setError("Choose stock reconciliation and confirm verification.");return;}
    if(action==="refund") {
      const stage=extra.refund_status;
      if((stage==="processing" || stage==="refunded") && reference.trim().length<5){setError("Enter a valid external refund reference of at least five characters.");return;}
      if(stage==="refunded") {
        if(!Number.isSafeInteger(c?.refund_amount_paise) || Number(c?.refund_amount_paise)<=0){setError("The recorded refund amount is missing or invalid. Reconcile the original payment before completing the refund.");return;}
        if(!verified){setError("Confirm that the external refund was actually completed.");return;}
        if(!amount.trim() || !/^\d+(?:\.\d{1,2})?$/.test(amount.trim()) || amountPaise!==c?.refund_amount_paise){setError(`Enter the exact externally refunded amount: ${money(c!.refund_amount_paise!)}. Partial refunds are not supported.`);return;}
        if(reference!==c?.refund_reference){setError("The reference must match the recorded processing reference. Record a refund failure and restart processing if the original reference is incorrect.");return;}
      }
    }
    if(!view?.csrf_token){setError("Security token missing. Refresh status and retry.");return;}
    setBusy(true);setError("");
    try {
      const attach=action==="request"||action==="proof";
      const evidence=attach?await Promise.all(proofs.map(file=>new Promise<{name:string;base64:string}>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error("Unable to read proof."));reader.onload=()=>resolve({name:file.name,base64:String(reader.result).split(",")[1]||""});reader.readAsDataURL(file);} ))):[];
      const next=await api<CaseView>(`${path}/${action}`,{note,...extra,...(attach?{proofs:evidence}:{})},view.csrf_token);
      setView(next);setReturnMode("");setReturnVerified(false);setReturnNote("");setStockMode("");setStockVerified(false);setNote("");setVerified(false);setDamage({});setProofs([]);
      await refresh();await onChanged?.();
    } catch(e){
      const message=e instanceof Error?e.message:"Unable to update cancellation.";
      await refresh();
      setError(message);
    }
    finally{setBusy(false);}
  }
  function selectProofs(files:FileList|null){const next=Array.from(files||[]);if(next.length>3||next.some(f=>f.size>5*1024*1024||f.size===0)){setProofs([]);setError("Choose up to three non-empty files, each at most 5 MB.");return;}setProofs(next);setError("");}
  const canDisplay=!!c || !terminal || role !== "seller";
  if(!recordId || !canDisplay) return <BookingLifecycleBadge status={status} deliveryStatus={deliveryStatus} phase={phase}/>;

  const amountPaise = Math.round(Number(amount)*100);
  const damageRows=Object.entries(damage).filter(([,q])=>Number(q)>0).map(([i,q])=>({index:Number(i),quantity:Number(q)}));
  const damageValid=damageRows.length>0 && damageRows.every(r=>Number.isInteger(r.quantity) && r.quantity<=(view?.items?.[r.index]?.quantity || 0));
  return <section className="oc-panel" aria-label="Order cancellation and refund">
    <div className="oc-head"><BookingLifecycleBadge status={c?.request_status==="approved"?"cancelled":view?.status || status} deliveryStatus={deliveryStatus} phase={phase}/><CancellationBadges value={c}/>
      <button type="button" className="oc-button oc-link" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?"Hide cancellation details":c?"Cancellation / refund details":role==="seller"?"Request cancellation / report damage":role==="admin"?"Cancel order directly / manage refund":delivered?"Request return / refund":"Request cancellation / refund status"}</button></div>
    {open && <div className="oc-body">
      {error && <p className="oc-error" role="alert">{error}</p>}
      {!view && !error && <p>Loading order status…</p>}
      {view && <>
        {!!view.settlement_statuses?.length && <p><strong>Order settlement:</strong> {view.settlement_statuses.map(pretty).join(" · ")}</p>}
        {c ? <><p><strong>{(c.case_type==="return" ? `Return ${c.request_status}` : requestText[c.request_status]) || pretty(c.request_status)}</strong>{c.reason_code && ` · ${pretty(c.reason_code)}`}{c.requested_at && ` · ${date(c.requested_at)}`}</p>
          {!!collectionTasks.length && <div className="oc-info"><strong>Return collection progress</strong><ul>{collectionTasks.map(t=><li key={t.booking_id}>{t.seller_name || t.booking_id}: {pretty(t.status)} {t.scheduled_at && ` · ${t.scheduled_at}`}</li>)}</ul></div>}
          {c.case_type==="return" && c.return_status && <p><strong>Return status:</strong> {c.return_status==="received_quarantined"?"Received — held for inspection":c.return_status==="return_waived"?"Physical return waived":pretty(c.return_status)}</p>}
          {c.request_note && <p>Request note: {c.request_note}</p>}{c.decision_note && <p>Administrator decision: {c.decision_note}</p>}
          {!!c.damaged_items?.length && <div className="oc-damage"><strong>Reported damaged stock</strong><ul>{c.damaged_items.map(x=><li key={x.index}>{x.name || `Item ${x.index+1}`} × {x.quantity}</li>)}</ul></div>}
          {c.request_status==="requested" && <p className="oc-info">{c.case_type==="return"?"Return requested. Awaiting administrator review and return reconciliation.":"Awaiting admin approval. New packing, transfers and rider assignment are on hold."}</p>}
          {c.request_status==="approved" && <div className="oc-refund"><strong>{refundText[c.refund_status] || pretty(c.refund_status)}</strong>{typeof c.refund_amount_paise === "number" && c.refund_amount_paise>0 && <p>Full payment refund: {money(c.refund_amount_paise)}</p>}
            {c.refund_reference && <p>Refund reference: {c.refund_reference}</p>}{c.refund_note && <p>{c.refund_note}</p>}
            <p>{c.refund_status==="refunded"?"Administrator recorded external confirmation of the full refund.":c.refund_status==="not_required"?"No external payment refund is required.":"Payment refund has not yet been confirmed complete."}</p></div>}
          {!!c.proofs?.length && <div className="oc-evidence"><strong>Uploaded proofs (OneDrive)</strong><ul>{c.proofs.map(p=><li key={p.id}><a href={`${API}/proofs/${encodeURIComponent(view.order_id)}/${encodeURIComponent(p.id)}/download`} target="_blank" rel="noopener noreferrer">{p.name}</a> · {pretty(p.role)} · {date(p.at)}</li>)}</ul></div>}
          {role!=="admin" && ["requested","approved"].includes(c.request_status) && <><label>Add supporting proofs (up to 3, 5 MB each)<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>selectProofs(e.target.files)}/></label><button type="button" className="oc-button" disabled={busy||!proofs.length} onClick={()=>void submit("proof")}>Upload proofs</button></>}
          {!!c.events?.length && <details><summary>View status history</summary><ul>{c.events.map((e,i)=><li key={i}>{pretty(e.action)} · {date(e.at)}</li>)}</ul></details>}
        </>:<p>No cancellation or refund request recorded.</p>}
        {canStart && role==="admin" && delivered && !terminal && <div className="oc-info"><strong>Arrange physical return first</strong><label>Collection instructions<textarea value={note} onChange={e=>setNote(e.target.value)} rows={2}/></label><button type="button" className="oc-button" disabled={busy} onClick={()=>void submit("start_return_collection",{reason_code:reason})}>Open return and send to manager</button></div>}
        {canStart && !terminal && <>
          {!view.can_cancel && <p className="oc-info">{view.blocked_reason || "Order cannot be cancelled at its current stage."}</p>}{(view.can_cancel || role==="admin") && <>
            <p className="oc-info">{delivered ? "Full-order post-delivery return. Refunds are recorded separately after external confirmation." : role!=="admin"?"Request admin cancellation of the entire order. This does not issue a refund.":"Administrator direct cancellation: no seller or customer request is required. This cancels the entire eligible customer order, including all seller allocations. Paid orders require a separate verified refund."}</p>
            <label>Reason<select value={reason} onChange={e=>setReason(e.target.value)}><option value="damaged_item" disabled={kind!=="booking" && role==="admin" && !delivered}>Damaged item</option><option value="out_of_stock">Out of stock</option><option value="unable_to_fulfil">Unable to fulfil</option><option value="other">Other</option>{delivered&&<><option value="wrong_item">Wrong item</option><option value="quality_issue">Quality issue</option><option value="return_other">Other return reason</option></>}</select></label>
            {reason==="damaged_item" && kind==="booking" && <div className="oc-damage"><strong>Damaged quantity per item</strong><p>Only the reported damaged units will be excluded from available stock after approval.</p>{view.items?.map((x,i)=><label className="oc-damage-row" key={i}>{x.name || `Item ${i+1}`} (ordered {x.quantity})<input type="number" min={0} max={x.quantity} step={1} value={damage[i] || "0"} onChange={e=>setDamage(v=>({...v,[i]:e.target.value}))}/></label>)}</div>}
            <label>Explanation<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
            {role!=="admin" && <label>Required proof (1–3 files; JPEG, PNG, WebP or PDF; max 5 MB each)<input type="file" multiple accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>selectProofs(e.target.files)}/><span>{proofs.map(f=>f.name).join(", ")}</span></label>}
            {delivered&&role==="admin"&&returnControls}<button type="button" className="oc-button oc-danger" disabled={busy} onClick={()=>void submit(role!=="admin"?"request":"cancel",{reason_code:reason,damaged_items:damageRows,...returnFields})}>{busy?"Saving…":role!=="admin"?(delivered?"Submit return request":"Send cancellation request"):(delivered?"Confirm post-delivery cancellation":"Confirm full order cancellation")}</button>
          </>}
        </>}
        {role==="admin" && c?.request_status==="requested" && <>
          {delivered && c.case_type==="return" && !collectionTasks.length && <button type="button" className="oc-button" disabled={busy} onClick={()=>void submit("authorize_collection")}>Authorize manager return collection (enter decision note below)</button>}
          {collectionPending && <p className="oc-info">Manager must confirm pickup and seller handover for all allocations first.</p>}
          {!view.can_cancel && <p className="oc-info">{view.blocked_reason || "Cancellation is currently blocked."}</p>}
          {view.requires_stock_reconciliation && <div className="oc-info"><strong>Inventory reconciliation required</strong><p>The reservation was already released. Check physical stock and inventory records before choosing an option.</p><label>Damaged stock handling<select value={stockMode} onChange={e=>{setStockMode(e.target.value);setStockVerified(false);}}><option value="">Select reconciliation</option><option value="deduct_available">Damaged units are still in available stock — deduct them</option><option value="already_quarantined">Damaged units have already been removed from available stock</option></select></label><label><input type="checkbox" checked={stockVerified} onChange={e=>setStockVerified(e.target.checked)}/> I verified the quantities and inventory records.</label></div>}
          {delivered&&returnControls}<label>Administrator decision note<textarea rows={3} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label><div className="oc-actions"><button type="button" className="oc-button oc-danger" disabled={busy} onClick={()=>void submit("approve",{stock_reconciliation:stockMode,stock_verified:stockVerified,...returnFields})}>{delivered?"Approve return and cancel order":"Approve and cancel order"}</button><button type="button" className="oc-button" disabled={busy||collectionTasks.some(t=>["collected_from_customer","received_by_seller"].includes(t.status))} onClick={()=>void submit("reject")}>Reject request / release hold</button></div>
        </>}
        {role==="admin" && c?.request_status==="approved" && ["pending","processing","failed"].includes(c.refund_status) && <div className="oc-admin-refund">
          <p className="oc-info">Issue the full refund through the original payment gateway or verified cash refund process. This panel records external refund evidence; it does not send money.</p>
          <div className="oc-info"><strong>Required full refund: {typeof c.refund_amount_paise === "number" && c.refund_amount_paise>0 ? money(c.refund_amount_paise) : "Amount unavailable — reconcile payment"}</strong><p>Enter the actual externally refunded amount. This screen does not issue money.</p></div>
          <label>Refund reference (gateway refund ID or cash refund receipt)<input value={reference} onChange={e=>setReference(e.target.value)} readOnly={c.refund_status==="processing"} maxLength={120}/></label>
          {c.refund_status==="processing" && <p>The processing reference is locked to prevent recording the same refund twice. If it is incorrect, record a failure with a reason and verify the original transaction before restarting processing.</p>}
          <label>Refund update note<textarea value={note} onChange={e=>setNote(e.target.value)} maxLength={1000} rows={2}/></label>
          {c.refund_status==="processing" && <><label>Verified refunded amount (₹)<input type="number" min="0" step="0.01" value={amount} onChange={e=>setAmount(e.target.value)}/></label><label className="oc-confirm" style={{display:"flex",alignItems:"flex-start",justifyContent:"flex-start",gap:"8px"}}><input style={{width:"auto",flex:"0 0 auto",marginTop:"3px"}} type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/><span>I verified that the full amount was successfully refunded through the original gateway or verified cash refund process.</span></label></>}
          {error && <p role="alert" className="oc-error">{error}</p>}
          <label>Update refund status<select value={refundDraft} onChange={e=>setRefundDraft(e.target.value)}><option value="">Select new refund status</option>{["pending","failed"].includes(c.refund_status)&&<option value="processing">Refund processing</option>}{c.refund_status==="processing"&&<option value="refunded">Refunded — completed</option>}{["pending","processing"].includes(c.refund_status)&&<option value="failed">Refund failed</option>}</select></label>
          <div className="oc-actions"><button type="button" className="oc-button oc-success" disabled={busy} onClick={()=>{if(!refundDraft){setError("Select a new refund status.");return;}void submit("refund",{refund_status:refundDraft,reference,verified,amount_paise:amountPaise});}}>Save refund status</button></div>
        </div>}
      </>}
      {role==="admin" && c?.refund_status==="refunded" && <div className="oc-info"><label>Refund status<select value="refunded" disabled><option value="refunded">Refunded — completed</option></select></label><p>Refund is already recorded. Synchronize the order and close only verified unpaid seller settlements. Existing payout records remain on hold until reconciled.</p><button type="button" className="oc-button oc-success" disabled={busy} onClick={()=>void submit("sync_refund")}>Synchronize completed refund</button></div>}
      <button type="button" className="oc-button" disabled={busy} onClick={()=>{setError("");void refresh().then(()=>onChanged?.());}}>Refresh status</button>
    </div>}
  </section>;
}
export function AdminCancellationQueue({onChanged}:{onChanged?:()=>void|Promise<void>}={}){
  const [cases,setCases]=useState<CaseView[]>([]),[error,setError]=useState(""),[loading,setLoading]=useState(false),[filter,setFilter]=useState("action");
  const refresh=useCallback(async()=>{setLoading(true);try{const r=await api<{cases:CaseView[]}>("/admin/queue");setCases(r.cases||[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Unable to load requests.");}finally{setLoading(false);}},[]);
  useEffect(()=>{void refresh();},[refresh]);
  const visible=cases.filter(r=>filter==="all" || (filter==="action" && (r.case?.request_status==="requested"||["pending","processing","failed"].includes(r.case?.refund_status||""))) || (filter==="cancelled" && r.case?.request_status==="approved"));
  return <section className="oc-queue"><div className="oc-head"><h2>Cancellation, returns & refunds</h2><button type="button" className="oc-button" disabled={loading} onClick={()=>{setError("");void refresh();}}>Refresh</button></div>
    <label>Filter<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="action">Action required</option><option value="cancelled">Cancelled orders</option><option value="all">All requests</option></select></label>
    {error && <p className="oc-error" role="alert">{error}</p>}{loading&&!cases.length&&<p>Loading…</p>}{!loading&&!visible.length&&<p>No cancellation requests in this filter.</p>}
    {visible.map(r=><article key={r.order_id} className="oc-queue-row"><h3>Order {r.order_number || r.order_id}</h3><OrderCancellationPanel recordId={r.order_id} kind="order" role="admin" status={r.status} initial={r.case} onChanged={async()=>{await refresh();await onChanged?.();}}/></article>)}
  </section>;
}
