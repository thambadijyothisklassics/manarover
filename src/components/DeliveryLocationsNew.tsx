import React from "react";
import { motion } from "framer-motion";
import {
  MapPin,
  Navigation,
  CircleCheck,
} from "lucide-react";
import "../styles/delivery-locations-new.css";

const DELIVERY_AREAS = [
  "Gachibowli",
  "Madhapur",
  "Kondapur",
  "Hitech City",
  "Banjara Hills",
  "Jubilee Hills",
  "Kukatpally",
  "Manikonda",
  "ECIL",
  "Kokapet",
  "Financial District",
  "Begumpet",
  "Secunderabad",
  "Miyapur",
  "Nanakramguda",
  "Mehdipatnam",
];

const DeliveryLocationsNew: React.FC = () => {
  return (
    <>

      <motion.section
        className="delivery-locations-new"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="delivery-locations-new-container">
          <header className="delivery-locations-header">
            <div className="delivery-locations-label">
              <MapPin />
              Where We Deliver
            </div>

            <h2 className="delivery-locations-title">
              Freshness Across Hyderabad
            </h2>

            <p className="delivery-locations-description">
              Mana Rover delivers fresh groceries, farm produce, and daily
              essentials across Hyderabad — straight from verified local sellers
              and partner farms to your doorstep.
            </p>
          </header>

          <div className="delivery-wide-highlight">
            <div className="delivery-highlight-left">
              <div className="delivery-highlight-icon">
                <Navigation />
              </div>

              <div className="delivery-highlight-content">
                <h3>We Deliver Across Hyderabad</h3>

                <p>
                  Our delivery network covers Hyderabad and surrounding areas,
                  with more locations continuously being added.
                </p>
              </div>
            </div>

            <div className="delivery-highlight-badge">
              <CircleCheck />
              Hyderabad Wide Delivery
            </div>
          </div>

          <div className="delivery-areas">
            {DELIVERY_AREAS.map((area) => (
              <div className="delivery-area" key={area}>
                <span className="delivery-area-icon">
                  <MapPin />
                </span>

                <span className="delivery-area-name">{area}</span>
              </div>
            ))}
          </div>

          <div className="delivery-bottom">
            <MapPin />
            Serving customers across Hyderabad and nearby areas
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default DeliveryLocationsNew;
