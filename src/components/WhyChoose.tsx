import React from "react";
import { motion } from "framer-motion";
import { ShieldCheck, Sparkles, CheckCircle2 } from "lucide-react";

import fssaiLogo from "../assets/images/faasi.png";
import { qualityPromiseData } from "../types/constants";
import "../styles/why-choose.css";

const WhyChoose: React.FC = () => {
  return (
    <>

      <motion.section
        className="mr-why"
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="mr-why-container">
          <div className="mr-why-header">
            <p className="mr-why-eyebrow">
              <ShieldCheck size={14} />
              WHY MANA ROVER
            </p>

            <h2 className="mr-why-title">
              Daily groceries.
              <span> Delivered right.</span>
            </h2>

            <p className="mr-why-description">
              From verified produce sourcing to clean batch inspection and
              sealed packing across every delivery channel.
            </p>
          </div>

          <div className="mr-why-grid">
            {qualityPromiseData.map((item, index) => (
              <motion.article
                className="mr-why-card"
                key={item.id}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{
                  duration: 0.4,
                  delay: index * 0.08,
                  ease: [0.22, 1, 0.36, 1],
                }}
              >
                <div className="mr-why-visual">
                  <motion.img
                    loading="lazy"
                    decoding="async"
                    src={item.image}
                    alt={item.title}
                    animate={{ y: [0, -3, 0] }}
                    transition={{
                      duration: 4.5 + index * 0.5,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }}
                  />
                </div>

                <div className="mr-why-content">
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              </motion.article>
            ))}
          </div>

          <div className="mr-why-statement">
            <CheckCircle2 aria-hidden="true" />
            <span>
              Mana Rover Quality Promise — verified sourcing, clean inspection,
              and tamper-safe packing on every household order.
            </span>
          </div>

          <div className="mr-why-bottom">
            <div className="mr-why-story">
              <div className="mr-why-story-top">
                <Sparkles size={15} />
                Everyday Essentials
              </div>

              <h3>
                Dependable groceries built around quality staples and fast
                fulfilment.
              </h3>
            </div>

            <div className="mr-why-fssai">
              <img
                loading="lazy"
                decoding="async"
                src={fssaiLogo}
                alt="FSSAI certification"
              />

              <div>
                <h3>FSSAI Certified Operations</h3>

                <p>
                  Handled and packed under food safety, weight, and hygiene
                  checks from supplier pickup to doorstep handoff.
                </p>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default WhyChoose;
