import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

const API = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
type SurgeArea = { id: string; name: string; latitude: number; longitude: number; radius_km: number; fixed_surge: number; surge_percent: number; active: boolean };
type Settings = Record<string, unknown> & { surge_areas?: SurgeArea[] };
const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", borderRadius: 9, border: "1px solid #d1d5db", padding: "10px 11px", color: "#111318" };

/** Geographic areas for delivery SURGE pricing. Not a seller/rider service radius editor. */
export function ServiceAreasAdminPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [csrf, setCsrf] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [editable, setEditable] = useState(false);
  const load = useCallback(async () => {
    setError("");
    try {
      const response = await fetch(`${API}/react/api/admin/delivery-pricing`, { credentials: "include", cache: "no-store" });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.success) throw new Error(response.status === 404 ? "Delivery pricing API is missing. Install/register quick_auto_dispatch.py and restart FastAPI." : body.message || "Unable to load areas.");
      setSettings({ ...body.settings, surge_areas: Array.isArray(body.settings?.surge_areas) ? body.settings.surge_areas : [] });
      setCsrf(body.csrf_token || "");
      const auth = await fetch(`${API}/react/api/auth/session`, { credentials: "include" }).then(r => r.json());
      setEditable(auth.user?.role === "admin");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load service areas."); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const update = (i:number, key:keyof SurgeArea, value:string | boolean) => setSettings(p => {
    if (!p) return p;
    const areas = [...(p.surge_areas || [])];
    areas[i] = { ...areas[i], [key]: key === "name" || key === "id" || key === "active" ? value : Number(value) };
    return { ...p, surge_areas: areas };
  });
  async function save() {
    if (!settings || !editable || saving) return;
    setSaving(true);setError("");setMessage("");
    try {
      const response = await fetch(`${API}/react/api/admin/delivery-pricing`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(settings) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.success) throw new Error(body.message || "Unable to save areas.");
      setSettings(body.settings);setCsrf(body.csrf_token || csrf);setMessage("Service-area surge rules saved for new checkout quotes.");
    } catch (e) { setError(e instanceof Error ? e.message : "Save failed."); }
    finally { setSaving(false); }
  }
  return <main style={{ margin: 0, maxWidth: "none", padding: "0 0 40px", color: "#111318" }}>
    <Link to="/admin/dashboard">← Admin Dashboard</Link><h1>Service Areas &amp; Surge Zones</h1>
    <p>Define GPS-based areas for delivery surcharges. This screen manages <strong>pricing zones</strong>; it does not change seller or rider coverage eligibility.</p>
    <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginBottom: 18 }}><Link to="/admin/delivery-pricing">Delivery Charges</Link><button type="button" onClick={() => void load()}>Refresh areas</button></div>
    {error && <p role="alert" style={{ color: "#cf293d" }}>{error}</p>}{message && <p role="status" style={{ color: "green" }}>{message}</p>}
    {(settings?.surge_areas || []).map((area, i) => <section key={area.id || i} style={{ border: "1px solid #f7c5cb", borderRadius: 13, padding: 18, marginBottom: 12, background: "white" }}>
      <label>Area name<input style={field} value={area.name} disabled={!editable} onChange={e=>update(i,"name",e.target.value)} /></label>
      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", marginTop: 14 }}>
        {([ ["latitude","Latitude"],["longitude","Longitude"],["radius_km","Radius (km)"],["fixed_surge","Fixed surge (₹)"],["surge_percent","Surge (%)"] ] as const).map(([key,label]) =>
          <label key={key}>{label}<input style={field} type="number" step="any" value={area[key]} disabled={!editable} onChange={e=>update(i,key,e.target.value)} /></label>)}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 14, gap: 16 }}><label><input type="checkbox" checked={area.active} disabled={!editable} onChange={e=>update(i,"active",e.target.checked)} /> Enabled</label>
        {editable && <button type="button" onClick={() => setSettings(p => p ? { ...p, surge_areas: (p.surge_areas || []).filter((_,j)=>j!==i) } : p)}>Remove area</button>}</div>
    </section>)}
    {!settings && !error && <p>Loading service areas…</p>}
    {settings && !settings.surge_areas?.length && <p>No surge zones configured.</p>}
    {settings && editable && <div style={{ display: "flex", gap: 12 }}><button type="button" disabled={saving} onClick={()=>setSettings(p=>p?{...p,surge_areas:[...(p.surge_areas || []),{ id:`area-${Date.now()}`,name:"New area",latitude:0,longitude:0,radius_km:3,fixed_surge:0,surge_percent:0,active:false }]}:p)}>Add area</button><button type="button" disabled={saving} onClick={()=>void save()}>{saving ? "Saving…" : "Save service areas"}</button></div>}
  </main>;
}
