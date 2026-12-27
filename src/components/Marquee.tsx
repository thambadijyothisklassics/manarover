import React from "react";
import { FaCheck } from "react-icons/fa";
import "../styles/marquee.css";

const Marquee: React.FC = () => {
  const marqueeText = "We are a FSSAI Certified Food Business.";

  return (
    <>

      <section className="fssai-marquee" aria-label={marqueeText}>
        <div className="fssai-marquee-track" aria-hidden="true">
          {[...Array(16)].map((_, index) => (
            <div className="fssai-marquee-item" key={index}>
              <FaCheck />
              <span>{marqueeText}</span>
            </div>
          ))}
        </div>
      </section>
    </>
  );
};

export default Marquee;
