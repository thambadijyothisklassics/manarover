import type { ServiceBooking } from "../services/serviceMarketplaceApi";

export function GroupedServiceWorks({booking}: {booking: ServiceBooking}) {
  const works = booking.service_items || [];
  if (!booking.duration_minutes && !works.length) return null;
  return <div style={{border:"1px solid #e5e7eb",borderRadius:8,padding:12,margin:"12px 0"}}>
    <strong>{works.length > 1 ? `${works.length} works · One professional and one visit` : "Scheduled visit"}</strong>
    {booking.duration_minutes != null && <p>Estimated duration: {booking.duration_minutes} min{booking.appointment_end_at ? ` · Ends ${new Date(booking.appointment_end_at).toLocaleString()}` : ""}</p>}
    {works.length > 0 && <ol style={{paddingLeft:20,margin:"6px 0"}}>{works.map(work => <li key={work.item_id} style={{marginBottom:6}}>
      <strong>{work.name}</strong> · {work.duration_minutes} min · ₹{(work.price_paise / 100).toLocaleString("en-IN",{maximumFractionDigits:2})}
      {work.pricing_mode !== "fixed" && <div><small>{work.pricing_mode === "consultation" ? "Consultation fee only" : "Inspection fee only"}; additional work and materials quoted separately.</small></div>}
      {work.pricing_note && <div><small>{work.pricing_note}</small></div>}
    </li>)}</ol>}
    {works.length > 1 && <small>Acceptance, travel status, start/end OTP and payment confirmation apply to the entire visit.</small>}
  </div>;
}
