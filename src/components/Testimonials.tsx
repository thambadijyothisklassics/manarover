import React, { useEffect, useState } from "react";
import {
  Star,
  ArrowLeft,
  ArrowRight,
  Heart,
  Sparkles,
} from "lucide-react";
import { testimonialData } from "../types/constants";
import "../styles/testimonials.css";

const Testimonials: React.FC = () => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visibleCards, setVisibleCards] = useState(3);

  const featured = testimonialData[0];
  const carouselItems = testimonialData.slice(1);
  const totalCards = carouselItems.length;

  useEffect(() => {
    const updateVisibleCards = () => {
      if (window.innerWidth <= 768) {
        setVisibleCards(1);
      } else if (window.innerWidth <= 1100) {
        setVisibleCards(2);
      } else {
        setVisibleCards(3);
      }
    };

    updateVisibleCards();
    window.addEventListener("resize", updateVisibleCards);
    return () => window.removeEventListener("resize", updateVisibleCards);
  }, []);

  useEffect(() => {
    setCurrentIndex(0);
  }, [visibleCards]);

  const handlePrevious = () => {
    setCurrentIndex((prev) =>
      prev === 0 ? Math.max(0, totalCards - visibleCards) : prev - 1,
    );
  };

  const handleNext = () => {
    setCurrentIndex((prev) =>
      prev + 1 > Math.max(0, totalCards - visibleCards) ? 0 : prev + 1,
    );
  };

  const slidePercentage = 100 / visibleCards;

  return (
    <>

      <section className="mr-testimonials">
        <div className="mr-testimonials-container">
          <header className="mr-testimonials-header">
            <div className="mr-testimonials-eyebrow">
              <Heart size={13} />
              Customer Stories
            </div>

            <h2 className="mr-testimonials-title">
              Freshness households trust every day.
            </h2>

            <p className="mr-testimonials-description">
              Real feedback from families across Hyderabad ordering daily
              groceries, farm-direct produce, and staples on Mana Rover.
            </p>
          </header>

          {featured && (
            <div className="mr-featured">
              <div className="mr-featured-main">
                <div className="mr-featured-label">
                  <Sparkles size={14} />
                  Featured Customer
                </div>

                <p className="mr-featured-review">{featured.review}</p>

                <div className="mr-featured-author">
                  <div className="mr-featured-avatar">{featured.initials}</div>
                  <div>
                    <p className="mr-featured-name">{featured.name}</p>
                    <span className="mr-featured-location">
                      {featured.location}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mr-featured-side">
                <div className="mr-featured-stat">
                  <span className="mr-featured-number">5.0</span>
                  <span className="mr-featured-stat-label">
                    Customer rating
                  </span>
                </div>

                <div>
                  <div className="mr-featured-stars">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star key={star} size={14} fill="currentColor" />
                    ))}
                  </div>

                  <p className="mr-featured-caption">
                    Trusted for accurate weights, clean sealing, and on-time
                    delivery windows.
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="mr-carousel-header">
            <h3 className="mr-carousel-heading">What our customers say</h3>

            <div className="mr-carousel-controls">
              <button
                type="button"
                className="mr-carousel-button"
                onClick={handlePrevious}
                aria-label="Previous testimonials"
              >
                <ArrowLeft size={16} />
              </button>

              <button
                type="button"
                className="mr-carousel-button"
                onClick={handleNext}
                aria-label="Next testimonials"
              >
                <ArrowRight size={16} />
              </button>
            </div>
          </div>

          <div className="mr-carousel-window">
            <div
              className="mr-carousel-track"
              style={{
                transform: `translateX(-${currentIndex * slidePercentage}%)`,
              }}
            >
              {carouselItems.map((item) => (
                <div className="mr-carousel-slide" key={item.id}>
                  <article className="mr-testimonial-card">
                    <div className="mr-card-top">
                      <div className="mr-card-stars">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star key={star} size={13} fill="currentColor" />
                        ))}
                      </div>

                      <div className="mr-card-icon">
                        <Heart size={13} />
                      </div>
                    </div>

                    <p className="mr-card-review">{item.review}</p>

                    <div className="mr-card-user">
                      <div className="mr-card-avatar">{item.initials}</div>
                      <div>
                        <p className="mr-card-name">{item.name}</p>
                        <span className="mr-card-location">
                          {item.location}
                        </span>
                      </div>
                    </div>
                  </article>
                </div>
              ))}
            </div>
          </div>

          <div className="mr-trust">
            <Heart size={13} fill="currentColor" />
            <span>
              Freshness and dependable service across our Mana Rover community
            </span>
          </div>
        </div>
      </section>
    </>
  );
};

export default Testimonials;
