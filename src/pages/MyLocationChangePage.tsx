import { type FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  parseDeliveryLocation, reverseDeliveryLocation, suggestDeliveryLocations,
  type DeliveryLocation,
} from "../services/deliveryDispatchApi";
import {
  cancelRegisteredLocationChange, getMyRegisteredLocation, requestRegisteredLocationChange,
  type LocationChangeRecord, type LocationDetails,
} from "../lib/locationChangeApi";
import "../styles/location-approvals.css";

type Form = { address: string; latitude: string; longitude: string; location_name: string; source: string; accuracy_meters: string };
const INITIAL: Form = { address: "", latitude: "", longitude: "", location_name: "", source: "", accuracy_meters: "" };

function dateText(value?: string | null) {
  return value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—";
}
function Position({ value }: { value: LocationDetails }) {
  return <div className="lc-location-summary">
    <strong>{value.address || "Address not provided"}</strong>
    <span>{value.location_name || ""}</span>
    {value.latitude != null && value.longitude != null ? <span>GPS: {Number(value.latitude).toFixed(6)}, {Number(value.longitude).toFixed(6)}</span> : <span>Coordinates unavailable</span>}
    {value.maps_url && <a href={value.maps_url} target="_blank" rel="noopener noreferrer">View on map ↗</a>}
  </div>;
}

