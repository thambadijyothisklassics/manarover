import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";
import { ArrowRight, Bike, Home, PackageCheck, ShoppingBag, Truck, Zap } from "lucide-react";

import stagePackagingImg from "../assets/images/hero-stage-1-packaging.png";
import stageDispatchImg from "../assets/images/hero-stage-2-dispatch.png";
import stageTransitImg from "../assets/images/hero-stage-3-transit.png";
import stageDeliveredImg from "../assets/images/hero-stage-4-delivered.png";
import "../styles/landing-commerce-hero.css";

interface StageConfig {
  id: string;
  label: string;
  image: string;
  alt: string;
  width: number;
  height: number;
  anchorXRatio: number;
  anchorYRatio: number;
  Icon: typeof PackageCheck;
}

const HERO_STAGES: StageConfig[] = [
  {
    id: "packaging",
    label: "Packaging",
    image: stagePackagingImg,
    alt: "Mana Rover associate packing groceries at a packaging table",
    width: 430,
    height: 705,
    anchorXRatio: 0.62,
    anchorYRatio: 0.56,
    Icon: PackageCheck,
  },
  {
    id: "dispatch",
    label: "Moving to Dispatch",
    image: stageDispatchImg,
    alt: "Mana Rover associate pushing stacked grocery parcels on a dispatch trolley",
    width: 534,
    height: 705,
    anchorXRatio: 0.66,
    anchorYRatio: 0.57,
    Icon: Truck,
  },
  {
    id: "transit",
    label: "On the Way",
    image: stageTransitImg,
    alt: "Mana Rover delivery rider riding a scooter with a grocery delivery box",
    width: 564,
    height: 705,
    anchorXRatio: 0.56,
    anchorYRatio: 0.56,
    Icon: Bike,
  },
  {
    id: "delivered",
    label: "Delivered",
    image: stageDeliveredImg,
    alt: "Mana Rover associate handing a grocery package to a customer at their doorstep",
    width: 620,
    height: 705,
    anchorXRatio: 0.44,
    anchorYRatio: 0.45,
    Icon: Home,
  },
];

interface Point {
  x: number;
  y: number;
}

interface RouteGeometry {
  width: number;
  height: number;
  points: Point[];
  paths: string[];
}

