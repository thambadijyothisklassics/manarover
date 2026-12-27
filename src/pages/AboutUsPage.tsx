import React from "react";
import Marquee from "../components/Marquee";
import { aboutUsContent, qualityPromiseData } from "../types/constants";
import {
  Heart,
  Leaf,
  ShieldCheck,
  Sparkles,
  CheckCircle2
} from "lucide-react";
import "../styles/policy-about.css";

const AboutUsPage: React.FC = () => {
  return (
    <>

      <div className="about-page">
        <section className="about-hero">
          <div className="about-container">
            <div className="about-hero-content">
              <div className="about-badge">
                <Leaf />
                About Mana Rover
              </div>

              <h1>
                Fresh <span>Fruit,</span>
                <br />
                Pure Passion
              </h1>

              <p className="about-hero-description">
                We bring fresh fruits and thoughtful nutrition choices
                closer to your everyday life, with quality and freshness
                at the heart of everything we do.
              </p>
            </div>
          </div>
        </section>

        <Marquee />

        <section className="about-story">
          <div className="about-container">
            <div className="about-story-grid">
              <div className="about-story-content">
                <div className="about-section-label">
                  <Heart />
                  Our Story
                </div>

                <h2>
                  Freshness With a <span>Purpose.</span>
                </h2>

                <div className="about-story-text">
                  {aboutUsContent.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>

                <div className="about-story-highlight">
                  <div className="about-story-highlight-icon">
                    <Sparkles />
                  </div>

                  <div>
                    <strong>Made for everyday wellness</strong>

                    <span>
                      Simple, fresh and carefully chosen for your
                      everyday routine.
                    </span>
                  </div>
                </div>
              </div>

              <div className="about-story-visual">
                <div className="about-logo-wrapper">
                  <div className="about-logo-wordmark" aria-label="Mana Rover">MANA ROVER</div>
                </div>

                <div className="about-visual-tag">
                  <Leaf />
                  Freshness First
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="about-quality">
          <div className="about-container">
            <div className="about-quality-header">
              <div className="about-section-label">
                <ShieldCheck />
                Our Quality Promise
              </div>

              <h2>
                Quality You Can <span>Trust.</span>
              </h2>

              <p>
                From selecting the right produce to preparing every order,
                we focus on delivering freshness, quality and a better
                everyday experience.
              </p>
            </div>

            <div className="about-quality-grid">
              {qualityPromiseData.map((item, index) => (
                <article className="about-quality-card" key={item.id}>
                  <div className="about-quality-image">
                    <div className="about-quality-number">
                      {String(index + 1).padStart(2, "0")}
                    </div>

                    <img
                      src={item.image}
                      alt={item.title}
                      loading="lazy"
                    />
                  </div>

                  <div className="about-quality-content">
                    <h3>{item.title}</h3>

                    <p>{item.description}</p>

                    <div className="about-quality-footer">
                      <CheckCircle2 />
                      Mana Rover Quality Promise
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="about-final">
          <div className="about-container">
            <div className="about-final-content">
              <div className="about-final-icon">
                <Heart />
              </div>

              <h2>Fresh Choices. Better Living.</h2>

              <p>
                We're building a simpler way to make fresh, wholesome
                choices part of your everyday life.
              </p>

              <div className="about-final-line" />
            </div>
          </div>
        </section>
      </div>
    </>
  );
};

export default AboutUsPage;
