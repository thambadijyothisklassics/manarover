import React, { useState } from "react";
import { motion } from "framer-motion";
import { Plus, Minus, ArrowRight } from "lucide-react";
import "../styles/faq.css";

interface FAQItem {
  question: string;
  answer: string;
}

const FAQ_ITEMS: FAQItem[] = [
  {
    question: "What areas does Mana Rover deliver to?",
    answer:
      "Mana Rover delivers across Hyderabad, covering homes, apartments, offices and communities in many areas. Our delivery network is continuously expanding to reach more customers.",
  },
  {
    question: "How does Mana Rover verify product quality and hygiene?",
    answer:
      "Every seller and farm partner follows batch inspection, weight verification, and tamper-safe packing checks before orders are dispatched for doorstep delivery.",
  },
  {
    question: "What is the difference between Quick Commerce, RoverMart, and Farm Direct?",
    answer:
      "Quick Commerce connects you with nearby sellers for fast local delivery, RoverMart offers full grocery catalogues on scheduled slots, and Farm Direct sources produce straight from verified farms.",
  },
  {
    question: "Do you offer recurring subscriptions?",
    answer:
      "Yes. You can subscribe to recurring grocery, dairy, and produce schedules for regular doorstep deliveries on the days you choose.",
  },
  {
    question: "What products does Mana Rover offer?",
    answer:
      "Mana Rover offers daily groceries, fresh vegetables and greens, grains, pantry staples, dairy essentials, and farm-direct produce across Quick Commerce, RoverMart and Farm Direct.",
  },
  {
    question: "How can I place an order?",
    answer:
      "Choose Quick Commerce, RoverMart, or Farm Direct, select the items you want, pick a saved address, and continue through our checkout process.",
  },
  {
    question: "What payment options are available?",
    answer:
      "Available payment methods are shown during checkout, including online UPI/cards via Razorpay and Cash on Delivery where eligible.",
  },
];

const FAQ: React.FC = () => {
  const [activeIndex, setActiveIndex] = useState<number | null>(0);

  const toggleFAQ = (index: number) => {
    setActiveIndex((current) => (current === index ? null : index));
  };

  return (
    <>

      <motion.section
        className="mr-faq"
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.15 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="faq-container">
          <div className="faq-layout">
            <div className="faq-intro">
              <span className="faq-eyebrow">FAQ</span>

              <h2 className="faq-title">Everything You Need To Know.</h2>

              <p className="faq-description">
                Have a question about Mana Rover, our products or delivery? Here
                are some answers to help you get started.
              </p>
            </div>

            <div className="faq-list">
              {FAQ_ITEMS.map((item, index) => {
                const isActive = activeIndex === index;

                return (
                  <div
                    className={`faq-item ${isActive ? "active" : ""}`}
                    key={item.question}
                  >
                    <button
                      type="button"
                      className="faq-question"
                      onClick={() => toggleFAQ(index)}
                      aria-expanded={isActive}
                    >
                      <span className="faq-question-text">
                        {item.question}
                      </span>

                      <span className="faq-icon">
                        {isActive ? <Minus /> : <Plus />}
                      </span>
                    </button>

                    <div className="faq-answer-wrapper">
                      <div className="faq-answer-inner">
                        <p className="faq-answer">{item.answer}</p>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="faq-bottom">
                <div className="faq-bottom-link">
                  <span>Fresh answers. Simple choices.</span>

                  <span className="faq-bottom-arrow">
                    <ArrowRight />
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>
    </>
  );
};

export default FAQ;
