import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { InstantDeliveryToggleButton } from "../components/InstantDeliveryToggleButton";
import { dashboardForRole } from "../lib/roleAccess";
import { loadDashboard, type DashboardUser } from "../services/dashboardApi";
import {
  loadMyOrderAvailability,
  saveMyOrderAvailability,
  type SellerOrderChannel,
  type SellerOrderChannels,
} from "../services/settlementEarningsApi";
import "../styles/account-profile.css";

type ProfileRole = "dealer" | "seller" | "delivery" | "admin" | "seller_delivery_manager" | "user" | "complaint_manager";

const PROFILE_ROUTES: Record<string, ProfileRole> = {
  "/seller/profile": "seller",
  "/delivery/profile": "delivery",
  "/admin/profile": "admin",
  "/seller-delivery-manager/profile": "seller_delivery_manager",
};

const ROLE_LABELS: Record<ProfileRole, string> = {
  dealer: "Dealer",
  seller: "Seller",
  delivery: "Delivery Partner",
  admin: "Administrator",
  seller_delivery_manager: "Delivery Manager",
  complaint_manager: "Complaint Manager",
  user: "Customer",
};

function readable(value: string | undefined | null): string {
  return String(value || "").trim() || "Not provided";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map((part) => part[0]?.toUpperCase() || "").join("") || "?";
}

function ProfileDetail({ label, value }: { label: string; value: string | undefined }) {
  return (
    <div className="mr-profile-detail">
      <dt>{label}</dt>
      <dd>{readable(value)}</dd>
    </div>
  );
}

/** The settings API is already used by the dashboard; no new backend endpoints. */
function OrderAvailabilityPanel({ role }: { role: "seller" | "delivery" }) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [csrf, setCsrf] = useState("");
  const [channels, setChannels] = useState<SellerOrderChannels | null>(null);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    loadMyOrderAvailability()
      .then((result) => {
        if (!active) return;
        setAvailable(result.available);
        setCsrf(result.csrf_token || "");
        setChannels(role === "seller" ? result.seller_channels || null : null);
      })
      .catch((error: unknown) => {
        if (active) setNotice(error instanceof Error ? error.message : "Unable to load order settings.");
      })
      .finally(() => { if (active) setSettingsLoaded(true); });
    return () => { active = false; };
  }, [role]);

  async function update(value: boolean, channel?: SellerOrderChannel) {
    if (!csrf || working) return;
    setWorking(channel || "taking_orders");
    setNotice("");
    try {
      const result = await saveMyOrderAvailability(value, csrf, channel);
      setCsrf(result.csrf_token || csrf);
      if (channel && role === "seller") {
        setChannels(result.seller_channels || (channels ? { ...channels, [channel]: value } : null));
        if (channel === "instant_delivery") {
          setAvailable(result.available);
          window.dispatchEvent(new Event("seller-quick-availability-changed"));
        }
      } else {
        setAvailable(result.available);
      }
      setNotice(result.message || "Settings updated.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Unable to update order settings.");
    } finally {
      setWorking("");
    }
  }

  const sellerChannels: Array<{ key: SellerOrderChannel; label: string }> = [
    { key: "instant_delivery", label: "Quick Commerce" },
    { key: "one_day_delivery", label: "RoverMart" },
    { key: "subscription", label: "Subscriptions" },
  ];

  return (
    <section className="mr-profile-card" aria-label="Order availability">
      <div className="mr-profile-section-title"><h2>Order availability</h2><p>Manage when new orders may be offered to you.</p></div>
      <div className="mr-profile-buttons">
        {role === "delivery" && (
          <>
            <button type="button" className="mr-profile-button primary"
              disabled={available === null || !csrf || Boolean(working)}
              aria-pressed={available === true}
              onClick={() => { if (available !== null) void update(!available); }}>
              {working === "taking_orders" ? "Saving…" : available === null ? "Loading availability…" : `Taking Orders · ${available ? "ON" : "OFF"}`}
            </button>
            <InstantDeliveryToggleButton takingOrders={available} />
          </>
        )}
        {role === "seller" && channels && sellerChannels.map(({ key, label }) => (
          <button key={key} type="button" className="mr-profile-button"
            disabled={Boolean(working) || !csrf} aria-pressed={channels[key]}
            onClick={() => void update(!channels[key], key)}>
            {working === key ? "Saving…" : `${label} · ${channels[key] ? "ON" : "OFF"}`}
          </button>
        ))}
        {role === "seller" && !channels && !notice && <p>{settingsLoaded ? "Seller channel settings are not available on this backend. Use your dashboard to review availability." : "Loading seller order channels…"}</p>}
      </div>
      {notice && <p className="mr-profile-note" role="status">{notice}</p>}
    </section>
  );
}

