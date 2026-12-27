import { GroupedServiceWorks } from "../components/GroupedServiceWorks";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { serviceRequest, type ServiceBooking } from "../services/serviceMarketplaceApi";
import type { BookingComplaint } from "../components/ServiceBookingComplaint";
import { adminServiceApi } from "../services/adminServiceCatalogApi";
import "../styles/core-admin.css";
import "../styles/service-admin-theme.css";
import "../styles/service-admin-overview.css";

interface TimeRequest { id: string; booking_id: string; service_name: string; status: string; requested_at: string; reason: string; requester_id?: string; }
interface ProviderChoice {
  id: string; name: string; status: string; verification_status: string;
  service_item_ids: string[]; service_accepting_bookings?: boolean;
}
const dateStr = (value?: string | null) => value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "Not specified";
const money = (paise?: number | null) => `₹${((paise || 0) / 100).toLocaleString("en-IN")}`;

/** Admin-owned job allocation. Reassignment preserves customer and payment records. */
export function AdminServiceJobsPage({ initialView = "current" }: { initialView?: "current" | "past" | "requests" | "complaints" }) {
  const navigate = useNavigate();
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [providers, setProviders] = useState<ProviderChoice[]>([]);
  const [csrf, setCsrf] = useState("");
  const [timeRequests, setTimeRequests] = useState<TimeRequest[]>([]);
  const [complaints, setComplaints] = useState<BookingComplaint[]>([]);
  const [adminStatuses, setAdminStatuses] = useState<Record<string, string>>({});
  const [status, setStatus] = useState("all");
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [newTimes, setNewTimes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    try {
      const [jobs, people, changes, reports] = await Promise.all([
        serviceRequest<{ bookings: ServiceBooking[]; csrf_token: string }>("/react/api/services/bookings"),
        serviceRequest<{ providers: ProviderChoice[] }>(`${adminServiceApi}/providers`),
        serviceRequest<{ requests: TimeRequest[] }>("/react/api/services/booking-time-requests"),
        serviceRequest<{ complaints: BookingComplaint[] }>("/react/api/services/complaints"),
      ]);
      setBookings(jobs.bookings); setProviders(people.providers); setTimeRequests(changes.requests); setComplaints(reports.complaints || []); setCsrf(jobs.csrf_token);
    } catch (error) {
      const text = error instanceof Error ? error.message : "Unable to load service bookings.";
      if (/sign in|access denied/i.test(text)) navigate("/", { replace: true });
      else setNotice(text);
    } finally { setLoading(false); }
  }, [navigate]);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => { setStatus("all"); }, [initialView]);
  useEffect(() => {
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void reload(); }, 20_000);
    return () => window.clearInterval(timer);
  }, [reload]);
  const pendingRequests = useMemo(() => timeRequests.filter(req => req.status === "pending"), [timeRequests]);
  const openComplaints = useMemo(() => complaints.filter(c => c.status === "open" || c.status === "in_progress"), [complaints]);
  const list = useMemo(() => bookings.filter(job => {
    const isPast = ["completed", "cancelled"].includes(job.status);
    if (initialView === "requests") return pendingRequests.some(req => req.booking_id === job.id);
    if (initialView === "complaints") return complaints.some(c => c.booking_id === job.id);
    if (initialView === "past" && !isPast) return false;
    if (initialView === "current" && isPast) return false;
    return status === "all" || job.status === status;
  }), [bookings, initialView, pendingRequests, status]);
  async function reviewComplaint(id: string, status: "in_progress" | "resolved" | "closed") {
    const response = window.prompt(`Response for complaint (${status.replaceAll("_", " ")}), visible to the requester (minimum 10 characters):`) || "";
    if (response.trim().length < 10) return;
    setBusy(id); setNotice("");
    try {
      const result = await serviceRequest<{ message: string }>(`${adminServiceApi}/complaints/${encodeURIComponent(id)}/review`, csrf, { status, response: response.trim() });
      setNotice(result.message); await reload();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to update complaint."); }
    finally { setBusy(""); }
  }
  async function reassign(event: FormEvent<HTMLFormElement>, booking: ServiceBooking) {
    event.preventDefault();
    const providerId = selected[booking.id];
    const reason = reasons[booking.id]?.trim() || "";
    const onSite = ["arrived", "in_progress"].includes(booking.status);
    const replacementTime = newTimes[booking.id];
    if (onSite && (!replacementTime || new Date(replacementTime).getTime() < Date.now() + 10 * 60_000)) {
      setNotice("Choose a new future appointment for on-site reassignment."); return;
    }
    if (!providerId || reason.length < 10 || !window.confirm("Reassign this booking to a different professional? The new professional will need to accept it.")) return;
    setBusy(booking.id); setNotice("");
    try {
      const result = await serviceRequest<{ message: string }>(`${adminServiceApi}/bookings/${encodeURIComponent(booking.id)}/reassign`, csrf, { provider_id: providerId, reason, ...(onSite ? { appointment_at: new Date(replacementTime).toISOString() } : {}) });
      setNotice(result.message); await reload();
    } catch (error) { setNotice(error instanceof Error ? error.message : "Unable to reassign booking."); }
    finally { setBusy(""); }
  }
  async function reviewTime(requestId: string, decision: "approved" | "rejected") {
    const reason = window.prompt(`Reason for ${decision === "approved" ? "approving" : "rejecting"} this appointment change:`) || "";
    if (reason.trim().length < 10) return;
    setBusy(requestId); setNotice("");
    try {
      const result = await serviceRequest<{ message: string }>(`${adminServiceApi}/booking-time-requests/${encodeURIComponent(requestId)}/review`, csrf, { decision, reason });
      setNotice(result.message); await reload();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Unable to review request."); }
    finally { setBusy(""); }
  }
  async function overrideStatus(bookingId: string) {
    const status = adminStatuses[bookingId];
    const reason = window.prompt("Explain this visit status correction to the customer (minimum 10 characters):") || "";
    if (!status || reason.trim().length < 10) return;
    setBusy(bookingId);
    try {
      const result = await serviceRequest<{ message: string }>(`${adminServiceApi}/bookings/${encodeURIComponent(bookingId)}/status`, csrf, { status, reason });
      setNotice(result.message); await reload();
    } catch (e) { setNotice(e instanceof Error ? e.message : "Unable to update job status."); }
    finally { setBusy(""); }
  }
  return <main className="ca-page ca-page-container sa-admin-page">
    <section className="ca-heading"><div><span className="ca-eyebrow">Home service operations</span><h1>{initialView === "past" ? "Past service orders" : initialView === "requests" ? "Appointment-change requests" : initialView === "complaints" ? "Booking complaints" : "Current service orders"}</h1>
      <p>Review requested appointment-time changes, correct visit status, or transfer jobs. Providers manage their own normal working hours; only changes to booked appointments need approval.</p></div>
      <div className="ca-actions"><Link className="ca-button secondary" to="/admin">Dashboard</Link><Link className="ca-button secondary" to="/admin/services/providers">Providers</Link><Link className="ca-button secondary" to="/admin/services">Catalogue</Link></div></section>
    <nav className="sa-ops-tabs" aria-label="Service order views">
      <Link className={initialView === "current" ? "selected" : ""} to="/admin/services/jobs/current">Current orders</Link>
      <Link className={initialView === "past" ? "selected" : ""} to="/admin/services/jobs/past">Past orders</Link>
      <Link className={initialView === "requests" ? "selected" : ""} to="/admin/services/jobs/requests">Reschedule requests {pendingRequests.length > 0 && <span>{pendingRequests.length}</span>}</Link>
      <Link className={initialView === "complaints" ? "selected" : ""} to="/admin/services/jobs/complaints">Complaints {openComplaints.length > 0 && <span>{openComplaints.length}</span>}</Link>
    </nav>
    {notice && <p className="ca-alert info" role="status">{notice}</p>}
    {initialView !== "requests" && initialView !== "complaints" && <section className="ca-form-card" style={{ marginBottom: 17 }}><label>Filter booking status <select value={status} onChange={e => setStatus(e.target.value)}>
      <option value="all">All statuses</option><option value="requested">Requested</option><option value="accepted">Accepted</option><option value="on_the_way">On the way</option><option value="arrived">Arrived</option><option value="in_progress">Work started</option><option value="completed">Completed</option><option value="declined">Declined</option><option value="cancelled">Cancelled</option>
    </select></label></section>}
    {(initialView === "requests" || initialView === "current") && pendingRequests.length > 0 && <section className="ca-catalog-card" style={{marginBottom: 18}}>
      <h2>Appointment change requests</h2>
      {pendingRequests.map(req => <div key={req.id} className="ca-form-card">
        <strong>{req.service_name}</strong><p>Current time: {dateStr(bookings.find(job => job.id === req.booking_id)?.appointment_at)} · Requested time: {dateStr(req.requested_at)}</p><p>Reason: {req.reason}</p>
        <div className="ca-actions"><button type="button" className="ca-button primary small" disabled={Boolean(busy)} onClick={() => void reviewTime(req.id, "approved")}>Approve time change</button>
          <button type="button" className="ca-button secondary small" disabled={Boolean(busy)} onClick={() => void reviewTime(req.id, "rejected")}>Reject</button></div></div>)}
    </section>}
    {loading ? <section className="ca-loading">Loading jobs…</section> : list.length === 0 ? <section className="ca-empty">No matching jobs.</section> : <section className="ca-catalog-list">
      {list.map(job => {
        const candidates = providers.filter(p => p.id !== job.provider_id && p.status === "approved"
          && p.verification_status === "COMPLETED" && p.service_accepting_bookings !== false
          && (job.item_ids || [job.item_id]).every(id => p.service_item_ids.includes(id)));
        const hasOpenIssue = complaints.some(c => c.booking_id === job.id && ["open", "in_progress"].includes(c.status));
        const mayReassign = ["requested", "accepted", "on_the_way", "declined"].includes(job.status) ||
          (["arrived", "in_progress"].includes(job.status) && hasOpenIssue);
        return <article className="ca-catalog-card" key={job.id}><div className="ca-catalog-header"><div>
          <span className="ca-eyebrow">{job.status.replaceAll("_", " ").toUpperCase()}</span><h2>{job.service_name}</h2>
          <GroupedServiceWorks booking={job}/>
          <p><strong>Appointment:</strong> {dateStr(job.appointment_at)} · <strong>Total service charge:</strong> {money(job.amount_paise)}</p>
          <p><strong>Payment option:</strong> {job.payment_mode || "full"} · <strong>Payment status:</strong> {job.payment_status || "unknown"}</p><p>Online paid: {money(job.online_paid_paise)} · Workplace paid: {money(job.workplace_paid_paise)} · Remaining: {money(job.remaining_paise)}</p>
          <p>Travel started: {dateStr(job.travel_started_at)} · Arrived: {dateStr(job.arrived_at)} · Work started: {dateStr(job.work_started_at)} · Completed: {dateStr(job.work_completed_at)}</p>
          <p><strong>Customer:</strong> {job.customer_name || "Customer"}{job.contact_available && job.customer_phone ? ` · ${job.customer_phone}` : ""}</p>
          <p><strong>Address:</strong> {job.address}</p><p><strong>Assigned to:</strong> {job.provider_name || job.provider_id}{job.contact_available && job.provider_phone ? <> · <a href={`tel:${job.provider_phone}`}>{job.provider_phone}</a></> : null}</p>
          {job.directions_available && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`} target="_blank" rel="noopener noreferrer">Get directions</a>}
        </div></div>
        {complaints.filter(report => report.booking_id === job.id).map(report => <section key={report.id} className="ca-form-card" style={{marginTop: 14}}>
          <p><strong>Complaint from {report.requester_role === "user" ? "customer" : "service provider"}:</strong> {report.subject} · <b>{report.status.replaceAll("_", " ")}</b></p>
          <p>{report.description}</p>
          {report.admin_response && <p><strong>Admin response:</strong> {report.admin_response}</p>}
          {!["resolved", "closed"].includes(report.status) && <div className="ca-actions">
            <button type="button" className="ca-button secondary small" disabled={Boolean(busy)} onClick={() => void reviewComplaint(report.id, "in_progress")}>Mark in progress / Reply</button>
            <button type="button" className="ca-button primary small" disabled={Boolean(busy)} onClick={() => void reviewComplaint(report.id, "resolved")}>Resolve complaint</button>
            <button type="button" className="ca-button secondary small" disabled={Boolean(busy)} onClick={() => void reviewComplaint(report.id, "closed")}>Close</button>
          </div>}
        </section>)}
        {!["completed", "cancelled", "in_progress"].includes(job.status) && <div className="ca-form-card" style={{marginTop: 14}}>
          <label>Admin / manager visit status update<select value={adminStatuses[job.id] || ""} onChange={e => setAdminStatuses(old => ({...old, [job.id]: e.target.value}))}>
            <option value="">Choose new visit status</option>{["requested", "accepted", "on_the_way", "arrived", "declined"].map(value => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}
          </select></label><button className="ca-button secondary small" type="button" disabled={!adminStatuses[job.id] || Boolean(busy)} onClick={() => void overrideStatus(job.id)}>Apply with reason</button>
        </div>}
        {mayReassign && <form className="ca-form-card" onSubmit={e => void reassign(e, job)} style={{ marginTop: 16 }}>
          <div className="ca-two-column"><label>Reassign to
            <select required value={selected[job.id] || ""} onChange={e => setSelected(prev => ({ ...prev, [job.id]: e.target.value }))}>
              <option value="">Select an approved professional</option>{candidates.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}
            </select></label><label>Reassignment reason<input required minLength={10} maxLength={500} value={reasons[job.id] || ""} onChange={e => setReasons(prev => ({ ...prev, [job.id]: e.target.value }))} placeholder="Reason for moving this customer booking"/></label></div>
          {(["arrived", "in_progress"].includes(job.status) && hasOpenIssue) && <label>New appointment for replacement provider (required)
            <input type="datetime-local" required value={newTimes[job.id] || ""} onChange={e => setNewTimes(old => ({ ...old, [job.id]: e.target.value }))}/>
            <small>On-site emergency reassignment resets the visit to Requested at this new time. Resolve any partial work charges or refunds separately.</small>
          </label>}
          <div className="ca-actions"><button type="submit" disabled={busy === job.id || !candidates.length || !selected[job.id] || (reasons[job.id] || "").trim().length < 10 || (["arrived", "in_progress"].includes(job.status) && (!newTimes[job.id] || new Date(newTimes[job.id]).getTime() <= Date.now() + 10 * 60_000))} className="ca-button primary">{busy === job.id ? "Transferring…" : "Reassign booking"}</button>
            {!candidates.length && <small>No other verified professional is assigned this service. Assign one first.</small>}</div>
        </form>}
      </article>;
      })}
    </section>}
  </main>;
}
