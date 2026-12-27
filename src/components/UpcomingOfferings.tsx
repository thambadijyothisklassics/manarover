import React from "react";
import { offerings } from "../types/constants";
import SingleOfferingCard from "./SingleOfferingCard";
import "../styles/upcoming-offerings.css";

const UpcomingOfferings: React.FC = () => {
  return (
    <>

      <section className="upcoming">
        <div className="upcoming-container">
          <header className="upcoming-header">
            <div className="launch-badge">
              <span className="launch-dot" />
              Coming Soon
            </div>

            <h2>More Goodness Is On Its Way.</h2>

            <p>
              We’re bringing more thoughtful nutrition choices to Mana Rover,
              made with the same focus on freshness, quality and everyday
              wellness.
            </p>
          </header>

          <div className="offering-grid">
            {offerings.map((item) => (
              <SingleOfferingCard key={item.id} item={item} />
            ))}
          </div>
        </div>
      </section>
    </>
  );
};

export default UpcomingOfferings;