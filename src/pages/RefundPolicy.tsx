import React from "react";
import "../styles/policy-about.css";
import {
  RotateCcw,
  Clock3,
  ShieldCheck,
  PackageCheck,
  AlertTriangle,
  CreditCard,
  CircleCheckBig,
  MessageCircle,
  ArrowRight,
} from "lucide-react";

const RefundPolicy: React.FC = () => {
  return (
    <div className="refund-page">
      <section className="refund-hero">
        <div className="refund-container">
          <div className="refund-hero-content">
            <div className="refund-badge">
              <RotateCcw />
              Refund &amp; Returns
            </div>

            <h1 className="refund-title">
              Refund <span>&amp; Returns</span>
            </h1>

            <p className="refund-description">
              We want every Mana Rover order to arrive fresh and in perfect
              condition. If something isn't right, we're here to help with a
              simple and transparent refund process.
            </p>
          </div>
        </div>
      </section>

      <section className="refund-content">
        <div className="refund-content-container">
          <div className="refund-section-heading">
            <span>Our Promise</span>
            <h2>When Refunds Apply</h2>
            <p>
              We carefully inspect every order before delivery. Refunds or
              replacements are available for eligible issues reported within
              the required timeframe.
            </p>
          </div>

          <div className="refund-grid">
            <div className="refund-card">
              <PackageCheck className="refund-icon" />
              <h3>Damaged Products</h3>
              <p>
                If produce or items arrive damaged or spoiled, contact us with
                photos within 24 hours of delivery.
              </p>
            </div>

            <div className="refund-card">
              <AlertTriangle className="refund-icon" />
              <h3>Incorrect Items</h3>
              <p>
                If you receive the wrong products, we'll replace them or issue a
                refund where applicable.
              </p>
            </div>

            <div className="refund-card">
              <Clock3 className="refund-icon" />
              <h3>Late Delivery</h3>
              <p>
                Refund eligibility for delayed deliveries depends on the cause
                and delivery conditions.
              </p>
            </div>
          </div>

          <section className="refund-feature-section">
            <div className="refund-feature">
              <div className="refund-feature-content">
                <span className="refund-label">
                  <RotateCcw size={14} />
                  Refund Process
                </span>

                <h2>How It Works</h2>

                <p className="refund-feature-description">
                  Our support team reviews every request carefully to ensure a
                  fair and transparent resolution.
                </p>

                <div className="refund-points">
                  <div className="refund-point">
                    <div className="refund-point-icon">
                      <CircleCheckBig />
                    </div>

                    <div>
                      <h4>Submit Your Request</h4>
                      <p>
                        Contact our customer support with your order number and
                        photographs if required.
                      </p>
                    </div>
                  </div>

                  <div className="refund-point">
                    <div className="refund-point-icon">
                      <ShieldCheck />
                    </div>

                    <div>
                      <h4>Verification</h4>
                      <p>
                        Our team verifies the issue and determines eligibility
                        based on our refund policy.
                      </p>
                    </div>
                  </div>

                  <div className="refund-point">
                    <div className="refund-point-icon">
                      <CreditCard />
                    </div>

                    <div>
                      <h4>Refund Processing</h4>
                      <p>
                        Approved refunds are processed back to the original
                        payment method within 5–7 business days.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="refund-feature-visual">
                <div className="refund-visual-icon">
                  <RotateCcw />
                </div>
              </div>
            </div>
          </section>

          <section className="refund-share-section">
            <div className="refund-share-card">
              <ShieldCheck className="refund-icon" />
              <h3>Non-Refundable Items</h3>
              <p>
                Products that have been consumed, stored improperly after
                delivery, or reported beyond the eligible period may not qualify
                for refunds.
              </p>
            </div>

            <div className="refund-share-card">
              <MessageCircle className="refund-icon" />
              <h3>Need Help?</h3>
              <p>
                Our customer support team is always available to resolve your
                concerns quickly and ensure a smooth shopping experience.
              </p>
            </div>
          </section>

          <div className="refund-footer-note">
            <ShieldCheck />
            Fresh products. Fair resolutions. Better experiences.
            <ArrowRight />
          </div>
        </div>
      </section>
    </div>
  );
};

export default RefundPolicy;
