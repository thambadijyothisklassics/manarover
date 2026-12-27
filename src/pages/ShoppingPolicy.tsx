import React from "react";
import "../styles/policy-about.css";
import {
  ShoppingCart,
  Truck,
  PackageCheck,
  Clock3,
  MapPin,
  ShieldCheck,
  CircleCheckBig,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";

const ShoppingPolicy: React.FC = () => {
  return (
    <div className="shopping-page">
      <section className="shopping-hero">
        <div className="shopping-container">
          <div className="shopping-hero-content">
            <div className="shopping-badge">
              <ShoppingCart />
              Shopping Policy
            </div>

            <h1 className="shopping-title">
              Shopping <span>Policy</span>
            </h1>

            <p className="shopping-description">
              At Mana Rover, we are committed to providing a seamless shopping
              experience with fresh products, secure ordering, and reliable
              delivery. Please review our shopping policy before placing an
              order.
            </p>
          </div>
        </div>
      </section>

      <section className="shopping-content">
        <div className="shopping-content-container">
          <div className="shopping-section-heading">
            <span>Shop With Confidence</span>
            <h2>Everything You Need To Know</h2>
            <p>
              Our policies are designed to ensure transparency, freshness, and
              customer satisfaction with every order.
            </p>
          </div>

          <div className="shopping-grid">
            <div className="shopping-card">
              <PackageCheck className="shopping-icon" />
              <h3>Fresh Products</h3>
              <p>
                Every item is carefully selected, quality checked, and packed
                before dispatch to maintain maximum freshness.
              </p>
            </div>

            <div className="shopping-card">
              <Truck className="shopping-icon" />
              <h3>Fast Delivery</h3>
              <p>
                Orders are delivered within the estimated delivery window
                depending on your location and product availability.
              </p>
            </div>

            <div className="shopping-card">
              <ShieldCheck className="shopping-icon" />
              <h3>Secure Shopping</h3>
              <p>
                Your personal information and payment details are protected
                using secure payment gateways and encrypted transactions.
              </p>
            </div>
          </div>

          <section className="shopping-feature-section">
            <div className="shopping-feature">
              <div className="shopping-feature-content">
                <span className="shopping-label">
                  <ShoppingCart size={14} />
                  Order Guidelines
                </span>

                <h2>How Shopping Works</h2>

                <p className="shopping-feature-description">
                  To ensure smooth processing and delivery, please follow these
                  simple shopping guidelines while placing your order.
                </p>

                <div className="shopping-points">
                  <div className="shopping-point">
                    <div className="shopping-point-icon">
                      <CircleCheckBig />
                    </div>

                    <div>
                      <h4>Place Your Order</h4>
                      <p>
                        Browse our collection, add products to your cart, and
                        complete checkout with accurate delivery information.
                      </p>
                    </div>
                  </div>

                  <div className="shopping-point">
                    <div className="shopping-point-icon">
                      <Clock3 />
                    </div>

                    <div>
                      <h4>Order Confirmation</h4>
                      <p>
                        Orders are confirmed after successful payment and
                        availability verification.
                      </p>
                    </div>
                  </div>

                  <div className="shopping-point">
                    <div className="shopping-point-icon">
                      <MapPin />
                    </div>

                    <div>
                      <h4>Delivery</h4>
                      <p>
                        Ensure someone is available at the delivery address to
                        receive and inspect the order upon arrival.
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="shopping-feature-visual">
                <div className="shopping-visual-icon">
                  <ShoppingCart />
                </div>
              </div>
            </div>
          </section>

          <section className="shopping-share-section">
            <div className="shopping-share-card">
              <PackageCheck className="shopping-icon" />
              <h3>Order Cancellation</h3>
              <p>
                Orders can be cancelled before they are packed or dispatched.
                Once shipped, cancellations may no longer be possible.
              </p>
            </div>

            <div className="shopping-share-card">
              <Truck className="shopping-icon" />
              <h3>Delivery Policy</h3>
              <p>
                Delivery timings may vary due to weather, traffic, holidays, or
                unforeseen operational conditions. We strive to deliver every
                order as quickly as possible.
              </p>
            </div>
          </section>

          <div className="shopping-footer-note">
            <CheckCircle2 />
            Fresh products. Secure shopping. Reliable delivery.
            <ArrowRight />
          </div>
        </div>
      </section>
    </div>
  );
};

export default ShoppingPolicy;