function buildConnectorPath(from: Point, to: Point, index: number): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const isRowWrap = dx < -40 || Math.abs(dy) > 65;

  if (isRowWrap) {
    // 2x2 tablet/mobile wrap curving cleanly between Row 1 and Row 2
    const midY = (from.y + to.y) * 0.5 + 22;
    return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${(from.x + 18).toFixed(1)} ${midY.toFixed(1)}, ${(to.x - 18).toFixed(1)} ${midY.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
  }

  const arcLift = index % 2 === 0 ? -34 : 28;
  const c1x = from.x + dx * 0.35;
  const c1y = from.y + arcLift;
  const c2x = from.x + dx * 0.65;
  const c2y = to.y + arcLift;
  return `M ${from.x.toFixed(1)} ${from.y.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
}

function HeroNew() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const stagesGridRef = useRef<HTMLDivElement>(null);
  const anchorRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const [activeStage, setActiveStage] = useState(0);
  const [route, setRoute] = useState<RouteGeometry | null>(null);

  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ["start start", "end start"],
  });
  const wordmarkParallaxY = useTransform(scrollYProgress, [0, 1], [0, 26]);
  const artworkParallaxY = useTransform(scrollYProgress, [0, 1], [0, -14]);

  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothTiltX = useSpring(pointerY, { stiffness: 160, damping: 22 });
  const smoothTiltY = useSpring(pointerX, { stiffness: 160, damping: 22 });

  useEffect(() => {
    if (prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveStage((prev) => (prev + 1) % HERO_STAGES.length);
    }, 1700);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion]);

  useLayoutEffect(() => {
    const container = stagesGridRef.current;
    if (!container) return;

    const measure = () => {
      const containerRect = container.getBoundingClientRect();
      if (containerRect.width <= 0 || containerRect.height <= 0) return;

      const points: Point[] = [];
      for (let i = 0; i < HERO_STAGES.length; i += 1) {
        const anchorEl = anchorRefs.current[i];
        if (!anchorEl) return;
        const rect = anchorEl.getBoundingClientRect();
        points.push({
          x: rect.left - containerRect.left + rect.width / 2,
          y: rect.top - containerRect.top + rect.height / 2,
        });
      }

      const paths = [
        buildConnectorPath(points[0], points[1], 0),
        buildConnectorPath(points[1], points[2], 1),
        buildConnectorPath(points[2], points[3], 2),
      ];

      setRoute({
        width: containerRect.width,
        height: containerRect.height,
        points,
        paths,
      });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    anchorRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });
    window.addEventListener("resize", measure);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  const handleStartShopping = () => {
    const catalogueSection = document.getElementById("catalogue");
    if (catalogueSection) {
      const headerHeight = window.innerWidth <= 1023 ? 66 : 78;
      const y = catalogueSection.getBoundingClientRect().top + window.scrollY - headerHeight - 12;
      window.scrollTo({ top: Math.max(0, y), behavior: prefersReducedMotion ? "auto" : "smooth" });
      return;
    }
    navigate("/quick-buy");
  };

  const handleVisualPointerMove = (event: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx * 4);
    pointerY.set(-ny * 3);
  };

  const handleVisualPointerLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  return (
    <section ref={heroRef} className="commerce-hero" aria-labelledby="commerce-hero-title">
      <motion.div
        className="commerce-hero__wordmark"
        aria-hidden="true"
        initial={prefersReducedMotion ? false : { opacity: 0, y: -14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
        style={prefersReducedMotion ? undefined : { y: wordmarkParallaxY }}
      >
        MANA ROVER
      </motion.div>

      <div className="commerce-hero__shell">
        <div className="commerce-hero__content">
          <motion.p
            className="commerce-hero__eyebrow"
            initial={prefersReducedMotion ? false : { opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          >
            <span aria-hidden="true" />
            UNIFIED COMMERCE
          </motion.p>

          <motion.h1
            id="commerce-hero-title"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.58, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          >
            Quick Commerce &amp;
            <span>RoverMart Together</span>
          </motion.h1>

          <motion.p
            className="commerce-hero__description"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
          >
            Shop from nearby sellers for fast delivery, explore the RoverMart catalogue, and
            buy farm-direct products — all in one place.
          </motion.p>

          <motion.div
            className="commerce-hero__actions"
            initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.button
              type="button"
              className="commerce-hero__button"
              onClick={handleStartShopping}
              whileHover={prefersReducedMotion ? undefined : { y: -2 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.98 }}
            >
              <span>Start Shopping</span>
              <span className="commerce-hero__button-icon" aria-hidden="true">
                <ArrowRight />
              </span>
            </motion.button>
          </motion.div>
        </div>

        <motion.div
          className="commerce-hero__visual"
          onMouseMove={handleVisualPointerMove}
          onMouseLeave={handleVisualPointerLeave}
          style={
            prefersReducedMotion
              ? undefined
              : {
                  y: artworkParallaxY,
                  rotateX: smoothTiltX,
                  rotateY: smoothTiltY,
                  transformPerspective: 1100,
                }
          }
        >
          <div className="commerce-hero__cards" aria-hidden="false">
            <motion.div
              className="commerce-hero__float-card commerce-hero__float-card--left"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: [0, -5, 0] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      opacity: { duration: 0.5, delay: 0.2 },
                      y: { duration: 4.4, repeat: Infinity, ease: "easeInOut" },
                    }
              }
            >
              <span className="commerce-hero__float-icon" aria-hidden="true">
                <Zap />
              </span>
              <div>
                <small>Near You</small>
                <strong>Fast Delivery</strong>
              </div>
            </motion.div>

            <motion.div
              className="commerce-hero__float-card commerce-hero__float-card--right"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
              animate={
                prefersReducedMotion
                  ? { opacity: 1 }
                  : { opacity: 1, y: [0, 5, 0] }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      opacity: { duration: 0.5, delay: 0.3 },
                      y: { duration: 4.8, repeat: Infinity, ease: "easeInOut" },
                    }
              }
            >
              <span className="commerce-hero__float-icon" aria-hidden="true">
                <ShoppingBag />
              </span>
              <div>
                <small>Full Catalogue</small>
                <strong>RoverMart</strong>
              </div>
            </motion.div>
          </div>

          <div ref={stagesGridRef} className="commerce-hero__stages" aria-label="Mana Rover delivery journey">
            {route && (
              <svg
                className="commerce-hero__route"
                viewBox={`0 0 ${route.width} ${route.height}`}
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id="mr-route-arrow"
                    viewBox="0 0 10 10"
                    refX="7"
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#CF293D" />
                  </marker>
                </defs>

                {route.paths.map((d, index) => {
                  const isActiveSegment =
                    !prefersReducedMotion && activeStage === index + 1;
                  return (
                    <g key={HERO_STAGES[index].id}>
                      <path
                        d={d}
                        className="commerce-hero__route-track"
                        markerEnd="url(#mr-route-arrow)"
                      />
                      <motion.path
                        d={d}
                        className={`commerce-hero__route-active${isActiveSegment ? " is-live" : ""}`}
                        markerEnd="url(#mr-route-arrow)"
                        initial={false}
                        animate={
                          prefersReducedMotion
                            ? { pathLength: 1, opacity: 0.9 }
                            : isActiveSegment
                              ? { pathLength: [0, 1], opacity: [0.35, 1] }
                              : { pathLength: 1, opacity: activeStage > index ? 0.85 : 0.25 }
                        }
                        transition={{ duration: 0.9, ease: "easeInOut" }}
                      />
                    </g>
                  );
                })}

                {route.points.map((pt, index) => {
                  const isActiveNode = !prefersReducedMotion && activeStage === index;
                  return (
                    <circle
                      key={`anchor-${HERO_STAGES[index].id}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={isActiveNode ? 6.5 : 5}
                      className={`commerce-hero__route-node${isActiveNode ? " is-active" : ""}`}
                    />
                  );
                })}
              </svg>
            )}

            {HERO_STAGES.map((stage, index) => {
              const Icon = stage.Icon;
              const isStageActive = !prefersReducedMotion && activeStage === index;
              return (
                <motion.div
                  key={stage.id}
                  className={`commerce-hero__stage${isStageActive ? " is-active" : ""}`}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.55,
                    delay: 0.12 + index * 0.1,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <div className="commerce-hero__figure">
                    <motion.img
                      src={stage.image}
                      alt={stage.alt}
                      width={stage.width}
                      height={stage.height}
                      loading="eager"
                      fetchPriority={index < 2 ? "high" : "auto"}
                      decoding="async"
                      animate={
                        prefersReducedMotion
                          ? undefined
                          : { y: isStageActive ? -4 : 0, scale: isStageActive ? 1.02 : 1 }
                      }
                      transition={{ duration: 0.4, ease: "easeOut" }}
                    />
                    <span
                      ref={(el) => {
                        anchorRefs.current[index] = el;
                      }}
                      className="commerce-hero__anchor"
                      style={{
                        left: `${stage.anchorXRatio * 100}%`,
                        top: `${stage.anchorYRatio * 100}%`,
                      }}
                      aria-hidden="true"
                    />
                  </div>

                  <div className={`commerce-hero__stage-pill${isStageActive ? " is-active" : ""}`}>
                    <span className="commerce-hero__stage-pill-icon" aria-hidden="true">
                      <Icon />
                    </span>
                    <span>{stage.label}</span>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

export default HeroNew;
