import {
  FaFacebookF,
  FaGooglePlay,
  FaInstagram,
  FaLinkedinIn,
  FaXTwitter,
} from "react-icons/fa6";
import { NavLink } from "react-router-dom";

import "../styles/footer.css";

function Footer() {
  return (
    <>

      <footer className="footer">
        <div className="footer-container">
          <div className="footer-logo-section">
            <div className="footer-brand">MANA ROVER</div>
            <p className="footer-tagline">
              Quick Commerce, RoverMart &amp; Farm Direct groceries delivered with
              care.
            </p>
          </div>

          <div className="footer-column">
            <h3>Customer App</h3>

            <button
              type="button"
              className="store-btn"
              disabled
              title="Coming soon"
            >
              <FaGooglePlay />
              <div>
                <small>COMING SOON</small>
                <span>Google Play</span>
              </div>
            </button>
          </div>

          <div className="footer-column">
            <h3>Register</h3>

            <NavLink to="/register/user">User Registration</NavLink>
            <NavLink to="/register/seller">Seller Registration</NavLink>
            <NavLink to="/register/delivery">Delivery Registration</NavLink>
          </div>

          <div className="footer-column">
            <h3>Company</h3>

            <NavLink to="/">Home</NavLink>
            <NavLink to="/quick-buy">Quick Commerce</NavLink>
            <NavLink to="/juice">Shop</NavLink>
            <NavLink to="/about-us">About Us</NavLink>
            <NavLink to="/contact-us">Contact Us</NavLink>
          </div>

          <div className="footer-column">
            <h3>Legal</h3>

            <NavLink to="/privacy-policy">Privacy Policy</NavLink>
            <NavLink to="/terms-conditions">Terms &amp; Conditions</NavLink>
            <NavLink to="/refund-policy">Refund Policy</NavLink>
            <NavLink to="/shopping-policy">Shopping Policy</NavLink>
          </div>

          <div className="footer-column">
            <h3>Follow Us</h3>

            <div className="social-icons" role="group" aria-label="Mana Rover social media">
              <FaFacebookF />
              <FaInstagram />
              <FaLinkedinIn />
              <FaXTwitter />
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          © 2026 Mana Rover. All rights reserved.
        </div>
      </footer>
    </>
  );
}

export default Footer;
