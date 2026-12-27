import React from "react";
import "../styles/policy-about.css";
import {
  UserRound,
  Zap,
  Cookie,
  ShieldCheck,
  LockKeyhole,
  CreditCard,
  Activity,
  UsersRound,
  UserCog,
  ArrowRight,
} from "lucide-react";

const PrivacyPolicy: React.FC = () => {
  return (
    <div className="privacy-page">
      <section className="privacy-hero">
        <div className="privacy-container">
          <div className="privacy-hero-content">
            <div className="privacy-badge">
              <ShieldCheck className="privacy-badge-icon" />
              Your Privacy Matters
            </div>

            <h1 className="privacy-title">
              Privacy <span>Policy</span>
            </h1>

            <p className="privacy-hero-description">
              At Mana Rover, we believe your privacy is just as important as
              delivering fresh and healthy products. We are committed to
              protecting your personal information and providing a safe,
              transparent and secure experience.
            </p>
          </div>
        </div>
      </section>

      <section className="privacy-content">
        <div className="privacy-content-container">
          <div className="privacy-section-heading">
            <span className="privacy-section-label">Information &amp; Privacy</span>

            <h2>How We Collect &amp; Use Your Information</h2>

            <p>
              We collect only the information required to provide you with a
              secure, seamless and personalized Mana Rover experience.
            </p>
          </div>

          <div className="privacy-grid">
            <div className="privacy-card">
              <div className="privacy-card-icon">
                <UserRound />
              </div>

              <h3>Information We Collect</h3>

              <p>
                We collect basic information when you create an account, place
                an order or contact our support team.
              </p>

              <ul>
                <li>Name &amp; Contact Details</li>
                <li>Delivery Address</li>
                <li>Order History</li>
                <li>Payment Information</li>
                <li>Account Preferences</li>
              </ul>
            </div>

            <div className="privacy-card">
              <div className="privacy-card-icon">
                <Zap />
              </div>

              <h3>How We Use Your Information</h3>

              <p>
                Your information helps us process orders, manage deliveries,
                improve support and create a better shopping experience.
              </p>

              <ul>
                <li>Order Processing</li>
                <li>Delivery Management</li>
                <li>Customer Support</li>
                <li>Personalized Experience</li>
                <li>Fraud Prevention</li>
              </ul>
            </div>

            <div className="privacy-card">
              <div className="privacy-card-icon">
                <Cookie />
              </div>

              <h3>Cookies &amp; Analytics</h3>

              <p>
                Cookies help improve website performance, remember preferences
                and help us understand how customers use Mana Rover.
              </p>

              <ul>
                <li>Remember Preferences</li>
                <li>Shopping Experience</li>
                <li>Website Analytics</li>
                <li>Performance Monitoring</li>
                <li>Website Improvements</li>
              </ul>
            </div>
          </div>

          <section className="privacy-feature-section">
            <div className="privacy-feature">
              <div className="privacy-feature-content">
                <span className="privacy-label">
                  <ShieldCheck size={14} />
                  Security First
                </span>

                <h2>Keeping Your Information Safe</h2>

                <p>
                  Protecting your personal information is a priority. We follow
                  modern security practices to help keep your account and
                  information protected.
                </p>

                <div className="privacy-points">
                  <div className="privacy-point">
                    <div className="privacy-point-icon">
                      <LockKeyhole />
                    </div>

                    <div>
                      <h4>Secure Authentication</h4>
                      <p>
                        Protected login and secure communication for your Mana
                        Rover account.
                      </p>
                    </div>
                  </div>

                  <div className="privacy-point">
                    <div className="privacy-point-icon">
                      <CreditCard />
                    </div>

                    <div>
                      <h4>Safe Payments</h4>
                      <p>
                        Payments are handled through trusted and secure payment
                        providers.
                      </p>
                    </div>
                  </div>

                  <div className="privacy-point">
                    <div className="privacy-point-icon">
                      <Activity />
                    </div>

                    <div>
                      <h4>Continuous Monitoring</h4>
                      <p>
                        We monitor our systems to identify and respond to
                        suspicious activity.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="privacy-feature-image">
                <div className="privacy-feature-image-inner">
                  <ShieldCheck />
                </div>
              </div>
            </div>
          </section>

          <section className="privacy-share-section">
            <div className="privacy-share-card">
              <div className="privacy-share-icon">
                <UsersRound />
              </div>

              <h3>When We Share Information</h3>

              <p>
                We do not sell your personal information. Information is shared
                only when necessary to provide our services or meet legal
                requirements.
              </p>

              <ul>
                <li>Delivery Partners</li>
                <li>Payment Gateway Providers</li>
                <li>Cloud Services</li>
                <li>Customer Support</li>
                <li>Legal Compliance</li>
              </ul>
            </div>

            <div className="privacy-share-card">
              <div className="privacy-share-icon">
                <UserCog />
              </div>

              <h3>Your Privacy Rights</h3>

              <p>
                You may request access to your information, update your details
                or request account deletion, subject to applicable requirements.
              </p>

              <ul>
                <li>Access Your Data</li>
                <li>Update Information</li>
                <li>Delete Account</li>
                <li>Withdraw Consent</li>
                <li>Export Personal Data</li>
              </ul>
            </div>
          </section>

          <div className="privacy-footer-note">
            <ShieldCheck />
            Your information deserves to stay protected
            <ArrowRight />
          </div>
        </div>
      </section>
    </div>
  );
};

export default PrivacyPolicy;
