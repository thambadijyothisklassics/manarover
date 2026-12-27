import React from "react";
import "../styles/single-offering-card.css";

interface OfferingItem {
    id: number;
    number: string;
    image: string;
    title: string;
    description: string;
}

interface SingleOfferingCardProps {
  item: OfferingItem;
}

const SingleOfferingCard: React.FC<SingleOfferingCardProps> = ({ item }) => {
  return (
    <>

      <article className="offering-card">
        <div className="offering-image-wrap">
          <div className="offering-status">
            <span className="offering-status-dot" />
            Coming Soon
          </div>

          <img
            className="offering-image"
            src={item.image}
            alt={item.title}
            loading="lazy"
          />
        </div>

        <div className="offering-content">
          <h3>{item.title}</h3>

          <p>{item.description}</p>

          <div className="offering-bottom">
            <span className="offering-bottom-text">
              Stay tuned for launch
            </span>

            <span className="offering-arrow" aria-hidden="true">
              →
            </span>
          </div>
        </div>
      </article>
    </>
  );
};

export default SingleOfferingCard;