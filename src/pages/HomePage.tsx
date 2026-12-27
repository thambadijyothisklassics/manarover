import { Link } from "react-router-dom";
import { shopLandingHref } from "../lib/shopDelivery";
import "../styles/shop-delivery-navigation.css";

/** Separate shop pages own all category trees and item grids. */
export function HomePage() {
  return <main className="shop-chooser-home">
    <div className="shop-chooser-intro">
      <span className="shop-chooser-eyebrow">Explore our collections</span>
      <h1>How would you like to shop?</h1>
      <p>Select a delivery type to see its categories on the left and products on the right.</p>
    </div>
    <div className="shop-chooser-grid">
      <Link className="shop-chooser-card" to={shopLandingHref("quick")}>
        <span className="shop-chooser-emoji" aria-hidden="true">⚡</span>
        <h2>Quick Commerce</h2>
        <p>Everyday essentials with a quick delivery estimate in minutes.</p>
        <strong>Browse Quick Commerce categories →</strong>
      </Link>
      <Link className="shop-chooser-card" to={shopLandingHref("general")}>
        <span className="shop-chooser-emoji" aria-hidden="true">📅</span>
        <h2>RoverMart</h2>
        <p>Explore scheduled deliveries with the expected arrival date shown before ordering.</p>
        <strong>Browse RoverMart categories →</strong>
      </Link>
      <Link className="shop-chooser-card" to={shopLandingHref("farmer")}>
        <span className="shop-chooser-emoji" aria-hidden="true">🌾</span>
        <h2>Farmer Products</h2>
        <p>Produce and farm goods from approved farmers, with expected-date delivery.</p>
        <strong>Browse Farmer Products categories →</strong>
      </Link>
    </div>
  </main>;
}
