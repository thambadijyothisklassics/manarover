import React from "react";
import { motion } from "framer-motion";
import {
  ShoppingBasket,
  SlidersHorizontal,
  PackageCheck,
  Truck,
  ArrowRight,
} from "lucide-react";
import "../styles/how-it-works.css";

interface Step {
  number: string;
  title: string;
  description: string;
  icon: React.ElementType;
}

const steps: Step[] = [
  {
    number: "01",
    title: "Choose Your Channel",
    description:
      "Shop rapid Quick Commerce, scheduled RoverMart hauls, or fresh Farm Direct staples in one place.",
    icon: ShoppingBasket,
  },
  {
    number: "02",
    title: "Select Your Essentials",
    description:
      "Pick fresh produce, dairy, pantry groceries, or recurring subscriptions tailored to your home.",
    icon: SlidersHorizontal,
  },
  {
    number: "03",
    title: "Inspected & Sealed",
    description:
      "Verified sellers inspect weights and pack every grocery order cleanly in tamper-safe bags.",
    icon: PackageCheck,
  },
  {
    number: "04",
    title: "Delivered on Schedule",
    description:
      "Tracked doorstep delivery across Hyderabad during the slot window you selected.",
    icon: Truck,
  },
];

const HowItWorks: React.FC = () => {
  return (
    <>

      <motion.section
        className="how-it-works"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="how-container">
          <div className="how-card">
            <header className="how-header">
              <span className="how-eyebrow">How It Works</span>

              <h2 className="how-title">Freshness, Made Simple.</h2>

              <p className="how-description">
                From choosing your favourites to receiving them at your
                doorstep, Mana Rover keeps your journey fresh, simple and
                convenient.
              </p>
            </header>

            <div className="how-steps">
              {steps.map((step, index) => {
                const Icon = step.icon;

                return (
                  <motion.article
                    className="how-step"
                    key={step.number}
                    initial={{ opacity: 0, y: 16 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.4, delay: index * 0.08 }}
                  >
                    <div className="how-icon-wrap">
                      <Icon className="how-icon" />
                    </div>

                    <span className="how-number">{step.number}</span>

                    <h3 className="how-step-title">{step.title}</h3>

                    <p className="how-step-description">{step.description}</p>
                  </motion.article>
                );
              })}
            </div>

            <div className="how-bottom">
              <div className="how-bottom-line">
                <span>Fresh choices. Every day.</span>

                <span className="how-bottom-arrow">
                  <ArrowRight />
                </span>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default HowItWorks;