export function MyLocationChangePage() {
  const [role, setRole] = useState<"seller" | "delivery" | null>(null);
  const [registered, setRegistered] = useState<LocationDetails | null>(null);
  const [pending, setPending] = useState<LocationChangeRecord | null>(null);
  const [history, setHistory] = useState<LocationChangeRecord[]>([]);
  const [form, setForm] = useState<Form>(INITIAL);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<DeliveryLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function refresh() {
    try {
      const data = await getMyRegisteredLocation();
      setRole(data.role); setRegistered(data.registered_location);
      setPending(data.pending_request); setHistory(data.history || []);
      setError("");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Unable to load your location."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);

  useEffect(() => {
    if (query.trim().length < 3 || pending) { setResults([]); return; }
    let live = true;
    const timer = window.setTimeout(() => {
      setSearching(true);
      suggestDeliveryLocations(query.trim()).then((result) => { if (live) setResults(result.suggestions || []); })
        .catch(() => { if (live) setResults([]); })
        .finally(() => { if (live) setSearching(false); });
    }, 400);
    return () => { live = false; window.clearTimeout(timer); };
  }, [query, pending]);

  function selectPlace(place: DeliveryLocation, source = "place_search") {
    if (!Number.isFinite(Number(place.latitude)) || !Number.isFinite(Number(place.longitude))) return;
    const label = place.display_name || place.name || `${place.latitude}, ${place.longitude}`;
    setForm(current => ({ ...current,
      latitude: String(place.latitude), longitude: String(place.longitude),
      address: label || current.address, location_name: label,
      source: place.source || source,
    }));
    setQuery(label); setResults([]); setNotice("");
  }
  async function parseQuery() {
    if (!query.trim()) return;
    setBusy(true); setError("");
    try {
      const response = await parseDeliveryLocation(query.trim());
      if (!response.location) throw new Error("No coordinates returned for this location.");
      selectPlace(response.location, "map_link");
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Unable to parse location."); }
    finally { setBusy(false); }
  }
  function useGps() {
    if (!navigator.geolocation) { setError("Browser location access is unavailable. Search for your address instead."); return; }
    setBusy(true); setError("");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const geo = await reverseDeliveryLocation(coords.latitude, coords.longitude);
        selectPlace(geo.location || { latitude: coords.latitude, longitude: coords.longitude }, "current_location");
        setForm(current => ({ ...current, latitude: String(coords.latitude), longitude: String(coords.longitude), accuracy_meters: String(Math.round(coords.accuracy)), source: "current_location" }));
      } catch {
        selectPlace({ latitude: coords.latitude, longitude: coords.longitude, name: `${coords.latitude}, ${coords.longitude}` }, "current_location");
        setForm(current => ({ ...current, accuracy_meters: String(Math.round(coords.accuracy)), source: "current_location" }));
      } finally { setBusy(false); }
    }, (problem) => { setBusy(false); setError(problem.message || "Unable to obtain location permission."); },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const latitude = Number(form.latitude), longitude = Number(form.longitude);
    if (!form.address.trim() || form.address.trim().length < 6 || !form.latitude.trim() || !form.longitude.trim() || !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      setError("Enter your complete address and select valid GPS coordinates."); return;
    }
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await requestRegisteredLocationChange({
        address: form.address.trim(), latitude, longitude, location_name: form.location_name || form.address,
        location_source: form.source || "manual", location_accuracy_meters: form.accuracy_meters || null,
      });
      setNotice(response.message); setForm(INITIAL); setQuery(""); await refresh();
      window.dispatchEvent(new Event("location-change-updated"));
    } catch (problem) { setError(problem instanceof Error ? problem.message : "Unable to submit location request."); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!pending || !window.confirm("Cancel this pending location request?")) return;
    setBusy(true); setError("");
    try { const response = await cancelRegisteredLocationChange(pending.id); setNotice(response.message); await refresh(); window.dispatchEvent(new Event("location-change-updated")); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Cancellation failed."); }
    finally { setBusy(false); }
  }

  return <main className="lc-page"><div className="lc-shell">
    <div className="lc-heading"><Link to={role === "delivery" ? "/delivery/profile" : "/seller/profile"}>← Back to Profile</Link><h1>Change registered location</h1><p>Request a change to your {role === "seller" ? "seller pickup" : "delivery service-area"} address. Your current location stays active until an administrator approves it.</p></div>
    {notice && <div className="lc-message success" role="status">{notice}</div>}
    {error && <div className="lc-message error" role="alert">{error}</div>}
    {loading ? <div className="lc-card">Loading current location…</div> : <>
      {registered && <section className="lc-card"><h2>Current registered location</h2><Position value={registered}/></section>}
      {pending ? <section className="lc-card lc-pending"><div className="lc-status pending">Waiting for admin approval</div><h2>Your change request</h2><Position value={pending.requested_location}/><p>Submitted {dateText(pending.created_at)}. Your previous coordinates remain active.</p><button type="button" className="lc-button secondary" disabled={busy} onClick={() => void cancel()}>Cancel pending request</button></section>
      : <section className="lc-card"><h2>Request a new location</h2><p className="lc-muted">Search your shop or service area, use GPS, or paste a map link. Confirm the precise pickup/service-area position before submitting.</p>
          <div className="lc-search"><label htmlFor="lc-place">Find a place or paste a Google Maps link / coordinates</label><div className="lc-search-row"><input id="lc-place" value={query} onChange={e => { setQuery(e.target.value); setForm(cur => ({ ...cur, latitude: "", longitude: "" })); }} placeholder="Search address, landmark or paste coordinates"/><button type="button" className="lc-button secondary" onClick={() => void parseQuery()} disabled={busy || !query.trim()}>Find location</button><button type="button" className="lc-button secondary" onClick={useGps} disabled={busy}>Use my GPS</button></div>
          {searching && <span className="lc-muted">Searching…</span>}{results.length > 0 && <div className="lc-results">{results.map((place, i) => <button type="button" key={`${place.latitude}-${place.longitude}-${i}`} onClick={() => selectPlace(place)}>{place.display_name || place.name || `${place.latitude}, ${place.longitude}`}</button>)}</div>}</div>
          <form onSubmit={e => void submit(e)} className="lc-form"><label className="lc-wide">New address / pickup location<textarea required rows={3} minLength={6} value={form.address} onChange={e => setForm(cur => ({ ...cur, address: e.target.value }))} placeholder="Building, road, landmark, area, city and state"/></label><label>Latitude<input required inputMode="decimal" value={form.latitude} onChange={e => setForm(cur => ({ ...cur, latitude: e.target.value, source: "manual" }))}/></label><label>Longitude<input required inputMode="decimal" value={form.longitude} onChange={e => setForm(cur => ({ ...cur, longitude: e.target.value, source: "manual" }))}/></label><label className="lc-wide">Place / area name<input value={form.location_name} onChange={e => setForm(cur => ({ ...cur, location_name: e.target.value }))}/></label>{form.latitude.trim() && form.longitude.trim() && <a className="lc-wide" href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(form.latitude)}&mlon=${encodeURIComponent(form.longitude)}#map=17/${encodeURIComponent(form.latitude)}/${encodeURIComponent(form.longitude)}`} rel="noopener noreferrer" target="_blank">Verify pin on map ↗</a>}<div className="lc-wide"><button type="submit" className="lc-button primary" disabled={busy}>{busy ? "Submitting…" : "Submit for admin approval"}</button></div></form>
        </section>}
      <section className="lc-card"><h2>Previous requests</h2>{history.length === 0 ? <p className="lc-muted">No earlier location requests.</p> : <div className="lc-history">{history.map(row => <div className="lc-history-row" key={row.id}><span className={`lc-status ${row.status}`}>{row.status}</span><div><strong>{row.requested_location?.address}</strong><small>{dateText(row.created_at)}{row.decided_at ? ` · Reviewed ${dateText(row.decided_at)}` : ""}</small>{row.reason && <small>Admin note: {row.reason}</small>}</div></div>)}</div>}</section>
    </>}
  </div></main>;
}
