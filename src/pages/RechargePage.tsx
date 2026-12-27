import {useEffect,useState,type ReactNode} from 'react';
import {getAuthSession} from '../lib/api';
import './recharge.css';
const base=(import.meta.env.VITE_API_BASE_URL||'').replace(/\/$/,'')+'/react/api';
const categories=['mobile','fastag','dth','electricity','water','gas','broadband','landline'];
const labels:Record<string,string>={mobile:'Mobile recharge',fastag:'FASTag',dth:'DTH',electricity:'Electricity',water:'Water bill',gas:'Gas bill',broadband:'Broadband',landline:'Landline'};
function ServiceIcon({category}:{category:string}) {
 const paths:Record<string,ReactNode>={
 mobile:<><rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/></>,
 fastag:<><path d="m5 9 2-5h10l2 5M5 17v3m14-3v3M3 10h18v7H3zM6 13h2m8 0h2"/></>,
 dth:<><rect x="2" y="6" width="20" height="15" rx="2"/><path d="m7 2 5 4 5-4"/></>,
 electricity:<><path d="M9 18h6m-5 3h4M8 15a7 7 0 1 1 8 0l-1 3H9z"/></>,
 water:<><path d="M8 3C6 7 3 10 3 13a5 5 0 0 0 10 0c0-3-3-6-5-10Zm8 2c2 4 5 7 5 10a5 5 0 0 1-7 4"/></>,
 gas:<path d="M12 2c2 5-2 6 2 10 2-1 3-3 3-5 7 7 3 15-5 15S2 14 7 9c0 4 2 4 3 4 3-4 0-7 2-11Z"/>,
 broadband:<><path d="M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0"/><circle cx="12" cy="20" r=".7"/></>,
 landline:<path d="M5 3h4l2 5-3 2a13 13 0 0 0 6 6l2-3 5 2v4c0 2-2 3-4 2A20 20 0 0 1 3 7c-1-2 0-4 2-4Z"/>
 };return <svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[category]}</svg>;
}
type Service={id:string;category:string;operator:string;cp:number;enabled:boolean;min_paise:number;max_paise:number};
type Recharge={id:string;category:string;operator:string;account:string;amount_paise:number;cp:number;status:string;note:string;created_at:string;payment_reference?:string;provider_reference?:string};
async function api(path:string,body?:object){const session=await getAuthSession();const csrf=session.csrf_token||'';const r=await fetch(base+path,{credentials:'include',...(body?{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify({...body,csrf_token:csrf})}:{})});const d=await r.json().catch(()=>({}));if(r.status===404)throw Error('Recharge API not registered (404). Run install_recharge.py --apply and restart the backend.');if(!r.ok||d.success===false)throw Error(typeof d.detail==='string'?d.detail:d.message||`Request failed (${r.status})`);return d;}
const money=(p:number)=>`₹${(p/100).toFixed(2)}`;
export function RechargePage(){return <RechargeScreen admin={false}/>}
export function AdminRechargePage(){return <RechargeScreen admin/>}
function RechargeScreen({admin}:{admin:boolean}){
 const [services,S]=useState<Service[]>([]),[orders,O]=useState<Recharge[]>([]),[enabled,E]=useState(false),[err,Err]=useState(''),[msg,Msg]=useState(''),[busy,B]=useState(false),[cat,C]=useState('mobile'),[selected,Sel]=useState(''),[account,A]=useState(''),[amt,M]=useState(''),[operator,Op]=useState(''),[cp,CP]=useState('0'),[min,Min]=useState('10'),[max,Max]=useState('5000'),[active,Active]=useState(false);
 const prefix=admin?'/admin/recharges':'/recharges';
 async function refresh(){try{const [s,o]=await Promise.all([api(prefix+'/services'),api(prefix)]);S(Array.isArray(s.services)?s.services:[]);O(Array.isArray(o.orders)?o.orders:[]);E(s.manual_enabled===true);}catch(e){Err(String(e));}}
 useEffect(()=>{void refresh()},[admin]);
 async function submit(fn:()=>Promise<unknown>){B(true);Err('');Msg('');try{await fn();Msg('Saved successfully');await refresh();}catch(e){Err(String(e));}finally{B(false);}}
 const service=services.find(s=>s.id===selected);
 if (admin) {
  return (
   <div className="mr-admin-page">
    <section className="mr-admin-page-head">
     <div>
      <span className="mr-admin-eyebrow">RoverPay · Recharges &amp; Bills</span>
      <h1>Recharge management</h1>
      <p>Configure operators, reward points and verify recharge requests.</p>
     </div>
     <div className="mr-admin-actions">
      <button type="button" className="mr-admin-btn secondary" onClick={()=>void refresh()}>Refresh</button>
     </div>
    </section>
    {err&&<div role="alert" className="mr-admin-alert danger">{err}</div>}
    {msg&&<div role="status" className="mr-admin-alert success">{msg}</div>}
    <section className="mr-admin-card mr-admin-stack">
     <div className="mr-admin-cat-pills">
      {categories.map(c=><button key={c} type="button" aria-pressed={c===cat} className={`mr-admin-cat-pill${c===cat?' is-active':''}`} onClick={()=>{C(c);Sel('')}}><ServiceIcon category={c}/><span>{labels[c]}</span></button>)}
     </div>
     <div className="mr-admin-split">
      <form className="mr-admin-form" onSubmit={e=>{e.preventDefault();void submit(()=>api(prefix+'/services',{category:cat,operator,cp:Number(cp),min_amount:min,max_amount:max,enabled:active}))}}>
       <h2 style={{margin:0,fontSize:16,fontWeight:600}}>Operator &amp; CP configuration</h2>
       <div className="mr-admin-form-grid">
        <div className="mr-admin-field"><label>Operator</label><input className="mr-admin-input" required value={operator} onChange={e=>Op(e.target.value)}/></div>
        <div className="mr-admin-field"><label>CP points per successful recharge</label><input className="mr-admin-input" required type="number" min="0" step="1" value={cp} onChange={e=>CP(e.target.value)}/></div>
        <div className="mr-admin-field"><label>Minimum amount (₹)</label><input className="mr-admin-input" required type="number" min="1" step="0.01" value={min} onChange={e=>Min(e.target.value)}/></div>
        <div className="mr-admin-field"><label>Maximum amount (₹)</label><input className="mr-admin-input" required type="number" min="1" step="0.01" value={max} onChange={e=>Max(e.target.value)}/></div>
       </div>
       <label className="mr-admin-checkbox-card"><input type="checkbox" checked={active} onChange={e=>Active(e.target.checked)}/><span>Enable operator</span></label>
       <div className="mr-admin-actions"><button type="submit" className="mr-admin-btn primary" disabled={busy}>Save configuration</button></div>
      </form>
      <div className="mr-admin-list-rows">
       {services.filter(s=>s.category===cat).map(s=>(
        <div className="mr-admin-list-row" key={s.id}>
         <div><h3>{s.operator}</h3><p>{s.cp} CP · ₹{(s.min_paise/100).toFixed(0)}–₹{(s.max_paise/100).toFixed(0)}</p></div>
         <div className="mr-admin-actions">
          <span className={`mr-admin-pill ${s.enabled?'success':'neutral'}`}>{s.enabled?'Enabled':'Disabled'}</span>
          <button type="button" className="mr-admin-btn secondary sm" onClick={()=>{Op(s.operator);CP(String(s.cp));Min(String(s.min_paise/100));Max(String(s.max_paise/100));Active(s.enabled)}}>Edit</button>
         </div>
        </div>
       ))}
       {!services.some(s=>s.category===cat)&&<p className="mr-admin-hint">No operators configured for {labels[cat]} yet.</p>}
      </div>
     </div>
    </section>
    <section className="mr-admin-card mr-admin-stack">
     <div className="mr-admin-card-head"><div><h2>Recharge requests</h2><p>Verify payment and provider references before marking requests successful.</p></div></div>
     {!orders.length&&<div className="mr-admin-empty"><h3>No requests yet</h3></div>}
     <div className="mr-admin-list-rows">
      {orders.map(r=>(
       <article className="mr-admin-list-row" key={r.id}>
        <div style={{flex:1,minWidth:220}}>
         <div className="mr-admin-actions">
          <h3>{r.operator} · {money(r.amount_paise)}</h3>
          <span className={`mr-admin-pill ${r.status==='successful'?'success':r.status==='rejected'?'danger':'warning'}`}>{r.status}</span>
         </div>
         <p>{r.category} · {r.account} · {r.cp} CP {r.status==='successful'?'credited':'potential'}</p>
         <small className="mr-admin-hint">{new Date(r.created_at).toLocaleString('en-IN')} · {r.id}</small>
         {r.note&&<p>{r.note}</p>}
         {r.provider_reference&&<p>Provider reference: {r.provider_reference}</p>}
        </div>
        {['requested','processing'].includes(r.status)&&<Decision r={r} busy={busy} save={b=>submit(()=>api(prefix+'/'+r.id+'/decision',b))}/>}
       </article>
      ))}
     </div>
    </section>
   </div>
  );
 }
 return <main className="mr-recharge"><header><small>RECHARGE & BILL PAYMENTS</small><h1>{admin?'Recharge management':'Recharge & pay bills'}</h1><p>{admin?'Configure operators, reward points and verify recharge requests.':'Choose a service, submit a recharge request and earn CP points after verified success.'}</p></header>{err&&<p role="alert" className="mr-r-error">{err}</p>}{msg&&<p role="status" className="mr-r-good">{msg}</p>}<button onClick={()=>void refresh()}>Refresh</button>
 <section><div className="mr-r-cats">{categories.map(c=><button key={c} type="button" aria-pressed={c===cat} className={c===cat?'selected':''} onClick={()=>{C(c);Sel('')}}><ServiceIcon category={c}/><span>{labels[c]}</span></button>)}</div>
 {admin?<><h2>Operator & CP configuration</h2><form onSubmit={e=>{e.preventDefault();void submit(()=>api(prefix+'/services',{category:cat,operator,cp:Number(cp),min_amount:min,max_amount:max,enabled:active}))}}><label>Operator<input required value={operator} onChange={e=>Op(e.target.value)}/></label><label>CP points per successful recharge<input required type="number" min="0" step="1" value={cp} onChange={e=>CP(e.target.value)}/></label><label>Minimum amount (₹)<input required type="number" min="1" step="0.01" value={min} onChange={e=>Min(e.target.value)}/></label><label>Maximum amount (₹)<input required type="number" min="1" step="0.01" value={max} onChange={e=>Max(e.target.value)}/></label><label><input type="checkbox" checked={active} onChange={e=>Active(e.target.checked)}/> Enable operator</label><button disabled={busy}>Save configuration</button></form><div className="mr-r-list">{services.filter(s=>s.category===cat).map(s=><button key={s.id} onClick={()=>{Op(s.operator);CP(String(s.cp));Min(String(s.min_paise/100));Max(String(s.max_paise/100));Active(s.enabled)}}>{s.operator} · {s.cp} CP · {s.enabled?'Enabled':'Disabled'} — Edit</button>)}</div></>:<><h2>{labels[cat]}</h2><p>{enabled?'Manual processing: this request does not collect money. Wait for verified payment instructions.':'Provider integration is not enabled. No money will be collected.'}</p><form onSubmit={e=>{e.preventDefault();void submit(async()=>{await api(prefix,{service_id:selected,account,amount:amt});A('');M('')})}}><label>Operator<select required value={selected} onChange={e=>Sel(e.target.value)}><option value="">{services.some(s=>s.category===cat)?'Select operator':'No enabled operators — contact admin'}</option>{services.filter(s=>s.category===cat).map(s=><option key={s.id} value={s.id}>{s.operator} · {s.cp} CP</option>)}</select></label><label>{cat==='mobile'?'Mobile number':cat==='fastag'?'Vehicle / FASTag account':'Consumer / subscriber ID'}<input required value={account} onChange={e=>A(e.target.value)}/></label><label>Amount (₹)<input type="number" required step="0.01" min={service?service.min_paise/100:1} max={service?service.max_paise/100:100000} value={amt} onChange={e=>M(e.target.value)}/></label>{service&&<p className="mr-r-good">Earn {service.cp} CP after successful verified recharge.</p>}<button disabled={busy||!enabled||!service}>Submit recharge request</button></form></>}</section>
 <section><h2>{admin?'Recharge requests':'Recharge history'}</h2>{!orders.length&&<p>No requests yet.</p>}{orders.map(r=><div className="mr-r-order" key={r.id}><strong>{r.operator} · {money(r.amount_paise)}</strong><span className={'mr-r-status '+r.status}>{r.status}</span><p>{r.category} · {r.account} · {r.cp} CP {r.status==='successful'?'credited':'potential'}</p><small>{new Date(r.created_at).toLocaleString('en-IN')} · {r.id}</small><p>{r.note}</p>{r.provider_reference&&<p>Provider reference: {r.provider_reference}</p>}{admin&&['requested','processing'].includes(r.status)&&<Decision r={r} busy={busy} save={b=>submit(()=>api(prefix+'/'+r.id+'/decision',b))}/>}</div>)}</section></main>
}
function Decision({r,busy,save}:{r:Recharge;busy:boolean;save:(b:object)=>Promise<void>}){const [note,N]=useState(''),[pay,P]=useState(''),[ref,R]=useState(''),[verified,V]=useState(false),[noPay,NP]=useState(false),[amt,A]=useState('');return <div className="mr-r-decision" style={{minWidth:280,flex:1}}><div className="mr-admin-form"><div className="mr-admin-field"><label>Admin note</label><textarea className="mr-admin-textarea" value={note} onChange={e=>N(e.target.value)}/></div>{r.status==='processing'&&<div className="mr-admin-form-grid three"><div className="mr-admin-field"><label>Verified payment reference</label><input className="mr-admin-input" value={pay} onChange={e=>P(e.target.value)}/></div><div className="mr-admin-field"><label>Provider success reference</label><input className="mr-admin-input" value={ref} onChange={e=>R(e.target.value)}/></div><div className="mr-admin-field"><label>Verified amount (₹)</label><input className="mr-admin-input" type="number" step="0.01" value={amt} onChange={e=>A(e.target.value)}/></div></div>}{r.status==='processing'&&<div className="mr-admin-stack"><label className="mr-admin-checkbox-card"><input type="checkbox" checked={verified} onChange={e=>V(e.target.checked)}/><span>Actual payment and provider success verified externally</span></label><label className="mr-admin-checkbox-card"><input type="checkbox" checked={noPay} onChange={e=>NP(e.target.checked)}/><span>No payment collected or externally refunded</span></label></div>}<div className="mr-admin-actions">{r.status==='requested'?<button type="button" className="mr-admin-btn primary sm" disabled={busy} onClick={()=>void save({action:'processing',note})}>Start processing</button>:<button type="button" className="mr-admin-btn primary sm" disabled={busy} onClick={()=>void save({action:'successful',note,payment_reference:pay,provider_reference:ref,verified_amount:amt,verified})}>Confirm verified success</button>}<button type="button" className="mr-admin-btn danger sm" disabled={busy} onClick={()=>void save({action:'rejected',note,verified_no_payment:noPay})}>Reject request</button></div></div></div>}
