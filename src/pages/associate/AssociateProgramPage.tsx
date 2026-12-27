import { useCallback,useEffect,useMemo,useState } from 'react';
import { Link,useLocation } from 'react-router-dom';
import { associateFetch,claimIncomingReferral,referralCodeForRegistration } from '../../services/associateApi';
import '../../styles/associate-program.css';

type MemberListState={key:string;rows:any[];hasMore:boolean};
type Member={user_id:string;referral_code:string;referrer_id:string|null;participation_enabled:boolean;role:string};
type Level={level:number;percentage:number;enabled:boolean};
type Policy={enabled:boolean;revision:number;budget_percent:number;cp_basis:string;max_depth:number|null;cp_per_100_rupees:number;levels:Level[]};
type Overview={direct_referrals:number;indirect_referrals:number;pending_cp:number;credited_cp:number;available_cp:number;cp_redeemable_paise:number;lifetime_cp:number};
type Referral={user:{user_id:string;name:string;role:string};parent_id:string;level:number};
type Transaction={bucket:string;delta:number;event:string;order_id:string;category:string;at:string};
const tabs:[string,string][]=[['overview','Overview'],['referrals','My Referrals'],['network','Referral Network'],['earnings','Level-wise Earnings'],['wallet','CP Wallet'],['transactions','Transaction History']];
const title=(id:string)=>tabs.find(x=>x[0]===id)?.[1]||'Overview';
const n=(x:unknown)=>Number(x||0).toLocaleString('en-IN');
function Tile({label,value}:{label:string;value:string|number}){return <div className="ass-stat"><span>{label}</span><strong>{value}</strong></div>}
export function AssociateProgramPage({section='overview'}:{section?:string}){
  const [user,setUser]=useState<Member|null>(null),[overview,setOverview]=useState<Overview|null>(null),[policy,setPolicy]=useState<Policy|null>(null);
  const [listState,setListState]=useState<MemberListState>({key:'',rows:[],hasMore:false}),[offset,setOffset]=useState(0),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [category,setCategory]=useState('all'),[level,setLevel]=useState('all'),[claimError,setClaimError]=useState('');
  const location=useLocation();
  const listKey=JSON.stringify([section,category,level,user?.user_id||'']);
  const items=listState.key===listKey?listState.rows:[];
  const more=listState.key===listKey&&listState.hasMore;
  const referralRows=items.filter((r:any):r is Referral=>Boolean(r && r.user && typeof r.user.user_id==='string'));
  const referralLink=useMemo(()=>user?`${window.location.origin}/?ref=${encodeURIComponent(user.referral_code)}`:'',[user]);
  const refresh=useCallback(async()=>{
    setBusy(true);setError('');
    try{
      const p=await associateFetch('/react/api/associate/me');
      setUser(p.member);setOverview(p.overview);setPolicy(p.policy);
    }catch(e){setError(e instanceof Error?e.message:'Unable to load your associate account')}
    finally{setBusy(false)}
  },[]);
  useEffect(()=>{void refresh()},[refresh]);
  useEffect(()=>{setOffset(0);setListState({key:'',rows:[],hasMore:false})},[section,level,category,user?.user_id]);
  useEffect(()=>{
    if(!user)return;
    const args=new URLSearchParams({limit:'80',offset:String(offset)});
    let url='';
    if(section==='network'||section==='referrals'){
      if(section==='referrals')args.set('level','0');
      else if(level!=='all')args.set('level',level);
      url='/react/api/associate/network?'+args.toString();
    }else if(section==='earnings'){url='/react/api/associate/earnings'}
    else if(section==='transactions'||section==='wallet'){
      args.set('category',category);url='/react/api/associate/transactions?'+args.toString();
    }
    if(!url)return;
    let active=true;
    void associateFetch(url).then(p=>{
      if(!active)return;
      const rows=Array.isArray(p?.items)?p.items:[];
      setListState(previous=>{
        if(offset>0&&previous.key!==listKey)return previous;
        return {key:listKey,rows:offset===0?rows:previous.rows.concat(rows),hasMore:Boolean(p?.has_more)};
      });
      if(p.policy)setPolicy(p.policy);
    }).catch(e=>active&&setError(e instanceof Error?e.message:'Unable to load data'));
    return()=>{active=false};
  },[section,offset,level,category,user?.user_id,listKey]);
  const copy=async()=>{try{await navigator.clipboard.writeText(referralLink)}catch{window.prompt('Copy referral link',referralLink)}};
  const share=async()=>{if(navigator.share){try{await navigator.share({title:'Join ManaRover',url:referralLink})}catch{/* sharing was cancelled */}}else await copy()};
  const tryClaim=async()=>{setClaimError('');try{await claimIncomingReferral();await refresh()}catch(e){setClaimError(e instanceof Error?e.message:'Unable to link referral')}};
  const direct=section==='referrals';
  return <main className="ass-page"><div className="ass-wrap">
    <header className="ass-heading"><div><small>MY ACCOUNT · ASSOCIATE PROGRAM</small><h1>{title(section)}</h1><p>Earn CP rewards when members you referred complete eligible purchases. No extra account or role required.</p></div></header>
    <nav className="ass-tabs" aria-label="Associate Program navigation">{tabs.map(([key,label])=><Link key={key} className={section===key?'active':''} to={key==='overview'?'/associate':`/associate/${key}`}>{label}</Link>)}</nav>
    {busy&&<p>Loading your program…</p>}{error&&<div className="ass-error" role="alert">{error}</div>}
    {referralCodeForRegistration()&&!user?.referrer_id&&<div className="ass-card"><p>You followed a referral link. Link it to your newly registered account before ordering.</p><button type="button" onClick={()=>void tryClaim()}>Confirm referring member</button>{claimError&&<p className="ass-error">{claimError}</p>}</div>}
    {user&&!user.participation_enabled&&<p className="ass-error">Your Associate participation is disabled. Contact the administrator for details.</p>}
    {section==='overview'&&user&&<>
      <section className="ass-card ass-share"><div><small>Your unique referral code</small><h2>{user.referral_code}</h2><p>Customers, sellers and delivery partners can register through this link. Seller delivery managers can provide the code to the administrator when their account is created.</p><input readOnly value={referralLink} aria-label="Referral link"/></div><div className="ass-actions"><button onClick={()=>void copy()}>Copy link</button><button onClick={()=>void share()}>Share</button></div></section>
      <div className="ass-stats"><Tile label="Direct referrals" value={n(overview?.direct_referrals)}/><Tile label="Indirect referrals" value={n(overview?.indirect_referrals)}/><Tile label="Pending CP" value={n(overview?.pending_cp)}/><Tile label="Credited CP" value={n(overview?.credited_cp)}/><Tile label="Available CP" value={n(overview?.available_cp)}/><Tile label="Lifetime allotted CP" value={n(overview?.lifetime_cp)}/></div>
      <section className="ass-card"><h2>Current commission levels</h2><p>These rates can change for future orders. Past order snapshots retain their original rates.</p><div className="ass-levels">{policy?.levels.filter(x=>x.enabled&&(policy.max_depth===null||x.level<=policy.max_depth)).map(l=><span key={l.level}>{l.level===0?'Direct':`Level ${l.level}`} <b>{l.percentage}%</b></span>)}{!policy?.levels?.length&&<p>Admin has not configured commission levels yet.</p>}</div></section>
    </>}
    {(direct||section==='network')&&<section className="ass-card"><div className="ass-row"><h2>{direct?'My direct referrals':'Complete referral network'}</h2>{!direct&&<label>Level <select value={level} onChange={e=>setLevel(e.target.value)}><option value="all">All levels</option><option value="0">Direct</option>{Array.from(new Set(items.map(x=>Number(x.level)))).filter(x=>x>0).sort((a,b)=>a-b).map(x=><option key={x} value={x}>{`Level ${x}`}</option>)}</select></label>}</div><div className="ass-table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Relative level</th><th>Member ID</th></tr></thead><tbody>{referralRows.map((r:Referral)=><tr key={r.user.user_id}><td>{r.user.name}</td><td>{r.user.role}</td><td>{r.level===0?'Direct':`Level ${r.level}`}</td><td><code>{r.user.user_id.slice(0,12)}…</code></td></tr>)}</tbody></table></div>{!items.length&&<p>No referrals found for this view.</p>}{more&&<button onClick={()=>setOffset(offset+80)}>Load more</button>}</section>}
    {section==='earnings'&&<section className="ass-card"><h2>Earnings by relative referral level</h2>{items.length>0&&(()=>{const levelItems=items as Array<{level?:number;orders?:number;pending_cp?:number;credited_cp?:number}>;const maxCp=Math.max(1,...levelItems.map((x)=>Number(x.credited_cp||0)+Number(x.pending_cp||0)));return <div className="ass-level-bars" aria-label="Level earnings distribution">{levelItems.map((r)=>{const totalCp=Number(r.credited_cp||0)+Number(r.pending_cp||0);const pct=Math.max(4,Math.round((totalCp/maxCp)*100));return <div className="ass-level-bar-row" key={`bar-${r.level}`}><span>{r.level===0?'Direct referral':`Level ${r.level}`}</span><div className="ass-level-bar-track"><div className="ass-level-bar-fill" style={{width:`${pct}%`}}/></div><span className="ass-level-bar-value">{n(r.credited_cp)} CP ({r.orders} orders)</span></div>})}</div>})()}<div className="ass-table-wrap"><table><thead><tr><th>Level</th><th>Configured rate</th><th>Orders</th><th>Pending CP</th><th>Credited CP</th></tr></thead><tbody>{items.map((r:any)=><tr key={r.level}><td>{r.level===0?'Direct referral':`Level ${r.level}`}</td><td>{policy?.levels.find(x=>x.level===r.level)?.percentage??'Historical rate'}%</td><td>{r.orders}</td><td>{n(r.pending_cp)}</td><td>{n(r.credited_cp)}</td></tr>)}</tbody></table></div>{!items.length&&<p>No commission records yet.</p>}</section>}
    {(section==='wallet'||section==='transactions')&&<><div className="ass-stats"><Tile label="Available CP points" value={n(overview?.available_cp)}/><Tile label="CP redeemable (₹)" value={(Number(overview?.cp_redeemable_paise||0)/100).toLocaleString('en-IN',{minimumFractionDigits:2})}/><Tile label="Referral commissions pending" value={n(overview?.pending_cp)}/><Tile label="Referral CP earned" value={n(overview?.credited_cp)}/></div>
      <section className="ass-card"><div className="ass-row"><h2>Wallet transactions</h2><label>Category <select value={category} onChange={e=>setCategory(e.target.value)}><option value="all">All</option><option value="referral_earnings">Referral earnings</option><option value="purchase_rewards">Customer purchase rewards</option><option value="seller_earnings">Seller earnings</option><option value="delivery_rewards">Delivery rewards</option></select></label></div>
      <div className="ass-table-wrap"><table><thead><tr><th>Date</th><th>Category</th><th>Wallet</th><th>Amount</th><th>Order</th></tr></thead><tbody>{items.map((r:Transaction,i)=><tr key={i}><td>{r.at?new Date(r.at).toLocaleString():''}</td><td>{String(r.category||'other').replace(/_/g,' ')}</td><td>{r.bucket}</td><td>{n(r.delta)}{r.bucket==='cp_points'?' CP':' paise'}</td><td>{r.order_id||'—'}</td></tr>)}</tbody></table></div>{!items.length&&<p>No activity in this category.</p>}{more&&<button onClick={()=>setOffset(offset+80)}>Load more</button>}</section>
      </>}
    <footer className="ass-note">Commissions depend on approved purchases and configured CP budgets. Pending amounts are not withdrawable; cancelled or refunded orders may reverse prior credits.</footer>
    <div className="ass-mobile-bottom" aria-label="Associate navigation mobile">{tabs.map(([key,label])=><Link className={section===key?'active':''} key={key} to={key==='overview'?'/associate':`/associate/${key}`}>{label}</Link>)}</div>
    <span className="ass-hidden">{location.pathname}</span>
  </div></main>
}
