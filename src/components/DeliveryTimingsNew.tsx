import React from "react";
import { motion } from "framer-motion";
import {
  Sun,
  Moon,
  Clock3,
  Truck,
  Leaf,
} from "lucide-react";
import "../styles/delivery-timings-new.css";

type DeliverySlot = {
  id: number;
  label: string;
  time: string;
  type: "morning" | "night" | "neutral";
  icon: React.ReactNode;
};

const DELIVERY_SLOTS: DeliverySlot[] = [
  {
    id: 1,
    label: "Morning Delivery",
    time: "7:00 AM – 10:00 AM",
    type: "morning",
    icon: <Sun />,
  },
  {
    id: 2,
    label: "Midday Delivery",
    time: "11:00 AM – 2:00 PM",
    type: "neutral",
    icon: <Clock3 />,
  },
  {
    id: 3,
    label: "Evening Delivery",
    time: "4:00 PM – 7:00 PM",
    type: "neutral",
    icon: <Truck />,
  },
  {
    id: 4,
    label: "Night Delivery",
    time: "7:00 PM – 9:00 PM",
    type: "night",
    icon: <Moon />,
  },
];

const DeliveryTimingsNew: React.FC = () => {
  return (
    <>

      <motion.section
        className="delivery-new"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="delivery-new-container">
          <div className="delivery-new-header">
            <div className="delivery-new-label">
              <span className="delivery-new-label-dot" />
              Fresh When You Need It
            </div>

            <h2 className="delivery-new-title">
              Pick a Time That Works for You
            </h2>

            <p className="delivery-new-description">
              We carefully pack every order and deliver it at a convenient time,
              so your fresh produce reaches you ready to enjoy.
            </p>
          </div>

          <div className="delivery-new-grid">
            {DELIVERY_SLOTS.map((slot, index) => (
              <motion.div
                key={slot.id}
                className={`delivery-new-slot delivery-new-slot--${slot.type}`}
                initial={{ opacity: 0, y: 14 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.38, delay: index * 0.06 }}
              >
                <div className="delivery-new-slot-icon">{slot.icon}</div>

                <div>
                  <span className="delivery-new-slot-label">{slot.label}</span>
                  <span className="delivery-new-slot-time">{slot.time}</span>
                </div>
              </motion.div>
            ))}
          </div>

          <div className="delivery-new-footer">
            <div className="delivery-new-footer-text">
              <Leaf />
              Freshly packed for every delivery
            </div>

            <span className="delivery-new-note">Simple · Fresh · Reliable</span>
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default DeliveryTimingsNew;
