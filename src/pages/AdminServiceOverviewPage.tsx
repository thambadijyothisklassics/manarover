import { SERVICE_SETTINGS_EVENT } from "../services/serviceSettings";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { BellRing, CalendarClock, CheckCircle2, ClipboardList, RefreshCw, Users, Wrench } from "lucide-react";
import { serviceRequest, type ServiceBooking } from "../services/serviceMarketplaceApi";
import type { BookingComplaint } from "../components/ServiceBookingComplaint";
import { adminServiceApi } from "../services/adminServiceCatalogApi";
import "../styles/core-admin.css";
import "../styles/service-admin-theme.css";
import "../styles/service-admin-overview.css";

type TimeRequest = {
  id: string; booking_id: string; service_name: string; requested_at: string;
  reason: string; status: string; created_at?: string; requester_id?: string;
};
const CLOSED = new Set(["completed", "cancelled"]);
const formatTime = (value?: string | null) => {
  if (!value) return "Not specified";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not specified" : date.toLocaleString("en-IN", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata",
  });
};

/** Service-first admin/manager landing page. Product-commerce tools remain at their own URLs. */
export function AdminServiceOverviewPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [requests, setRequests] = useState<TimeRequest[]>([]);
  const [complaints, setComplaints] = useState<BookingComplaint[]>([]);
  const [csrf, setCsrf] = useState("");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const reload = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true);
    try {
      const [bookingResult, timeResult, reports, settings] = await Promise.all([
        serviceRequest<{ bookings: ServiceBooking[]; csrf_token: string }>("/react/api/services/bookings"),
        serviceRequest<{ requests: TimeRequest[] }>("/react/api/services/booking-time-requests"),
        serviceRequest<{ complaints: BookingComplaint[] }>("/react/api/services/complaints"),
        serviceRequest<{ enabled: boolean }>("/react/api/services/settings"),
      ]);
      setEnabled(settings.enabled);
      setBookings(bookingResult.bookings || []);
      setRequests(timeResult.requests || []);
      setComplaints(reports.complaints || []);
      setCsrf(bookingResult.csrf_token);
      setError("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Unable to load service operations.";
      if (/sign in|access denied|unauthori[sz]ed/i.test(message)) {
        navigate(`/react/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
      } else setError(message);
    } finally { setLoading(false); }
  }, [location.pathname, navigate]);

  useEffect(() => {
    void reload(true);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, 20_000);
    const focusRefresh = () => { void reload(); };
    window.addEventListener("focus", focusRefresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", focusRefresh); };
  }, [reload]);

  const pending = useMemo(() => requests.filter(item => item.status === "pending"), [requests]);
  const openComplaints = useMemo(() => complaints.filter(item => ["open", "in_progress"].includes(item.status)), [complaints]);
  const current = useMemo(() => bookings.filter(item => !CLOSED.has(item.status)), [bookings]);
  const past = useMemo(() => bookings.filter(item => CLOSED.has(item.status)), [bookings]);
  const needsAttention = current.filter(item => ["requested", "declined"].includes(item.status));

  async function review(requestId: string, decision: "approved" | "rejected") {
    const reason = window.prompt(`Reason for ${decision === "approved" ? "approving" : "rejecting"} this time change (at least 10 characters):`);
    if (!reason || reason.trim().length < 10) return;
    setBusy(requestId); setNotice("");
    try {
      const result = await serviceRequest<{ message: string }>(
        `${adminServiceApi}/booking-time-requests/${encodeURIComponent(requestId)}/review`,
        csrf, { decision, reason: reason.trim() },
      );
      setNotice(result.message || "Appointment request reviewed.");
      await reload();
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Unable to review appointment change."); }
    finally { setBusy(""); }
  }

  async function toggleMarketplace() {
    if (enabled === null || !csrf) return;
    setBusy("marketplace"); setNotice("");
    try {
      const result = await serviceRequest<{enabled: boolean}>(`${adminServiceApi}/settings`, csrf, {enabled: !enabled});
      setEnabled(result.enabled); window.dispatchEvent(new Event(SERVICE_SETTINGS_EVENT));
      setNotice(result.enabled ? "Home services enabled." : "New bookings paused. Existing service jobs remain available.");
    } catch (cause) { setNotice(cause instanceof Error ? cause.message : "Unable to update marketplace."); }
    finally { setBusy(""); }
  }
  return <main className="ca-page ca-page-container sa-admin-page sa-ops-dashboard">
    <section className="ca-heading">
      <div><span className="ca-eyebrow">Home service operations</span><h1>Admin dashboard</h1>
        <p>Manage customer visits, review appointment-change notifications, and reassign professionals from one place.</p>
      </div>
      <div className="ca-actions"><button className="ca-button secondary" type="button" onClick={() => void reload(true)} disabled={loading}><RefreshCw size={15}/> Refresh</button>
        <Link className="ca-button secondary" to="/admin/services/payouts">Provider payouts</Link><Link className="ca-button primary" to="/admin/services/jobs/current">Current bookings</Link></div>
    </section>
    <section className="ca-feature-card"><h2>Marketplace availability</h2><p>{enabled === null ? "Checking status…" : enabled ? "Home services are enabled for customers." : "New service bookings are paused."} Existing jobs and payment confirmations stay available.</p><button type="button" className="ca-button primary" disabled={enabled === null || !csrf || Boolean(busy)} onClick={() => void toggleMarketplace()}>{enabled ? "Disable new service bookings" : "Enable home services"}</button></section>
    {error && <div className="ca-alert danger" role="alert">{error}</div>}
    {notice && <div className="ca-alert info" role="status">{notice}</div>}
    {loading ? <div className="ca-loading">Loading service bookings…</div> : <>
      <section className="sa-ops-stats" aria-label="Booking summary">
        <Link to="/admin/services/jobs/current"><ClipboardList/><strong>{current.length}</strong><span>Current orders</span></Link>
        <Link to="/admin/services/jobs/past"><CheckCircle2/><strong>{past.length}</strong><span>Past orders</span></Link>
        <Link to="/admin/services/jobs/requests" className={pending.length ? "needs-review" : ""}><BellRing/><strong>{pending.length}</strong><span>Reschedule alerts</span></Link>
        <Link to="/admin/services/jobs/current"><CalendarClock/><strong>{needsAttention.length}</strong><span>Jobs requiring action</span></Link>
        <Link to="/admin/services/jobs/complaints" className={openComplaints.length ? "needs-review" : ""}><BellRing/><strong>{openComplaints.length}</strong><span>Open service complaints</span></Link>
      </section>
      <section className="ca-catalog-card sa-ops-notifications" aria-live="polite">
        <div className="sa-ops-section-title"><div><span className="ca-eyebrow">Approval notifications</span><h2><BellRing size={21}/> Booking time-change requests {pending.length > 0 && <span className="sa-ops-count">{pending.length}</span>}</h2>
          <p>Providers and customers can request a different appointment. Only admin or complaint manager approval changes the booked time.</p></div>
          <Link className="ca-button secondary small" to="/admin/services/jobs/requests">Open request queue</Link></div>
        {pending.length === 0 ? <p className="sa-ops-empty">No pending appointment-time changes.</p> :
          <div className="sa-ops-request-list">{pending.slice(0, 8).map(item => {
            const job = bookings.find(booking => booking.id === item.booking_id);
            return <article key={item.id} className="sa-ops-request">
              <div><strong>{item.service_name}</strong><p>Requested by: {job?.provider_id === item.requester_id ? "Professional" : job?.customer_id === item.requester_id ? "Customer" : "Account holder"} · Current: {formatTime(job?.appointment_at)} · Requested: <b>{formatTime(item.requested_at)}</b></p>
                <small>{item.reason}</small></div>
              <div className="ca-actions"><button className="ca-button primary small" type="button" disabled={Boolean(busy)} onClick={() => void review(item.id, "approved")}>Approve</button>
                <button className="ca-button secondary small" type="button" disabled={Boolean(busy)} onClick={() => void review(item.id, "rejected")}>Reject</button></div>
            </article>;
          })}</div>}
      </section>
      <section className="ca-catalog-card sa-ops-notifications">
        <div className="sa-ops-section-title"><div><span className="ca-eyebrow">Service complaints</span><h2>Customer and provider issues ({openComplaints.length})</h2><p>Admins and complaint managers can review reports, reply and reassign eligible professionals.</p></div><Link className="ca-button secondary small" to="/admin/services/jobs/complaints">Manage complaints</Link></div>
        {openComplaints.length ? openComplaints.slice(0,5).map(report => <p key={report.id}><strong>{report.service_name || "Service"}</strong> · {report.subject} · {report.status.replaceAll("_", " ")}</p>) : <p>No open service complaints.</p>}
      </section>
      <section className="ca-catalog-card">
        <div className="sa-ops-section-title"><div><span className="ca-eyebrow">Latest service bookings</span><h2>Current orders</h2></div>
          <Link className="ca-button secondary small" to="/admin/services/jobs/current">View all current orders</Link></div>
        {current.length ? <div className="sa-ops-order-list">{current.slice(0, 8).map(job => <article key={job.id}>
          <div><strong>{job.service_name}</strong><small>{formatTime(job.appointment_at)} · {job.provider_name || "Awaiting provider"}</small></div>
          <span className="sa-ops-state">{job.status.replaceAll("_", " ")}{job.pending_time_change ? " · Reschedule requested" : ""}</span>
        </article>)}</div> : <p className="sa-ops-empty">No current bookings.</p>}
      </section>
      <section className="sa-ops-shortcuts" aria-label="Service management links">
        <Link to="/admin/services/providers"><Users/><span>Service providers</span></Link>
        <Link to="/admin/services"><Wrench/><span>Categories &amp; service items</span></Link>
        <Link to="/admin/seller-verifications"><CheckCircle2/><span>Provider KYC</span></Link>
        <Link to="/admin/accounts"><Users/><span>Account approvals</span></Link>
      </section>
    </>}
  </main>;
}
