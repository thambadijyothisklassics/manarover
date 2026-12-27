import React from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import {
  Sprout,
  Truck,
  Leaf,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";
import "../styles/start-journey.css";

const StartJourney: React.FC = () => {
  const navigate = useNavigate();
  const scrollToCatalogue = () => {
    const catalogueSection = document.getElementById("catalogue");
    if (!catalogueSection) {
      navigate("/quick-buy");
      return;
    }
    const y = catalogueSection.getBoundingClientRect().top + window.scrollY - 88;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  };

  return (
    <>

      <motion.section
        className="start-journey"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="start-journey-container">
          <div className="start-journey-card">
            <div className="start-journey-content">
              <div className="start-journey-badge">
                <span className="start-journey-dot" />
                Freshness You Can Feel
              </div>

              <h2 className="start-journey-title">
                Everyday Groceries, Simplified
              </h2>

              <p className="start-journey-description">
                Fresh produce, household pantry staples, and recurring daily
                subscriptions packed carefully and delivered across Hyderabad.
              </p>

              <div className="start-journey-features">
                <div className="start-journey-feature">
                  <span className="start-journey-feature-icon">
                    <Sprout />
                  </span>
                  <span>Farm Direct</span>
                </div>

                <div className="start-journey-feature">
                  <span className="start-journey-feature-icon">
                    <Truck />
                  </span>
                  <span>Scheduled Delivery</span>
                </div>

                <div className="start-journey-feature">
                  <span className="start-journey-feature-icon">
                    <Leaf />
                  </span>
                  <span>Daily Freshness</span>
                </div>

                <div className="start-journey-feature">
                  <span className="start-journey-feature-icon">
                    <ShieldCheck />
                  </span>
                  <span>Quality Verified</span>
                </div>
              </div>

              <div className="start-journey-actions">
                <button
                  type="button"
                  className="start-journey-primary"
                  onClick={scrollToCatalogue}
                >
                  Shop Groceries
                  <ArrowRight />
                </button>

              </div>

              <div className="start-journey-note">
                Freshly packed · Carefully delivered · Everyday goodness
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default StartJourney;