export function ProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [user, setUser] = useState<DashboardUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const pathname = location.pathname.replace(/\/+$/, "") || "/";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    loadDashboard()
      .then((result) => {
        if (active) setUser(result.user || null);
      })
      .catch((problem: unknown) => {
        if (!active) return;
        const detail = problem as Error & { status?: number };
        if (detail.status === 401) {
          navigate(`/react/login?next=${encodeURIComponent(pathname)}`, { replace: true });
          return;
        }
        setError(problem instanceof Error ? problem.message : "Could not load profile information.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [navigate, pathname]);

  if (loading) return <main className="mr-profile-page"><div className="mr-profile-shell"><section className="mr-profile-card" role="status">Loading your profile…</section></div></main>;
  if (error || !user) return (
    <main className="mr-profile-page"><div className="mr-profile-shell"><section className="mr-profile-card" role="alert">
      <h1>Profile unavailable</h1><p>{error || "Your profile details could not be found."}</p>
      <button type="button" className="mr-profile-button primary" onClick={() => window.location.reload()}>Try again</button>
    </section></div></main>
  );

  const role = String(user.role || "").toLowerCase() as ProfileRole;
  const expected = PROFILE_ROUTES[pathname];
  if (expected && expected !== role) return (
    <main className="mr-profile-page"><div className="mr-profile-shell"><section className="mr-profile-card" role="alert">
      <h1>Profile access restricted</h1><p>This profile belongs to another account role.</p>
      <Link className="mr-profile-button primary" to={dashboardForRole(role)}>Go to my dashboard</Link>
    </section></div></main>
  );

  const displayName = user.full_name || "My Account";
  const dashboard = dashboardForRole(role);
  const links: Array<{ title: string; path: string; description: string }> = role === "dealer" ? [{title:"Dealer KYC",path:"/dealer/verification",description:"Aadhaar and bank verification"}] : role === "seller" ? [
    { title: "Business verification", path: "/seller/verification", description: "Aadhaar and bank account verification" },
    { title: "Manage catalogue", path: "/seller/catalog-selection", description: "Products and seller availability" },
    { title: "Seller bookings", path: "/seller/bookings", description: "New and past bookings" },
    { title: "Payments", path: "/seller/payment-records", description: "View your payment records" },
  ] : role === "delivery" ? [
    { title: "Delivery verification", path: "/delivery/verification", description: "Identity and payout bank verification" },
    { title: "Live bookings", path: "/delivery/live-bookings", description: "Incoming Quick Commerce requests" },
    { title: "My deliveries", path: "/delivery/batches", description: "Current and completed deliveries" },
    { title: "Payments", path: "/delivery/payment-records", description: "View delivery payments" },
  ] : [];

  return (
    <main className="mr-profile-page">
      <div className="mr-profile-shell">
        <div className="mr-profile-top">
          <Link to={dashboard} className="mr-profile-back">← Back to dashboard</Link>
          <span className="mr-profile-top-label">My account</span>
        </div>
        <section className="mr-profile-hero">
          <div className="mr-profile-avatar" aria-hidden="true">{initials(displayName)}</div>
          <div className="mr-profile-heading">
            <span className="mr-profile-eyebrow">{ROLE_LABELS[role] || "Account"} profile</span>
            <h1>{displayName}</h1>
            <p>{readable(user.email)}</p>
          </div>
          <span className="mr-profile-status">{readable(user.status)}</span>
        </section>
        <div className="mr-profile-columns">
          <section className="mr-profile-card">
            <div className="mr-profile-section-title"><h2>Personal information</h2><p>Your verified account details.</p></div>
            <dl className="mr-profile-details">
              <ProfileDetail label="Full name" value={user.full_name} />
              <ProfileDetail label="Email" value={user.email} />
              <ProfileDetail label="Mobile number" value={user.phone} />
              <ProfileDetail label="Account type" value={ROLE_LABELS[role] || user.role} />
              <ProfileDetail label="Account status" value={user.status} />
            </dl>
          </section>
          <section className="mr-profile-card">
            <div className="mr-profile-section-title"><h2>{role === "seller" ? "Business information" : role === "delivery" ? "Delivery information" : "Account access"}</h2><p>Information linked to your role.</p></div>
            <dl className="mr-profile-details">
              {role === "seller" && <ProfileDetail label="Business name" value={user.business_name} />}
              {role === "delivery" && <ProfileDetail label="Vehicle type" value={user.vehicle_type} />}
              <ProfileDetail label="Account ID" value={user.id} />
            </dl>
            <p className="mr-profile-explainer">Account details shown here come from your secure login. Complete or review role verification using the links below.</p>
          </section>
        </div>
        {(role === "seller" || role === "delivery") && <OrderAvailabilityPanel role={role} />}
        {(role === "seller" || role === "delivery") && <section className="mr-profile-card"><div className="mr-profile-section-title"><h2>Registered location</h2><p>Change the pickup or delivery service-area location used when you registered. Changes require administrator approval.</p></div><Link className="mr-profile-button primary" to={role === "seller" ? "/seller/location-change" : "/delivery/location-change"}>Request location change →</Link></section>}
        {links.length > 0 && <section className="mr-profile-card">
          <div className="mr-profile-section-title"><h2>Manage your account</h2><p>Go directly to the tools for your account.</p></div>
          <div className="mr-profile-link-grid">{links.map(({ title, path, description }) => (
            <Link key={path} to={path} className="mr-profile-link"><strong>{title}</strong><span>{description}</span><span aria-hidden="true">→</span></Link>
          ))}</div>
        </section>}
      </div>
    </main>
  );
}
