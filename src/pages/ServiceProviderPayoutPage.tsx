import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { serviceRequest } from "../services/serviceMarketplaceApi";
import "../styles/core-admin.css";
import "../styles/service-provider-payout.css";

type Line = { id: string; provider_id: string; service_name: string; completed_at: string; gross_paise: number; online_paise: number; workplace_paise: number; commission_bps: number; commission_paise: number; earnings_paise: number; net_paise: number; state: string; complaint_open: boolean; rate_provisional: boolean; payout_id?: string };
type Payout = { id: string; provider_id: string; status: string; net_paise: number; lines: Line[]; bank?: { holder_name: string; account_number: string; ifsc: string; bank_name: string }; reference?: string; created_at: string; settled_at?: string };
type Schedule = { cadence: string; cadence_label: string; next_settlement_date: string; due_today: boolean };
type Data = { schedules?: Record<string, Schedule>; schedule_options?: { value: string; label: string }[]; rows: Line[]; payouts: Payout[]; providers: { id: string; name: string; bank_ready: boolean }[]; commission_bps: number; csrf_token: string };
const money = (n: number) => (n < 0 ? "−" : "") + "₹" + (Math.abs(n) / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (s: string) => s ? new Date(s).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "—";
const label = (s: string) => s.replaceAll("_", " ");
const direction = (n: number) => n > 0 ? "Pay provider" : n < 0 ? "Collect from provider" : "Reconcile — no transfer";
const sum = (rows: Line[], key: "gross_paise" | "earnings_paise" | "commission_paise" | "workplace_paise" | "net_paise") => rows.reduce((n, r) => n + r[key], 0);

export function ServiceProviderPayoutPage({ admin = false }: { admin?: boolean }) {
  const base = admin ? "/react/api/admin/services/payouts" : "/react/api/seller/services/earnings";
  const [data, setData] = useState<Data | null>(null);
  const [provider, setProvider] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [rate, setRate] = useState("0");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true); setError("");
    try { const next = await serviceRequest<Data>(base); setData(next); setRate(String(next.commission_bps / 100)); setSelected([]); }
    catch (e) { setData(null); setError(e instanceof Error ? e.message : "Unable to load service earnings."); }
    finally { setLoading(false); }
  }, [base]);
  useEffect(() => { setData(null); setProvider(""); void reload(); }, [reload]);
  const rows = (data?.rows || []).filter(r => !admin || !provider || r.provider_id === provider);
  const payouts = (data?.payouts || []).filter(r => !admin || !provider || r.provider_id === provider);
  const eligible = rows.filter(r => r.state === "available");
  const recognized = rows.filter(r => r.state !== "payment_review");
  const available = sum(eligible, "net_paise");
  const chosen = eligible.filter(r => selected.includes(r.id));
  const net = sum(chosen, "net_paise");
  const person = data?.providers.find(p => p.id === provider);
  const providerName = (id: string) => data?.providers.find(p => p.id === id)?.name || id;
  const write = async (suffix: string, body: Record<string, unknown>) => {
    if (!data || busy) return;
    setBusy(true); setError(""); setNotice("");
    try { const result = await serviceRequest<{ message: string }>(base + suffix, data.csrf_token, body); setNotice(result.message); await reload(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to save settlement."); }
    finally { setBusy(false); }
  };
  function prepare() {
    if (!chosen.length || !provider) return;
    const historical = chosen.some(r => r.rate_provisional);
    if (!window.confirm(`${direction(net)}: ${money(Math.abs(net))} for ${chosen.length} booking(s).${historical ? " Apply the displayed commission to historical bookings? This freezes their rates." : ""} Prepare without moving money?`)) return;
    void write("/prepare", { provider_id: provider, booking_ids: selected, confirm_historical_rate: historical, expected_net_paise: net, expected_commission_bps: data?.commission_bps });
  }
  function settle(p: Payout) {
    const reference = p.net_paise ? window.prompt(`Enter the unique ${p.net_paise > 0 ? "bank/UPI transfer reference" : "commission collection receipt/reference"} AFTER the money has moved:`) : "";
    if (reference === null || (p.net_paise !== 0 && !reference.trim())) return;
    if (!window.confirm(`${direction(p.net_paise)}: ${money(Math.abs(p.net_paise))}. Confirm this ${p.net_paise ? "money movement has already occurred" : "offset is correct"}?`)) return;
    void write(`/${encodeURIComponent(p.id)}/resolve`, { action: "settle", reference, confirmed: true });
  }
  return <main className="ca-page ca-page-container svp-page">
    <section className="ca-heading"><div><span className="ca-eyebrow">Home Services · Finance</span><h1>{admin ? "Service provider payouts" : "My service earnings"}</h1><p>Completed service bookings, workplace collections and settlement history.</p></div><div className="ca-actions"><Link className="ca-button secondary" to={admin ? "/admin/services/overview" : "/seller/services"}>Dashboard</Link><button className="ca-button secondary" disabled={busy || loading} onClick={() => void reload()}>Refresh</button></div></section>
    {error && <p className="ca-alert danger" role="alert">{error}</p>}{notice && <p className="ca-alert info" role="status">{notice}</p>}
    {loading && <p>Loading earnings…</p>}
    {data && <>
      {admin && <section className="ca-feature-card svp-controls"><label>Service provider<select value={provider} onChange={e => { setProvider(e.target.value); setSelected([]); }}><option value="">All providers (view only)</option>{data.providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><form onSubmit={e => { e.preventDefault(); if (window.confirm("Save commission for future completions and unfrozen historical bookings?")) void write("/settings", { percent: rate }); }}><label>Platform commission (%)<input type="number" min="0" max="100" step="0.01" required value={rate} onChange={e => setRate(e.target.value)} /></label><button type="submit" className="ca-button secondary" disabled={busy || loading}>Save commission</button></form>{person && <p>Bank verification: {person.bank_ready ? "Ready for payouts" : "Required before positive payouts"}</p>}</section>}
      {admin && <section className="ca-feature-card"><h2>Service provider payment schedules</h2><p>Review balances on the preferred settlement date. Transfers and commission collections still require manual confirmation.</p><div className="svp-scroll"><table><thead><tr><th>Provider</th><th>Frequency</th><th>Next date (IST)</th><th>Available balance</th><th>Action</th></tr></thead><tbody>{data.providers.filter(p => !provider || p.id === provider).map(p => { const schedule = data.schedules?.[p.id]; return <tr key={p.id}><td>{p.name}</td><td><select aria-label={`Payment frequency for ${p.name}`} value={schedule?.cadence || "monthly"} disabled={busy || loading} onChange={e => { if (window.confirm(`Change payment schedule for ${p.name}?`)) void write("/schedule", {provider_id:p.id,cadence:e.target.value}); }}>{(data.schedule_options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></td><td>{schedule?.next_settlement_date || "—"}{schedule?.due_today && <small>Due today</small>}</td><td>{money(sum(data.rows.filter(r => r.provider_id === p.id && r.state === "available"), "net_paise"))}</td><td><button className="ca-button secondary" disabled={busy || loading} onClick={() => { setProvider(p.id); setSelected([]); }}>Review bookings</button></td></tr>; })}</tbody></table></div></section>}
      {!admin && <p className="ca-feature-card">Bank verification: {data.providers[0]?.bank_ready ? "Ready for payouts" : "Pending"}. <Link to="/seller/verification">Manage verification</Link>. Platform commission for new completions: {data.commission_bps / 100}%.</p>}
      <div className="svp-stats">{[
        ["Completed service value", sum(recognized, "gross_paise")], ["Net earnings after commission", sum(recognized, "earnings_paise")], ["Workplace money already collected", sum(recognized, "workplace_paise")], ["Platform commission", sum(recognized, "commission_paise")], ["Available signed balance", available], ["Prepared signed balance", payouts.filter(p => p.status === "prepared").reduce((n,p) => n+p.net_paise,0)], ["Settled transfers to provider", payouts.filter(p => p.status === "settled" && p.net_paise > 0).reduce((n,p) => n+p.net_paise,0)], ["Settled collections from provider", payouts.filter(p => p.status === "settled" && p.net_paise < 0).reduce((n,p) => n-p.net_paise,0)]
      ].map(([name, amount]) => <div key={String(name)} className="svp-stat"><span>{name}</span><strong>{money(Number(amount))}</strong></div>)}</div>
      <p className="svp-note">Positive balance = payable to provider. Negative balance = commission due to platform. Payment-review and complaint-held bookings cannot be selected. For all-provider view, signed totals are informational; balances cannot be offset across providers.</p>
      <section className="ca-feature-card"><h2>Completed service bookings</h2>
        {admin && <div className="ca-actions"><button className="ca-button secondary" disabled={!provider || busy || loading} onClick={() => setSelected(selected.length ? [] : eligible.slice(0,500).map(r => r.id))}>{selected.length ? "Clear selection" : "Select eligible bookings"}</button><button className="ca-button primary" disabled={!provider || !chosen.length || busy || loading} onClick={prepare}>Prepare settlement ({chosen.length}) · {money(net)}</button></div>}
        <div className="svp-scroll"><table><thead><tr>{admin && <th>Select</th>}<th>Booking / completed</th>{admin && <th>Provider</th>}<th>Total</th><th>Online</th><th>Workplace</th><th>Commission</th><th>Net earnings</th><th>Balance</th><th>Settlement</th></tr></thead><tbody>{rows.map(r => <tr key={r.id}>{admin && <td><input type="checkbox" aria-label={`Select booking ${r.id}`} checked={selected.includes(r.id)} disabled={!provider || r.state !== "available" || busy || loading} onChange={e => setSelected(old => e.target.checked ? [...old,r.id] : old.filter(id => id !== r.id))}/></td>}<td><strong>{r.service_name}</strong><small>{r.id}</small><small>{date(r.completed_at)}</small></td>{admin && <td>{providerName(r.provider_id)}</td>}<td>{money(r.gross_paise)}</td><td>{money(r.online_paise)}</td><td>{money(r.workplace_paise)}</td><td>{money(r.commission_paise)}<small>{r.commission_bps / 100}%{r.rate_provisional ? " · provisional" : ""}</small></td><td>{money(r.earnings_paise)}</td><td>{money(r.net_paise)}</td><td>{label(r.state)}{r.complaint_open && r.state === "prepared" && <small>Complaint opened — review before transferring</small>}{r.payout_id && <small>{r.payout_id}</small>}</td></tr>)}</tbody></table>{!rows.length && <p>No completed service bookings.</p>}</div>
      </section>
      <section className="ca-feature-card"><h2>Payout & collection history</h2>{!payouts.length && <p>No settlements recorded.</p>}{payouts.map(p => <article className="svp-payout" key={p.id}><div><strong>{direction(p.net_paise)} · {money(Math.abs(p.net_paise))}</strong><span className="svp-status">{label(p.status)}</span><small>{p.id} · {date(p.created_at)}{admin ? ` · ${providerName(p.provider_id)}` : ""}</small></div><p>{p.lines.length} booking(s) · {p.reference ? `Reference: ${p.reference}` : "No reference recorded"}{p.settled_at ? ` · Settled ${date(p.settled_at)}` : ""}</p><details><summary>Included booking details</summary>{p.lines.map(r => <p key={r.id}>{r.service_name} · {r.id} · {money(r.net_paise)}</p>)}</details>{admin && p.status === "prepared" && <>{rows.some(r => r.payout_id === p.id && r.complaint_open) && <p role="alert" className="ca-alert danger">A complaint has opened on this prepared settlement. Review before moving money; cancel preparation if no transfer or collection has occurred.</p>}{p.net_paise > 0 && p.bank && <p>Verified account snapshot: {p.bank.holder_name} · {p.bank.account_number} · {p.bank.ifsc} · {p.bank.bank_name}. Verify before making the manual transfer.</p>}<div className="ca-actions"><button className="ca-button primary" disabled={busy || loading} onClick={() => settle(p)}>{p.net_paise > 0 ? "Record transfer" : p.net_paise < 0 ? "Record collection" : "Confirm reconciliation"}</button><button className="ca-button secondary" disabled={busy || loading} onClick={() => { if (window.confirm("Cancel only if no money has been transferred or collected. Release these bookings?")) void write(`/${encodeURIComponent(p.id)}/resolve`, { action: "cancel", no_money_moved: true }); }}>Cancel preparation</button></div></>}</article>)}</section>
    </>}
  </main>;
}
