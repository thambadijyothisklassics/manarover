import { GroupedServiceWorks } from "../components/GroupedServiceWorks";
import { ServiceLocationKycPanel } from "../components/ServiceLocationKycPanel";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CalendarDays, CheckCircle2, ClipboardList, Clock3, MapPin, Phone, Plus, ShieldCheck, ToggleLeft, ToggleRight, Truck, Wrench } from "lucide-react";
import { ServiceBookingComplaint } from "../components/ServiceBookingComplaint";
import { serviceRequest, type ServiceBooking, type ServiceCategory } from "../services/serviceMarketplaceApi";
import "../styles/service-provider-ops.css";

type Hours = Record<string, { enabled: boolean; start: string; end: string }>;
type TimeOff = { id: string; start_at: string; end_at: string; reason: string };
type ServiceProfile = {
  service_item_ids: string[]; verification_status: string; kyc_policy: string;
  enabled_items: Record<string, boolean>; accepting_bookings: boolean;
  working_hours: Hours; time_off: TimeOff[]; timezone: string;
  service_requests?: { id: string; message: string; created_at: string; status: string }[];
};
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const nextStep: Record<string, { status: string; label: string }> = {
  requested: { status: "accepted", label: "Accept booking" },
  accepted: { status: "on_the_way", label: "Start travelling" },
  on_the_way: { status: "arrived", label: "Arrived at customer" },
  arrived: { status: "in_progress", label: "Verify OTP & start work" },
  in_progress: { status: "completed", label: "Verify OTP & complete" },
};
const pretty = (status: string) => status.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
const money = (value?: number | null) => `₹${((value || 0) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const dateFmt = (value?: string | null) => value ? new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) : "Time not set";
// datetime-local inputs are explicitly interpreted as India Standard Time.
const toIso = (value: string) => new Date(`${value}:00+05:30`).toISOString();

/** Home-service professionals have a separate, minimal portal from product sellers. */
export function SellerServiceProfilePage({ view = "dashboard" }: { view?: "dashboard" | "current" | "past" }) {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [profile, setProfile] = useState<ServiceProfile | null>(null);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [csrf, setCsrf] = useState("");
  const [hours, setHours] = useState<Hours>({});
  const [blockStart, setBlockStart] = useState("");
  const [blockEnd, setBlockEnd] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [addonRequest, setAddonRequest] = useState("");
  const [timeRequests, setTimeRequests] = useState<Record<string, { when: string; reason: string }>>({});
  const [bookingTimeChanges, setBookingTimeChanges] = useState<Array<{id: string; booking_id: string; status: string; requested_at: string; reason: string; review_note?: string}>>([]);
  const [working, setWorking] = useState("");
  const [visitOtps, setVisitOtps] = useState<Record<string,string>>({});
  const [cashReceived, setCashReceived] = useState<Record<string,boolean>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (preserveHourEdits = false) => {
    try {
      const [catalog, info, jobs, changes] = await Promise.all([
        serviceRequest<{ categories: ServiceCategory[] }>("/react/api/services/catalog"),
        serviceRequest<ServiceProfile & { success: boolean }>("/react/api/seller/services"),
        serviceRequest<{ bookings: ServiceBooking[]; csrf_token: string }>("/react/api/services/bookings"),
        serviceRequest<{ requests: Array<{id: string; booking_id: string; status: string; requested_at: string; reason: string; review_note?: string}> }>("/react/api/services/booking-time-requests"),
      ]);
      setCategories(catalog.categories);
      setProfile(info);
      setHours(current => preserveHourEdits ? current : info.working_hours);
      setBookings(jobs.bookings);
      setBookingTimeChanges(changes.requests || []);
      setCsrf(jobs.csrf_token);
    } catch (error) {
      const explanation = error instanceof Error ? error.message : "Could not load service-provider dashboard.";
      if (/sign in/i.test(explanation)) navigate("/", { replace: true });
      else setMessage(explanation);
    } finally { setLoading(false); }
  }, [navigate]);
  useEffect(() => { void refresh(); }, [refresh]);
  // Refresh jobs quietly; leave partially edited working-hours fields untouched.
  useEffect(() => {
    const handle = window.setInterval(() => {
      void Promise.all([
        serviceRequest<{ bookings: ServiceBooking[] }>("/react/api/services/bookings"),
        serviceRequest<{ requests: typeof bookingTimeChanges }>("/react/api/services/booking-time-requests"),
      ]).then(([jobs, changes]) => { setBookings(jobs.bookings); setBookingTimeChanges(changes.requests || []); })
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(handle);
  }, []);

  const assigned = useMemo(() => categories.flatMap(cat => cat.items
    .filter(item => (profile?.service_item_ids || []).includes(item.id))
    .map(item => ({ ...item, category_name: cat.name }))), [categories, profile]);
  const upcoming = bookings.filter(job => !["completed", "declined", "cancelled"].includes(job.status));
  const currentJobs = bookings.filter(job => !["completed", "declined", "cancelled"].includes(job.status));
  const pastJobs = bookings.filter(job => ["completed", "declined", "cancelled"].includes(job.status));
  const displayedJobs = view === "past" ? pastJobs : currentJobs;
  const completed = bookings.filter(job => job.status === "completed");
  const workingHoursChanged = Boolean(profile) && JSON.stringify(hours) !== JSON.stringify(profile?.working_hours);

  async function update(path: string, body: unknown, key: string) {
    setWorking(key); setMessage("");
    try {
      const response = await serviceRequest<{ message: string }>(path, csrf, body);
      setMessage(response.message);
      await refresh(key !== "hours");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save changes."); }
    finally { setWorking(""); }
  }
  const availabilityPath = "/react/api/seller/services/availability";
  function addBlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || !blockStart || !blockEnd) return;
    let start: string;
    let end: string;
    try { start = toIso(blockStart); end = toIso(blockEnd); }
    catch { setMessage("Choose a valid start and end date."); return; }
    void update(availabilityPath, { time_off: [...profile.time_off, {
      id: crypto.randomUUID(), start_at: start, end_at: end, reason: blockReason.trim() || "Not available",
    }] }, "timeoff");
    setBlockStart(""); setBlockEnd(""); setBlockReason("");
  }
  function requestService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void update("/react/api/seller/services/request", { message: addonRequest }, "addon");
    setAddonRequest("");
  }

  return <main className="spo-page">
    <div className="spo-container">
      <header className="spo-hero">
        <div><span className="spo-eyebrow">SERVICE PROFESSIONAL PORTAL</span><h1>{view === "current" ? "Current service orders" : view === "past" ? "Past service orders" : "My work dashboard"}</h1>
          <p>{view === "dashboard" ? "Manage assigned services and working hours. Open current orders for customer visits." : "Track customer appointments and completed service visits."}</p></div>
        <div className="spo-hero-actions"><button type="button" onClick={() => void refresh()}>Refresh</button><Link to="/seller/services">Overview</Link><Link to="/seller/earnings">Earnings &amp; Payouts</Link><Link to="/seller/payment-schedule">Payment Schedule</Link><Link to="/seller/services/orders/current">Current orders ({currentJobs.length})</Link><Link to="/seller/services/orders/past">Past orders ({pastJobs.length})</Link>{view === "dashboard" && <Link to="/seller/verification">Verification</Link>}</div>
      </header>
      {message && <div className="spo-notice" role="status">{message}</div>}
      {loading ? <div className="spo-panel">Loading your assigned work…</div> : !profile ? <div className="spo-panel">Service dashboard unavailable. Verify your service-provider login.</div> : <>
        {view === "dashboard" && <>
        <ServiceLocationKycPanel mode="provider" csrf={csrf} />
        <section className="spo-stat-grid" aria-label="Service dashboard summary">
          <div className="spo-stat"><Wrench/><strong>{assigned.length}</strong><span>Assigned services</span></div>
          <div className="spo-stat"><ClipboardList/><strong>{upcoming.length}</strong><span>Open bookings</span></div>
          <div className="spo-stat"><CheckCircle2/><strong>{completed.length}</strong><span>Completed jobs</span></div>
          <div className="spo-stat"><ShieldCheck/><strong>{pretty(profile.verification_status || "pending")}</strong><span>Verification</span></div>
        </section>

        <section className="spo-panel spo-order-shortcuts"><div className="spo-section-head"><div><span className="spo-eyebrow">MY CUSTOMER ORDERS</span><h2>Manage visits</h2><p>Open current orders to accept a booking, update customer visit status or request a change of appointment time.</p></div><ClipboardList/></div><div className="spo-order-links"><Link to="/seller/services/orders/current">Current orders <strong>{currentJobs.length}</strong></Link><Link to="/seller/services/orders/past">Past orders <strong>{pastJobs.length}</strong></Link></div></section>
        <section className="spo-panel">
          <div className="spo-section-head"><div><span className="spo-eyebrow">YOUR SERVICES</span><h2>Admin-assigned work</h2><p>Switch off a service to stop receiving new jobs for it. Existing bookings remain active.</p></div>
            <button type="button" className={`spo-switch ${profile.accepting_bookings ? "on" : ""}`}
              disabled={Boolean(working)} onClick={() => void update(availabilityPath, { accepting_bookings: !profile.accepting_bookings }, "all")}>{profile.accepting_bookings ? <ToggleRight/> : <ToggleLeft/>}{profile.accepting_bookings ? "Accepting bookings" : "Bookings paused"}</button></div>
          {assigned.length ? <div className="spo-services">{assigned.map(item => {
            const enabled = profile.enabled_items[item.id] !== false;
            return <article className="spo-service" key={item.id}><div className="spo-service-image">{item.image_url ? <img alt="" src={item.image_url}/> : <Wrench/>}</div>
              <div className="spo-service-info"><strong>{item.name}</strong><small>{item.category_name}</small><b>{item.price_paise ? money(item.price_paise) : "Price pending"}</b></div>
              <button type="button" className={`spo-switch ${enabled ? "on" : ""}`} disabled={Boolean(working)} onClick={() => void update(availabilityPath, { service_item_id: item.id, enabled: !enabled }, item.id)}>{enabled ? "ON" : "OFF"}</button>
            </article>;
          })}</div> : <p>No services assigned yet. Contact the admin to receive work.</p>}
          <details className="spo-request"><summary><Plus size={17}/> Request another service</summary>
            <form onSubmit={requestService}><label htmlFor="spo-add-service">Describe the work you want the admin to add</label><textarea id="spo-add-service" value={addonRequest} onChange={e => setAddonRequest(e.target.value)} minLength={10} maxLength={500} rows={3} required placeholder="Example: Add water purifier installation to my assigned services"/>
              <div><button type="submit" disabled={Boolean(working)}>Send request to admin</button><Link to="/seller/support/tickets/new">Open support ticket</Link></div></form>
          </details>
        </section>


        <section className="spo-panel">
          <div className="spo-section-head"><div><span className="spo-eyebrow">MY AVAILABILITY</span><h2>Working hours</h2><p>Change your regular working hours whenever you need (Asia/Kolkata). These hours control <strong>new</strong> bookings. Existing confirmed appointments do not move automatically.</p></div><Clock3 size={23}/></div>
          <div className="spo-hours-grid">{weekdays.map((day, i) => {
            const row = hours[String(i)]; if (!row) return null;
            return <div key={day} className="spo-hours-row"><label><input type="checkbox" checked={row.enabled} onChange={e => setHours(current => ({ ...current, [i]: { ...current[i], enabled: e.target.checked } }))}/>{day}</label>
              <input aria-label={`${day} start`} type="time" value={row.start} onChange={e => setHours(current => ({ ...current, [i]: { ...current[i], start: e.target.value } }))}/>
              <span>to</span><input aria-label={`${day} end`} type="time" value={row.end} onChange={e => setHours(current => ({ ...current, [i]: { ...current[i], end: e.target.value } }))}/></div>;
          })}</div>
          <div className="spo-hours-actions">
            <button type="button" className="spo-primary" disabled={Boolean(working) || !workingHoursChanged}
              onClick={() => void update(availabilityPath, { working_hours: hours }, "hours")}>{working === "hours" ? "Saving…" : "Save working hours"}</button>
            <button type="button" className="spo-secondary" disabled={Boolean(working) || !workingHoursChanged}
              onClick={() => setHours(profile.working_hours)}>Discard changes</button>
            {workingHoursChanged && <span role="status">Unsaved schedule changes</span>}
          </div>
          <p className="spo-hours-note">Already booked a customer at a time you cannot attend? Open that booking below and <strong>request a new appointment time</strong>. Only an admin or manager can approve the change. Until then, the original appointment remains confirmed.</p>
        </section>

        <section className="spo-panel">
          <div className="spo-section-head"><div><span className="spo-eyebrow">LEAVE AND HOLIDAYS</span><h2>Block specific dates or hours</h2><p>No new appointment can be booked during blocked periods. Reassign existing jobs through the admin before blocking a conflicting slot.</p></div><CalendarDays size={23}/></div>
          <form className="spo-block-form" onSubmit={addBlock}>
            <label>From<input type="datetime-local" required value={blockStart} onChange={e => setBlockStart(e.target.value)}/></label>
            <label>Until<input type="datetime-local" required value={blockEnd} onChange={e => setBlockEnd(e.target.value)}/></label>
            <label>Reason<input value={blockReason} onChange={e => setBlockReason(e.target.value)} maxLength={150} placeholder="Leave, holiday or personal time"/></label>
            <button className="spo-primary" disabled={Boolean(working)} type="submit">Block time</button>
          </form>
          {profile.time_off.length > 0 && <div className="spo-block-list">{profile.time_off.map(block => <div key={block.id}><span><strong>{dateFmt(block.start_at)}</strong> – {dateFmt(block.end_at)}<small>{block.reason}</small></span><button type="button" disabled={Boolean(working)} onClick={() => void update(availabilityPath, { time_off: profile.time_off.filter(other => other.id !== block.id) }, "timeoff")}>Remove</button></div>)}</div>}
        </section>

        </>}
        {view !== "dashboard" && <section className="spo-panel" id="my-service-bookings"><div className="spo-section-head"><div><span className="spo-eyebrow">CUSTOMER VISITS</span><h2>{view === "past" ? "Completed and closed visits" : "Current customer visits"}</h2><p>{view === "past" ? "Review previously completed, declined and cancelled jobs." : "Accept a job, travel to the customer's address, confirm arrival, start work and mark it complete."}</p></div><Truck/></div>
          {displayedJobs.length ? <div className="spo-jobs">{displayedJobs.map(job => {
            const step = nextStep[job.status];
            const latestChange = bookingTimeChanges.find(change => change.booking_id === job.id);
            return <article key={job.id} className="spo-job"><div className="spo-job-top"><div><h3>{job.service_name}</h3><span><CalendarDays size={15}/>{dateFmt(job.appointment_at)}</span></div><span className="spo-pill">{pretty(job.status)}</span></div>
              <GroupedServiceWorks booking={job}/>
              <p><MapPin size={16}/>{job.address}</p>
              {view === "current" && job.contact_available && job.customer_phone && <p><Phone size={15}/>{job.customer_name || "Customer"} <a href={`tel:${job.customer_phone}`}>{job.customer_phone}</a></p>}
              {latestChange && <p className="spo-time-change-status">Appointment request: <strong>{pretty(latestChange.status)}</strong> · Proposed: {dateFmt(latestChange.requested_at)}{latestChange.review_note ? ` · Admin: ${latestChange.review_note}` : ""}</p>}
              {view === "current" && ["requested", "accepted", "on_the_way"].includes(job.status) && latestChange?.status !== "pending" && <details className="spo-request"><summary>Cannot attend this visit? Request another appointment time</summary>
                <label>Proposed appointment<input type="datetime-local" value={timeRequests[job.id]?.when || ""} onChange={e => setTimeRequests(current => ({...current, [job.id]: {...current[job.id], when: e.target.value, reason: current[job.id]?.reason || ""}}))}/></label>
                <label>Reason<input minLength={10} value={timeRequests[job.id]?.reason || ""} onChange={e => setTimeRequests(current => ({...current, [job.id]: {...current[job.id], reason: e.target.value, when: current[job.id]?.when || ""}}))}/></label>
                <button type="button" disabled={Boolean(working) || !timeRequests[job.id]?.when || (timeRequests[job.id]?.reason || "").length < 10}
                  onClick={() => void update(`/react/api/services/bookings/${encodeURIComponent(job.id)}/request-time`,
                    { appointment_at: toIso(timeRequests[job.id].when), reason: timeRequests[job.id].reason }, job.id)}>Send to admin / manager</button>
              </details>}
              <div className="spo-request"><strong>Payment: {job.payment_mode === "partial" ? "Partial" : job.payment_mode === "workplace" ? "Pay at workplace" : "Full online"}</strong><p>Online paid: {money(job.online_paid_paise)} · Workplace paid: {money(job.workplace_paid_paise)} · Remaining: {money(job.remaining_paise)}</p></div>
              {view === "current" && ["arrived","in_progress"].includes(job.status) && <div className="spo-request"><label>{job.status === "arrived" ? "Start work OTP" : "Completion OTP"} (from customer)<input inputMode="numeric" autoComplete="off" maxLength={6} value={visitOtps[job.id] || ""} onChange={e => setVisitOtps(old => ({...old,[job.id]:e.target.value.replace(/[^0-9]/g,"").slice(0,6)}))}/></label>
              {job.status === "in_progress" && (job.remaining_paise || 0) > 0 && <label style={{display:"flex",gap:8,alignItems:"center"}}><input type="checkbox" checked={Boolean(cashReceived[job.id])} onChange={e => setCashReceived(old => ({...old,[job.id]:e.target.checked}))}/>I received {money(job.remaining_paise)} at the workplace.</label>}</div>}
              <div className="spo-job-bottom"><strong>{money(job.amount_paise)}</strong><div>
                {view === "current" && job.directions_available && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.address)}`} target="_blank" rel="noopener noreferrer">Directions</a>}
                {view === "current" && step && <button type="button" className="spo-primary" disabled={Boolean(working) || (["arrived","in_progress"].includes(job.status) && !/^\d{6}$/.test(visitOtps[job.id] || "")) || (job.status === "in_progress" && (job.remaining_paise || 0) > 0 && !cashReceived[job.id])} onClick={() => { void update(`/react/api/services/bookings/${encodeURIComponent(job.id)}/status`, { status: step.status, otp: visitOtps[job.id], payment_collected: cashReceived[job.id] === true }, job.id); setVisitOtps(old => ({...old,[job.id]:""})); }}>{working === job.id ? "Updating…" : step.label}</button>}
                {view === "current" && ["requested", "accepted"].includes(job.status) && <button type="button" className="spo-secondary" disabled={Boolean(working)} onClick={() => { if (window.confirm("Decline this booking?")) void update(`/react/api/services/bookings/${encodeURIComponent(job.id)}/status`, { status: "declined" }, job.id); }}>Decline</button>}
              </div></div><ServiceBookingComplaint bookingId={job.id} csrfToken={csrf}/></article>;
          })}</div> : <p>{view === "past" ? "No past orders yet." : "No current customer visits. New assigned bookings will appear here."}</p>}
        </section>}
      </>}
    </div>
  </main>;
}
