import { GroupedServiceWorks } from "../components/GroupedServiceWorks";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, CalendarClock, CheckCircle2, ChevronDown, Clock3, Phone,
  CreditCard, History, MapPin, RefreshCw, ShieldCheck, Wrench, XCircle,
} from "lucide-react";
import { ServiceBookingComplaint } from "../components/ServiceBookingComplaint";
import { getJwtAuthIdentity } from "../lib/jwtAuth";
import { serviceRequest, type ServiceBooking } from "../services/serviceMarketplaceApi";
import "../styles/service-marketplace.css";
import "../styles/service-customer-bookings.css";

type Filter = "all" | "upcoming" | "completed" | "cancelled";
type BookingEvent = {
  action: string;
  from_status?: string | null;
  to_status?: string | null;
  note?: string;
  created_at: string;
};

const progress = ["requested", "accepted", "on_the_way", "arrived", "in_progress", "completed"];
const labels: Record<string, string> = {
  requested: "Booking placed", accepted: "Professional accepted", on_the_way: "On the way",
  arrived: "Arrived at address", in_progress: "Service in progress", completed: "Completed",
  declined: "Provider declined", cancelled: "Cancelled",
};
const formatDate = (value?: string | null) => {
  if (!value) return "Not yet scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not yet scheduled" : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};
