import { Link } from "react-router-dom";
import { QuickDeliveryOffersPanel } from "../components/QuickDeliveryOffersPanel";
import "../styles/instant-delivery-dashboard.css";
import "../styles/live-bookings-page.css";

/**
 * Rider-only data comes from /react/api/delivery/quick-offers (403 for other roles).
 * Offers are reserved only by the server's atomic /accept action, not by the UI.
 */
export function LiveBookingsPage() {
  return (
    <main className="rider-live-bookings-page">
      <div className="rider-live-bookings-container">
        <header className="rider-live-hero">
          <div>
            <span className="rider-live-eyebrow">DELIVERY PARTNER · INSTANT BOOKINGS</span>
            <h1>Live Bookings</h1>
            <p>
              Quick Commerce requests are offered to all eligible nearby delivery partners.
              The first eligible rider to accept receives the booking automatically.
            </p>
          </div>
          <div className="rider-live-links">
            <Link to="/delivery/dashboard" className="rider-live-link">Back to Dashboard</Link>
            <Link to="/delivery/batches" className="rider-live-link">My Deliveries</Link>
          </div>
        </header>
        <QuickDeliveryOffersPanel />
        <p className="rider-live-privacy-note">
          Turn on both Taking Orders (on your dashboard) and Instant Delivery (above) to receive new requests.
          An offer is only a notification; the delivery is yours once the server confirms acceptance.
          Declining an offer only hides it for you; other available riders can still accept it.
        </p>
      </div>
    </main>
  );
}
