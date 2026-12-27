import React from "react";
import "../styles/policy-about.css";
import {
  ShoppingBag,
  CreditCard,
  Truck,
  CheckCircle2,
  LockKeyhole,
  ShieldAlert,
  PackageCheck,
  Scale,
  FileText,
  ArrowRight,
} from "lucide-react";

const TermsAndConditions: React.FC = () => {
  return (
    <div className="terms-page">
      <section className="terms-hero">
        <div className="terms-container">
          <div className="terms-hero-content">
            <div className="terms-badge">
              <FileText className="terms-badge-icon" />
              User Agreement
            </div>

            <h1 className="terms-title">
              Terms &amp; <span>Conditions</span>
            </h1>

            <p className="terms-description">
              Welcome to Mana Rover. By accessing our website, creating an
              account or placing an order, you agree to follow these Terms &amp;
              Conditions. Please read them carefully before using our services.
            </p>
          </div>
        </div>
      </section>

      <section className="terms-content">
        <div className="terms-content-container">
          <div className="terms-section-heading">
            <span>Understanding Our Terms</span>
            <h2>Simple, Clear &amp; Transparent</h2>
            <p>
              These terms help keep the Mana Rover experience fair, reliable and
              enjoyable for everyone.
            </p>
          </div>

          <div className="terms-grid">
            <div className="terms-card">
              <div className="terms-card-icon">
                <ShoppingBag />
              </div>

              <h3>Orders</h3>

              <p>
                Orders are confirmed after successful payment and product
                availability. Mana Rover may modify or cancel orders when
                products are unavailable or unexpected circumstances arise.
              </p>
            </div>

            <div className="terms-card">
              <div className="terms-card-icon">
                <CreditCard />
              </div>

              <h3>Payments</h3>

              <p>
                Payments must be completed through approved payment methods.
                Prices shown on the website include applicable taxes unless
                otherwise mentioned.
              </p>
            </div>

            <div className="terms-card">
              <div className="terms-card-icon">
                <Truck />
              </div>

              <h3>Delivery</h3>

              <p>
                Delivery times are estimates and may vary depending on location,
                traffic, weather and operational conditions.
              </p>
            </div>
          </div>

          <section className="terms-feature-section">
            <div className="terms-feature">
              <div className="terms-feature-content">
                <span className="terms-label">
                  <ShieldAlert size={14} />
                  Customer Responsibilities
                </span>

                <h2>Using Mana Rover Responsibly</h2>

                <p>
                  Customers are expected to use the Mana Rover platform fairly
                  and lawfully while keeping their account information secure
                  and accurate.
                </p>

                <div className="terms-points">
                  <div className="terms-point">
                    <div className="terms-point-icon">
                      <CheckCircle2 />
                    </div>

                    <div>
                      <h4>Provide Accurate Information</h4>
                      <p>
                        Keep your account details, delivery address and contact
                        information up to date.
                      </p>
                    </div>
                  </div>

                  <div className="terms-point">
                    <div className="terms-point-icon">
                      <LockKeyhole />
                    </div>

                    <div>
                      <h4>Account Security</h4>
                      <p>
                        You are responsible for maintaining the confidentiality
                        of your account credentials.
                      </p>
                    </div>
                  </div>

                  <div className="terms-point">
                    <div className="terms-point-icon">
                      <ShieldAlert />
                    </div>

                    <div>
                      <h4>Prohibited Activities</h4>
                      <p>
                        Do not misuse the website, attempt unauthorized access
                        or engage in fraudulent transactions.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="terms-feature-visual">
                <div className="terms-feature-icon">
                  <Scale />
                </div>
              </div>
            </div>
          </section>

          <section className="terms-share-section">
            <div className="terms-share-card">
              <div className="terms-share-icon">
                <PackageCheck />
              </div>

              <h3>Returns &amp; Refunds</h3>

              <p>
                Refunds and replacements are subject to our applicable refund
                policy. Customers should report product issues as soon as
                possible after delivery.
              </p>
            </div>

            <div className="terms-share-card">
              <div className="terms-share-icon">
                <Scale />
              </div>

              <h3>Policy Updates</h3>

              <p>
                Mana Rover may update these Terms &amp; Conditions from time to
                time. Continued use of our services after an update indicates
                acceptance of the revised terms.
              </p>
            </div>
          </section>

          <div className="terms-footer-note">
            <FileText />
            Please review these terms before placing your order
            <ArrowRight />
          </div>
        </div>
      </section>
    </div>
  );
};

export default TermsAndConditions;