const formatMoney = (paise: number | null | undefined) =>
  paise == null ? "Not recorded" : `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

export function CustomerServiceBookingsPage() {
  const [params] = useSearchParams();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [notCustomer, setNotCustomer] = useState(false);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [csrf, setCsrf] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historyById, setHistoryById] = useState<Record<string, BookingEvent[]>>({});
  const [openHistory, setOpenHistory] = useState<Record<string, boolean>>({});
  const [historyLoadingId, setHistoryLoadingId] = useState("");
  const [timeRequest, setTimeRequest] = useState<Record<string, { when: string; reason: string }>>({});
  const [savingId, setSavingId] = useState("");
  const [visitCodes, setVisitCodes] = useState<Record<string, {otp:string;expires_at:string;stage:string}>>({});
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});
  async function requestVisitCode(booking: ServiceBooking, stage: "start" | "end") {
    setSavingId(booking.id); setError("");
    try {
      const code = await serviceRequest<{otp:string;expires_at:string}>(`/react/api/services/bookings/${encodeURIComponent(booking.id)}/otp`, csrf,
        {stage, payment_acknowledged: acknowledged[booking.id] === true, amount_paise: booking.remaining_paise || 0});
      setVisitCodes(old => ({...old,[booking.id]: {...code,stage}}));
    } catch (e) {setError(e instanceof Error ? e.message : "Unable to generate OTP.");}
    finally {setSavingId("");}
  }

  const refresh = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const result = await serviceRequest<{ bookings: ServiceBooking[]; csrf_token: string }>("/react/api/services/bookings");
      setBookings(result.bookings || []);
      setCsrf(result.csrf_token || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load your service bookings.");
    } finally {
      if (showSpinner) setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const identity = await getJwtAuthIdentity();
        if (!active) return;
        setAuthenticated(identity.authenticated);
        setNotCustomer(Boolean(identity.authenticated && identity.user?.role !== "user"));
        if (identity.authenticated && identity.user?.role === "user") await refresh();
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Unable to check your login.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (!authenticated || notCustomer) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authenticated, notCustomer, refresh]);

  const counts = useMemo(() => ({
    all: bookings.length,
    upcoming: bookings.filter(booking => !["completed", "cancelled", "declined"].includes(booking.status)).length,
    completed: bookings.filter(booking => booking.status === "completed").length,
    cancelled: bookings.filter(booking => ["cancelled", "declined"].includes(booking.status)).length,
  }), [bookings]);
  const visible = useMemo(() => bookings.filter(booking =>
    filter === "all" || (filter === "upcoming" ? !["completed", "cancelled", "declined"].includes(booking.status)
      : filter === "cancelled" ? ["cancelled", "declined"].includes(booking.status) : booking.status === "completed")
  ), [bookings, filter]);

  async function toggleHistory(id: string) {
    if (openHistory[id]) { setOpenHistory(current => ({ ...current, [id]: false })); return; }
    setOpenHistory(current => ({ ...current, [id]: true }));
    if (Object.prototype.hasOwnProperty.call(historyById, id)) return;
    setHistoryLoadingId(id);
    try {
      const result = await serviceRequest<{ events: BookingEvent[] }>(`/react/api/services/bookings/${encodeURIComponent(id)}/history`);
      setHistoryById(current => ({ ...current, [id]: result.events || [] }));
    } catch (e) {
      setOpenHistory(current => ({ ...current, [id]: false }));
      setError(e instanceof Error ? e.message : "Unable to load booking updates.");
    } finally {
      setHistoryLoadingId("");
    }
  }

  async function requestNewTime(booking: ServiceBooking) {
    const data = timeRequest[booking.id];
    if (!data?.when || data.reason.trim().length < 10) return;
    const date = new Date(data.when);
    if (Number.isNaN(date.getTime()) || date.getTime() < Date.now() + 10 * 60_000) {
      setError("Select an appointment at least 10 minutes in the future.");
      return;
    }
    setSavingId(booking.id);
    setError("");
    setNotice("");
    try {
      const result = await serviceRequest<{ message: string }>(
        `/react/api/services/bookings/${encodeURIComponent(booking.id)}/request-time`, csrf,
        { appointment_at: date.toISOString(), reason: data.reason.trim() },
      );
      setNotice(result.message || "Time-change request sent for admin review.");
      setTimeRequest(current => ({ ...current, [booking.id]: { when: "", reason: "" } }));
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to request a new appointment time.");
    } finally { setSavingId(""); }
  }

  const filterOptions: { id: Filter; name: string }[] = [
    { id: "all", name: "All" }, { id: "upcoming", name: "Upcoming" },
    { id: "completed", name: "Completed" }, { id: "cancelled", name: "Cancelled / declined" },
  ];

  return <div className="uc-home uc-customer-bookings">
    <header className="uc-nav">
      <Link to="/home-services" className="uc-brand"><span className="uc-brand-symbol">✳</span><span>Mana<span className="uc-brand-accent">Rover</span><small>MY SERVICE BOOKINGS</small></span></Link>
      <nav className="uc-my-bookings-nav" aria-label="Bookings navigation">
        <Link to="/home-services"><ArrowLeft size={17}/> Explore services</Link>
        <Link to="/dashboard">My account</Link>
      </nav>
    </header>
    <main className="uc-container uc-booking-page-content">
      <div className="uc-booking-heading"><div>
        <div className="uc-eyebrow"><CalendarClock size={16}/> YOUR APPOINTMENTS</div>
        <h1>My Bookings</h1><p>Track your home-service appointments, professional visits and payments in one place.</p>
      </div>{authenticated && !notCustomer && <button className="uc-booking-refresh" type="button" disabled={refreshing} onClick={() => void refresh(true)}><RefreshCw size={17} className={refreshing ? "uc-spinning" : ""}/> Refresh</button>}</div>
      {params.get("booking") === "success" && <div role="status" className="uc-success-banner"><CheckCircle2 size={20}/> Your booking history is below. Payment and visit statuses are verified against your account.</div>}
      {notice && <div role="status" className="uc-success-banner"><CheckCircle2 size={19}/>{notice}<button aria-label="Dismiss message" type="button" onClick={() => setNotice("")}>×</button></div>}
      {error && <div role="alert" className="uc-error-banner">{error}<button aria-label="Dismiss error" type="button" onClick={() => setError("")}>×</button></div>}
      {loading ? <div className="uc-booking-state">Loading your bookings…</div>
      : !authenticated ? <section className="uc-booking-state"><ShieldCheck size={42}/><h2>Sign in to see your bookings</h2><p>Your service bookings are linked to your verified customer account.</p><Link className="uc-primary-button" to="/react/login?next=%2Fmy-bookings">Log in to view bookings <ArrowRight size={17}/></Link></section>
      : notCustomer ? <section className="uc-booking-state"><h2>Customer bookings</h2><p>This page is for customers. Professionals can manage assigned visits from their dashboard.</p><Link className="uc-primary-button" to="/seller/services">Provider dashboard</Link></section>
      : <>
        <div className="uc-booking-filter-row" role="group" aria-label="Filter bookings">
          {filterOptions.map(option => <button key={option.id} type="button" className={filter === option.id ? "active" : ""} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>{option.name}<span>{counts[option.id]}</span></button>)}
        </div>
        {visible.length === 0 ? <section className="uc-booking-state"><Wrench size={39}/><h2>{bookings.length ? "No bookings in this category" : "No service bookings yet"}</h2><p>{bookings.length ? "Choose another filter to see your bookings." : "Your confirmed service visits will appear here after checkout."}</p><Link className="uc-primary-button" to="/home-services">Explore home services <ArrowRight size={17}/></Link></section>
        : <div className="uc-booking-cards">{visible.map(booking => {
          const currentStep = progress.indexOf(booking.status);
          const request = timeRequest[booking.id] || { when: "", reason: "" };
          const canReschedule = ["requested", "accepted", "on_the_way"].includes(booking.status);
          return <article key={booking.id} className="uc-booking-card">
            <div className="uc-booking-card-head"><div><span className="uc-booking-reference">Booking #{booking.id.slice(0, 8).toUpperCase()}</span><h2>{booking.service_name || "Home service"}</h2><span className="uc-booking-created">Placed {formatDate(booking.created_at)}</span></div><span className={`uc-booking-status status-${booking.status}`}>{labels[booking.status] || booking.status_label || booking.status.replaceAll("_", " ")}</span></div>
            <GroupedServiceWorks booking={booking}/>
            <div className="uc-booking-info-grid">
              <div><CalendarClock size={18}/><span><small>Appointment</small><strong>{formatDate(booking.appointment_at)}</strong></span></div>
              <div><Wrench size={18}/><span><small>Professional</small><strong>{booking.provider_name || "Awaiting assignment"}</strong></span></div>
              {booking.contact_available && booking.provider_phone && <div className="uc-booking-contact"><Phone size={18}/><span><small>Professional contact · during visit only</small><strong><a href={`tel:${booking.provider_phone}`}>{booking.provider_phone}</a></strong></span></div>}
              <div><CreditCard size={18}/><span><small>{booking.pricing_mode === "consultation" ? "Consultation fee" : booking.pricing_mode === "visit" ? "Visit fee" : "Service amount"}</small><strong>{formatMoney(booking.amount_paise)}<em>{booking.payment_status === "paid" ? " · Paid" : booking.payment_status === "partial" ? " · Partially paid" : booking.payment_status === "pending" ? " · Pending" : ""}</em></strong></span></div>
              <div><MapPin size={18}/><span><small>Service address</small><strong>{booking.address || "Address not available"}</strong></span></div>
            </div>
            <div className="uc-booking-fee-note"><strong>Payment: {booking.payment_mode === "workplace" ? "Pay at workplace" : booking.payment_mode === "partial" ? "Partial payment" : "Full online payment"}</strong><p>Online paid: {formatMoney(booking.online_paid_paise)} · Workplace paid: {formatMoney(booking.workplace_paid_paise)} · Remaining: {formatMoney(booking.remaining_paise)}</p></div>
            {(booking.status === "arrived" || booking.status === "in_progress") && <div className="uc-booking-fee-note" style={{padding:16}}>
              <h3>{booking.status === "arrived" ? "Start work OTP" : "Completion OTP"}</h3>
              <p>{booking.status === "arrived" ? "Generate the OTP only when your professional has arrived and you are ready for work to begin." : "Generate the OTP only once all works in this visit are complete and you are satisfied."}</p>
              {booking.status === "in_progress" && (booking.remaining_paise || 0) > 0 && <label style={{display:"flex",gap:8,alignItems:"center",margin:"12px 0"}}><input type="checkbox" checked={Boolean(acknowledged[booking.id])} onChange={e => setAcknowledged(old => ({...old,[booking.id]:e.target.checked}))}/>I confirm that I paid {formatMoney(booking.remaining_paise)} directly to the professional at the workplace.</label>}
              <button type="button" className="uc-primary-button" disabled={savingId === booking.id || (booking.status === "in_progress" && (booking.remaining_paise || 0) > 0 && !acknowledged[booking.id])} onClick={() => void requestVisitCode(booking,booking.status === "arrived" ? "start" : "end")}>Generate {booking.status === "arrived" ? "start" : "completion"} OTP</button>
              {visitCodes[booking.id]?.stage === (booking.status === "arrived" ? "start" : "end") && <p style={{fontSize:18,marginTop:12}}><strong>{visitCodes[booking.id].otp}</strong> · Expires {formatDate(visitCodes[booking.id].expires_at)}. Share only with your assigned professional.</p>}
            </div>}
            {booking.pricing_mode && booking.pricing_mode !== "fixed" && <div className="uc-booking-fee-note">Only the {booking.pricing_mode === "consultation" ? "consultation" : "visit / inspection"} fee is included. Additional work and materials are quoted separately.</div>}
            {currentStep >= 0 ? <div className="uc-booking-progress" aria-label="Booking progress">{progress.map((step, index) => <span key={step} className={index <= currentStep ? "reached" : ""} title={labels[step]}><span/>{index === currentStep && <small>{labels[step]}</small>}</span>)}</div> : <div className="uc-booking-interrupted"><XCircle size={17}/> This visit was {booking.status === "declined" ? "declined by the professional" : "cancelled"}. Contact support for assistance.</div>}
            <div className="uc-booking-card-footer"><button type="button" onClick={() => void toggleHistory(booking.id)} aria-expanded={Boolean(openHistory[booking.id])}><History size={17}/> Visit updates <ChevronDown size={16}/></button><Link to="/support/tickets">Need help? <ArrowRight size={15}/></Link></div>
            {openHistory[booking.id] && <div className="uc-booking-history" aria-label="Visit updates">{historyLoadingId === booking.id ? "Loading updates…" : !(historyById[booking.id] || []).length ? <p>No status updates recorded yet.</p> : (historyById[booking.id] || []).map((entry, index) => <div key={`${index}-${entry.created_at}`}><span className="uc-history-dot"/><div><strong>{labels[entry.to_status || ""] || (entry.to_status || entry.action || "Update").replaceAll("_", " ")}</strong><small>{formatDate(entry.created_at)}</small>{entry.note && <p>{entry.note}</p>}</div></div>)}</div>}
            {booking.pending_time_change && <p className="uc-booking-pending"><Clock3 size={15}/> An appointment-time change is awaiting admin/manager review. The original booking time remains active.</p>}
            <ServiceBookingComplaint bookingId={booking.id} csrfToken={csrf}/>
            {canReschedule && <details className="uc-booking-time-change"><summary>Request a different appointment time</summary><div className="uc-booking-time-fields"><label>Preferred date and time<input type="datetime-local" value={request.when} onChange={event => setTimeRequest(prev => ({ ...prev, [booking.id]: { ...request, when: event.target.value } }))}/></label><label>Reason for requesting a change<input maxLength={500} minLength={10} placeholder="Explain the reason (at least 10 characters)" value={request.reason} onChange={event => setTimeRequest(prev => ({ ...prev, [booking.id]: { ...request, reason: event.target.value } }))}/></label><button type="button" disabled={Boolean(booking.pending_time_change) || savingId === booking.id || !request.when || request.reason.trim().length < 10} onClick={() => void requestNewTime(booking)}>{savingId === booking.id ? "Sending request…" : "Request approval"}</button></div><small>Only an admin or manager can approve appointment changes. Your existing time stays booked until approval.</small></details>}
          </article>;
        })}</div>}
      </>}
    </main>
  </div>;
}
