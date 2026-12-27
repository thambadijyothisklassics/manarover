import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { serviceRequest } from "../services/serviceMarketplaceApi";
import "../styles/settlement-earnings.css";

type BookingLine = { id: string; service_name: string; completed_at: string; gross_paise: number; online_paise: number; workplace_paise: number; commission_paise: number; commission_bps: number; earnings_paise: number; net_paise: number; state: string; rate_provisional: boolean; payout_id?: string };
type Payout = { id: string; status: string; net_paise: number; reference?: string; created_at: string; settled_at?: string; lines: BookingLine[] };
type Report = { rows: BookingLine[]; payouts: Payout[]; providers: {bank_ready: boolean}[]; commission_bps: number };
const currency = (n: number) => new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR"}).format(n / 100);
// formatToParts avoids relying on locale-specific month ordering.
function month(value: string | Date) { const d = new Date(value); if (Number.isNaN(d.getTime())) return ""; const parts = new Intl.DateTimeFormat("en-IN", {timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit"}).formatToParts(d); return `${parts.find(p=>p.type==="year")?.value}-${parts.find(p=>p.type==="month")?.value}`; }
const displayDate = (value?: string) => { const d = new Date(value || ""); return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("en-IN", {timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}); };
const sum = (rows: BookingLine[], key: "gross_paise"|"online_paise"|"workplace_paise"|"commission_paise"|"earnings_paise"|"net_paise") => rows.reduce((n,r)=>n+r[key],0);
const title = (s: string) => s.replace(/_/g," ");
function Stat({label,value,tone="green"}:{label:string;value:string;tone?:string}) { return <article className={`settlement-stat tone-${tone}`}><span>{label}</span><strong>{value}</strong></article>; }
export function ServiceProviderEarningsReport() {
  const [period,setPeriod] = useState(month(new Date()));
  const [data,setData] = useState<Report|null>(null);
  const [error,setError] = useState("");
  const [revision,setRevision] = useState(0);
  useEffect(()=>{ let live=true; setError(""); setData(null); serviceRequest<Report>("/react/api/seller/services/earnings").then(r=>{if(live)setData(r);}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Unable to load earnings.");}); return ()=>{live=false;}; },[revision]);
  const all = data?.rows || [];
  const rows = all.filter(r=>!period || month(r.completed_at)===period);
  const recognized=rows.filter(r=>r.state!=="payment_review");
  const available=all.filter(r=>r.state==="available");
  const balance=sum(available,"net_paise");
  const payouts=(data?.payouts || []).filter(p=>!period || month(p.settled_at || p.created_at)===period);
  const prepared=(data?.payouts || []).filter(p=>p.status==="prepared").reduce((n,p)=>n+p.net_paise,0);
  return <main className="settlement-page"><div className="settlement-container">
    <section className="settlement-heading seller-report-hero"><div><span className="settlement-eyebrow">Service provider finance</span><h1>Service Earnings Report</h1><p>Completed grouped service bookings, commission, workplace payments and payout history.</p></div><div className="settlement-actions"><Link className="settlement-button primary" to="/seller/payment-schedule">Payment Schedule</Link><a className="settlement-button secondary" href="#service-payout-history">Payment Records</a><Link className="settlement-button secondary" to="/seller/services">Dashboard</Link><button className="settlement-button secondary" onClick={()=>setRevision(v=>v+1)}>Refresh</button></div></section>
    {error && <div className="settlement-notice error" role="alert">{error}</div>}
    {!data && !error && <section className="settlement-card">Loading report…</section>}
    {data && <>
      <section className="settlement-card"><p>Bank verification: {data.providers[0]?.bank_ready?"Ready for payouts":"Pending"}. <Link to="/seller/verification">Manage verification</Link>. Commission on new completions: {data.commission_bps/100}%.</p></section>
      <section className="settlement-grid settlement-card report-stats"><Stat label="Available payout (all dates)" value={currency(Math.max(0,balance))}/><Stat label="Commission due to platform (all dates)" value={currency(Math.max(0,-balance))} tone="amber"/><Stat label="Prepared settlement (all dates, signed)" value={currency(prepared)} tone="blue"/><Stat label="Available completed bookings (all dates)" value={String(available.length)} tone="purple"/></section>
      <section className="settlement-card filter-card"><label className="settlement-field"><span>Report month</span><input type="month" value={period} onChange={e=>setPeriod(e.target.value)}/></label><button type="button" className="settlement-button secondary" onClick={()=>setPeriod("")}>All dates</button></section>
      <section className="settlement-grid settlement-card report-stats"><Stat label="Service value" value={currency(sum(recognized,"gross_paise"))}/><Stat label="Online payments" value={currency(sum(recognized,"online_paise"))} tone="blue"/><Stat label="Workplace collections" value={currency(sum(recognized,"workplace_paise"))} tone="amber"/><Stat label="Platform commission" value={currency(sum(recognized,"commission_paise"))} tone="purple"/><Stat label="Net earnings after commission" value={currency(sum(recognized,"earnings_paise"))}/><Stat label="Transfers received (settlement month)" value={currency(payouts.filter(p=>p.status==="settled" && p.net_paise>0).reduce((n,p)=>n+p.net_paise,0))} tone="blue"/><Stat label="Commission collected (settlement month)" value={currency(payouts.filter(p=>p.status==="settled" && p.net_paise<0).reduce((n,p)=>n-p.net_paise,0))} tone="amber"/></section>
      <section className="settlement-card"><div className="settlement-section-heading"><div><h2>Completed service bookings</h2><p>Positive balance is payable to you; negative balance is commission due to the platform. Prepared, settled, held and payment-review records are not payable again.</p></div></div><div className="settlement-table-wrap"><table className="settlement-table colorful detail-report"><thead><tr><th>Service / booking</th><th>Completed</th><th>Gross</th><th>Online</th><th>Workplace</th><th>Commission</th><th>Net earnings</th><th>Settlement balance</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.id}><td><strong>{r.service_name}</strong><small>{r.id}</small></td><td>{displayDate(r.completed_at)}</td><td>{currency(r.gross_paise)}</td><td>{currency(r.online_paise)}</td><td>{currency(r.workplace_paise)}</td><td>{currency(r.commission_paise)}<small>{r.commission_bps/100}%{r.rate_provisional?" · provisional":""}</small></td><td>{currency(r.earnings_paise)}</td><td>{currency(r.net_paise)}</td><td><strong>{title(r.state)}</strong>{r.payout_id&&<small>{r.payout_id}</small>}</td></tr>)}{!rows.length&&<tr><td colSpan={9} className="settlement-empty-cell">No completed services in this period.</td></tr>}</tbody></table></div></section>
      <section className="settlement-card" id="service-payout-history"><div className="settlement-section-heading"><div><h2>Payment records & settlement history</h2><p>Manual bank transfers, commission collections and zero-balance reconciliations.</p></div></div><div className="settlement-table-wrap"><table className="settlement-table colorful"><thead><tr><th>Settlement</th><th>Created / settled</th><th>Direction</th><th>Amount</th><th>Reference</th><th>Status</th><th>Bookings</th></tr></thead><tbody>{payouts.map(p=><tr key={p.id}><td>{p.id}</td><td>{displayDate(p.created_at)}<small>{displayDate(p.settled_at)}</small></td><td>{p.net_paise>0?"Pay to provider":p.net_paise<0?"Collect from provider":"Reconciliation"}</td><td>{currency(Math.abs(p.net_paise))}</td><td>{p.reference||"—"}</td><td>{title(p.status)}</td><td><details><summary>{p.lines.length} booking(s)</summary>{p.lines.map(r=><p key={r.id}>{r.service_name} · {r.id} · {currency(r.net_paise)}</p>)}</details></td></tr>)}{!payouts.length&&<tr><td colSpan={7} className="settlement-empty-cell">No settlement records in this period.</td></tr>}</tbody></table></div></section>
    </>}
  </div></main>;
}
