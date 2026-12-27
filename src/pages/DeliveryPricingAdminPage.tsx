import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

const ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
type Area = { id: string; name: string; latitude: number; longitude: number; radius_km: number; fixed_surge: number; surge_percent: number; active: boolean };
type Settings = { small_order_limit: number; small_order_base_fee: number; base_radius_km: number;
  per_km_rate: number; quick_delivery_rider_payout_per_km: number; quick_delivery_offer_radius_km: number;
  quick_delivery_offer_ttl_seconds: number; surge_areas: Area[]; enabled: boolean };
const defaults: Settings = { small_order_limit: 100, small_order_base_fee: 20, base_radius_km: 5, per_km_rate: 5,
  quick_delivery_rider_payout_per_km: 5, quick_delivery_offer_radius_km: 10, quick_delivery_offer_ttl_seconds: 90,
  surge_areas: [], enabled: true };
const field: React.CSSProperties = { padding: "11px 12px", border: "1px solid #f7c5cb", borderRadius: 9, width: "100%", boxSizing: "border-box" };

export function DeliveryPricingAdminPage() {
  const [settings, setSettings] = useState<Settings>(defaults);
  const [csrf, setCsrf] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [editable, setEditable] = useState(false);

  useEffect(() => {
    fetch(`${ROOT}/react/api/admin/delivery-pricing`, { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((data) => { if (!data.success) throw new Error(data.message); setSettings(data.settings); setCsrf(data.csrf_token || "");
        // The backend enforces admin-only writes regardless of this view.
        fetch(`${ROOT}/react/api/auth/session`, { credentials: "include" }).then((r) => r.json()).then((auth) => setEditable(auth.user?.role === "admin")).catch(() => {});
      })
      .catch((exception) => setError(String(exception)));
  }, []);
  function updateNumber(key: keyof Settings, value: string) { setSettings((previous) => ({ ...previous, [key]: Number(value) })); }
  function updateArea(index: number, key: keyof Area, value: string | boolean) {
    setSettings((old) => ({ ...old, surge_areas: old.surge_areas.map((area, i) => i === index ? { ...area, [key]: key === "name" || key === "id" || key === "active" ? value : Number(value) } : area) }));
  }
  async function save() {
    setSaving(true); setError(""); setMessage("");
    try {
      const r = await fetch(`${ROOT}/react/api/admin/delivery-pricing`, {
        method: "PUT", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify(settings),
      });
      const data = await r.json();
      if (!r.ok || !data.success) throw new Error(data.message || "Unable to save pricing.");
      setSettings(data.settings); setMessage("Saved. Updated prices apply to new checkout quotes, not old orders.");
    } catch (exception) { setError(exception instanceof Error ? exception.message : String(exception)); }
    finally { setSaving(false); }
  }
  return <main style={{ maxWidth: "none", padding: "0 0 40px", margin: 0, fontFamily: "inherit" }}>
    <Link to="/admin/delivery-dispatch">← Back to dispatch</Link>
    <h1 style={{ marginBottom: 6 }}>Delivery pricing & area surge</h1>
    <p style={{ color: "#60616a" }}>Configure customer per-km pricing, rider payout and geofenced surcharges. Most specific matching area applies. Admin edits only.</p>
    {error && <p role="alert" style={{ color: "#cf293d" }}>{error}</p>}{message && <p role="status" style={{ color: "#cf293d" }}>{message}</p>}
    <section style={{ background: "white", borderRadius: 18, border: "1px solid #fcebec", padding: 24 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 18 }}>
        {([
          ["small_order_limit", "Small-order threshold (₹)"], ["small_order_base_fee", "Small-order base fee (₹)"],
          ["base_radius_km", "Included kilometres (km)"], ["per_km_rate", "Extra per km (₹)"],
          ["quick_delivery_rider_payout_per_km", "Quick rider payout per km (₹)"],
          ["quick_delivery_offer_radius_km", "Quick offer radius (km)"],
          ["quick_delivery_offer_ttl_seconds", "Offer expiry (seconds)"],
        ] as const).map(([key, label]) => <label key={key} style={{ fontWeight: 650, fontSize: 14 }}>
          {label}<input type="number" min={0} step="any" disabled={!editable} style={{ ...field, marginTop: 7 }} value={settings[key]} onChange={(e) => updateNumber(key, e.target.value)} />
        </label>)}
      </div>
      <h2 style={{ marginTop: 28 }}>Location / area surge</h2>
      <p style={{ fontSize: 14, color: "#60616a" }}>Define each area using GPS coordinates and a radius. Fixed amount plus percentage apply to the delivery fee for orders in that circle.</p>
      {settings.surge_areas.map((area, index) => <div key={area.id || index} style={{ border: "1px solid #fcebec", borderRadius: 12, padding: 14, marginBottom: 12 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 10 }}>
          {([ ["name", "Area name"], ["latitude", "Latitude"], ["longitude", "Longitude"], ["radius_km", "Radius (km)"], ["fixed_surge", "Fixed surge (₹)"], ["surge_percent", "Surge (%)"] ] as const).map(([key, label]) => <label key={key} style={{ fontSize: 13 }}>{label}<input style={field} disabled={!editable} type={key === "name" ? "text" : "number"} step={key === "name" ? undefined : "any"} value={area[key]} onChange={(e) => updateArea(index, key, e.target.value)}/></label>)}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10 }}><label><input type="checkbox" disabled={!editable} checked={area.active} onChange={(e) => updateArea(index, "active", e.target.checked)}/> Active</label>
          {editable && <button type="button" onClick={() => setSettings((old) => ({ ...old, surge_areas: old.surge_areas.filter((_, i) => i !== index) }))}>Remove</button>}
        </div>
      </div>)}
      {editable && <button type="button" onClick={() => setSettings((old) => ({ ...old, surge_areas: [...old.surge_areas, { id: `new-${Date.now()}`, name: "New area", latitude: 17.45, longitude: 78.49, radius_km: 2, fixed_surge: 0, surge_percent: 0, active: true }] }))} style={{ ...field, width: "auto", background: "#ffffff", cursor: "pointer" }}>+ Add surge area</button>}
      <div style={{ marginTop: 22, display: "flex", justifyContent: "flex-end" }}><button disabled={!editable || saving} onClick={() => { void save(); }} style={{ background: "#111318", color: "white", padding: "13px 20px", border: "none", borderRadius: 10, cursor: "pointer" }}>{saving ? "Saving…" : "Save pricing settings"}</button></div>
    </section>
  </main>;
}
