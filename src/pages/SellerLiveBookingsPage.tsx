import { Link } from "react-router-dom";
import { SellerQuickLiveBookingsPanel } from "../components/SellerQuickLiveBookingsPanel";
import "../styles/seller-live-bookings.css";

/** Dedicated seller Quick Buy queue. The availability guard lives in the panel. */
export function SellerLiveBookingsPage() {
  return (
    <main className="seller-quick-live-page">
      <div className="seller-quick-page-heading">
        <div>
          <p className="seller-quick-eyebrow">SELLER PORTAL</p>
          <h1>Live Bookings</h1>
          <p>Respond to incoming Quick Commerce bookings for your Store, without waiting for the delivery manager.</p>
        </div>
        <div className="seller-quick-page-links">
          <Link to="/seller/dashboard">Seller Dashboard</Link>
          <Link to="/seller/bookings">All Seller Bookings</Link>
        </div>
      </div>
      <SellerQuickLiveBookingsPanel />
    </main>
  );
}
