import { useMemo, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

export interface DailySeriesPoint {
  dateKey: string;
  label: string;
  value: number;
  previousValue?: number;
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

export interface SettlementBarPoint {
  key: string;
  label: string;
  sellerAmount: number;
  deliveryAmount: number;
  totalAmount: number;
  isCurrent?: boolean;
}

function formatCompactInr(amount: number, symbol = "₹"): string {
  const abs = Math.abs(amount);
  if (abs >= 100000) return `${symbol}${(amount / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${symbol}${(amount / 1000).toFixed(1)}k`;
  return `${symbol}${Math.round(amount)}`;
}

function formatFullInr(amount: number, symbol = "₹"): string {
  return `${symbol}${Number(amount || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function GmvMiniBarChart({
  points,
  currency = "₹",
  unavailable,
}: {
  points: DailySeriesPoint[];
  currency?: string;
  unavailable?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const visible = useMemo(() => points.slice(-14), [points]);
  const maxVal = useMemo(
    () => Math.max(1, ...visible.map((p) => p.value)),
    [visible],
  );

  if (unavailable) {
    return (
      <div
        style={{
          height: 76,
          display: "flex",
          alignItems: "center",
          fontSize: 12,
          color: "rgba(255,255,255,0.85)",
          borderTop: "1px solid rgba(255,255,255,0.22)",
          paddingTop: 10,
        }}
      >
        GMV series unavailable for this session.
      </div>
    );
  }

  if (!visible.length || visible.every((p) => p.value === 0)) {
    return (
      <div
        style={{
          height: 76,
          display: "flex",
          alignItems: "center",
          fontSize: 12,
          color: "rgba(255,255,255,0.88)",
          borderTop: "1px solid rgba(255,255,255,0.22)",
          paddingTop: 10,
        }}
      >
        No captured order GMV recorded in this period.
      </div>
    );
  }

  const activePoint = hoveredIdx !== null ? visible[hoveredIdx] : null;

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div
        style={{
          minHeight: 18,
          display: "flex",
          justifyContent: "space-between",
          fontSize: 11.5,
          color: "rgba(255,255,255,0.92)",
        }}
      >
        <span>
          {activePoint ? activePoint.label : `Last ${visible.length} days`}
        </span>
        <strong style={{ fontVariantNumeric: "tabular-nums" }}>
          {activePoint ? formatFullInr(activePoint.value, currency) : ""}
        </strong>
      </div>

      <svg
        viewBox={`0 0 ${visible.length * 18} 60`}
        width="100%"
        height="60"
        preserveAspectRatio="none"
        role="img"
        aria-label={`GMV trend across ${visible.length} days`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {visible.map((point, index) => {
          const barHeight = Math.max(
            point.value > 0 ? 7 : 3,
            Math.round((point.value / maxVal) * 54),
          );
          const x = index * 18 + 3;
          const y = 58 - barHeight;
          const isPeak = point.value === maxVal && maxVal > 0;
          const isHovered = hoveredIdx === index;

          return (
            <motion.rect
              key={point.dateKey}
              x={x}
              y={y}
              width="12"
              height={barHeight}
              rx="3"
              fill={
                isHovered || isPeak
                  ? "#FFFFFF"
                  : "rgba(255,255,255,0.48)"
              }
              initial={reduceMotion ? false : { scaleY: 0 }}
              animate={{ scaleY: 1 }}
              transition={{ duration: 0.28, delay: Math.min(index * 0.02, 0.25) }}
              style={{ transformOrigin: `${x + 6}px 58px`, cursor: "pointer" }}
              onMouseEnter={() => setHoveredIdx(index)}
            />
          );
        })}
      </svg>
    </div>
  );
}

export function RevenuePulseChart({
  points,
  currency = "₹",
  unavailableMessage,
  height = 220,
}: {
  points: DailySeriesPoint[];
  currency?: string;
  unavailableMessage?: string;
  height?: number;
}) {
  const reduceMotion = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 760;
  const padL = 54;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const hasPrevious = useMemo(
    () => points.some((p) => Number(p.previousValue || 0) > 0),
    [points],
  );

  const maxVal = useMemo(() => {
    const rawMax = Math.max(
      0,
      ...points.map((p) => Math.max(p.value, Number(p.previousValue || 0))),
    );
    return rawMax > 0 ? rawMax * 1.15 : 100;
  }, [points]);

  const hasData = useMemo(
    () => points.some((p) => p.value > 0 || Number(p.previousValue || 0) > 0),
    [points],
  );

  if (unavailableMessage) {
    return (
      <div className="mr-admin-empty" style={{ minHeight: height }}>
        <h3>Revenue history unavailable</h3>
        <p>{unavailableMessage}</p>
      </div>
    );
  }

  if (!points.length || !hasData) {
    return (
      <div className="mr-admin-empty" style={{ minHeight: height }}>
        <h3>No captured revenue in this period</h3>
        <p>
          Completed Razorpay or checkout payment records for the selected date range
          will plot automatically here.
        </p>
      </div>
    );
  }

  const stepX = points.length > 1 ? plotW / (points.length - 1) : plotW;
  const toX = (idx: number) =>
    points.length > 1 ? padL + idx * stepX : padL + plotW / 2;
  const toY = (val: number) =>
    padT + plotH - Math.max(0, Math.min(1, val / maxVal)) * plotH;

  const currentPath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(p.value).toFixed(1)}`)
    .join(" ");

  const prevPath = hasPrevious
    ? points
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"}${toX(i).toFixed(1)},${toY(
              Number(p.previousValue || 0),
            ).toFixed(1)}`,
        )
        .join(" ")
    : "";

  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const labelIndices =
    points.length <= 7
      ? points.map((_, i) => i)
      : [0, Math.floor((points.length - 1) / 2), points.length - 1];
  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;

  return (
    <div className="mr-chart-box">
      {hovered && (
        <div className="mr-chart-tooltip" role="status">
          <div style={{ fontWeight: 600 }}>{hovered.label}</div>
          <div style={{ color: "var(--mr-red)", fontWeight: 600 }}>
            Current: {formatFullInr(hovered.value, currency)}
          </div>
          {hasPrevious && (
            <div style={{ color: "var(--mr-muted)" }}>
              Previous: {formatFullInr(Number(hovered.previousValue || 0), currency)}
            </div>
          )}
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="img"
        aria-label={`Revenue pulse line chart across ${points.length} days`}
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {ticks.map((ratio) => {
          const y = padT + plotH - ratio * plotH;
          return (
            <g key={ratio}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke="#E5E7EB"
                strokeWidth="1"
              />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fill="#60616A"
                fontSize="11"
                fontFamily="Inter, sans-serif"
              >
                {formatCompactInr(maxVal * ratio, currency)}
              </text>
            </g>
          );
        })}

        {labelIndices.map((idx) => (
          <text
            key={points[idx]?.dateKey || idx}
            x={toX(idx)}
            y={height - 6}
            textAnchor="middle"
            fill="#60616A"
            fontSize="11"
            fontFamily="Inter, sans-serif"
          >
            {points[idx]?.label || ""}
          </text>
        ))}

        {prevPath && (
          <path
            d={prevPath}
            fill="none"
            stroke="#9CA3AF"
            strokeWidth="1.6"
            strokeDasharray="4 4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        <motion.path
          d={currentPath}
          fill="none"
          stroke="#CF293D"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduceMotion ? false : { pathLength: 0, opacity: 0.5 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
        />

        {hoveredIdx !== null && (
          <line
            x1={toX(hoveredIdx)}
            y1={padT}
            x2={toX(hoveredIdx)}
            y2={padT + plotH}
            stroke="#E5E7EB"
            strokeWidth="1.2"
          />
        )}

        {points.map((point, idx) => {
          const cx = toX(idx);
          const cy = toY(point.value);
          const isActive = hoveredIdx === idx;
          return (
            <g key={point.dateKey}>
              {(isActive || points.length <= 15) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isActive ? 5 : 3}
                  fill={isActive ? "#CF293D" : "#FFFFFF"}
                  stroke="#CF293D"
                  strokeWidth="2"
                />
              )}
              <rect
                x={cx - Math.max(8, stepX / 2)}
                y={padT}
                width={Math.max(16, stepX)}
                height={plotH}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function FulfilmentDonutChart({
  slices,
  centerValue,
  centerCaption,
  unavailable,
}: {
  slices: DonutSlice[];
  centerValue: string;
  centerCaption: string;
  unavailable?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const total = useMemo(
    () => slices.reduce((sum, s) => sum + Math.max(0, s.value), 0),
    [slices],
  );

  if (unavailable) {
    return (
      <div className="mr-admin-empty" style={{ padding: "18px 12px" }}>
        <p>Fulfilment breakdown unavailable.</p>
      </div>
    );
  }

  const size = 128;
  const radius = 48;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const activeSlice = hoveredKey
    ? slices.find((s) => s.key === hoveredKey)
    : null;

  return (
    <div className="mr-donut-wrap">
      <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`Fulfilment distribution: ${slices
            .map((s) => `${s.label} ${s.value}`)
            .join(", ")}`}
          onMouseLeave={() => setHoveredKey(null)}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#E5E7EB"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            slices.map((slice) => {
              if (slice.value <= 0) return null;
              const fraction = slice.value / total;
              const segmentLen = fraction * circumference;
              const dashArray = `${segmentLen} ${circumference}`;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segmentLen;

              return (
                <motion.circle
                  key={slice.key}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth={hoveredKey === slice.key ? strokeWidth + 2 : strokeWidth}
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  initial={reduceMotion ? false : { opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.35 }}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHoveredKey(slice.key)}
                />
              );
            })}
        </svg>

        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "grid",
            placeItems: "center",
            alignContent: "center",
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          <strong
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: "var(--mr-ink)",
              lineHeight: 1.1,
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {activeSlice ? activeSlice.value : centerValue}
          </strong>
          <span
            style={{
              fontSize: 10.5,
              color: "var(--mr-muted)",
              maxWidth: 74,
              lineHeight: 1.2,
            }}
          >
            {activeSlice ? activeSlice.label : centerCaption}
          </span>
        </div>
      </div>

      <div className="mr-donut-legend">
        {slices.map((slice) => (
          <div
            key={slice.key}
            className="mr-donut-legend-row"
            onMouseEnter={() => setHoveredKey(slice.key)}
            onMouseLeave={() => setHoveredKey(null)}
            style={{ cursor: "default" }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "var(--mr-charcoal)" }}>
              <span
                className="mr-donut-swatch"
                style={{ background: slice.color }}
                aria-hidden="true"
              />
              {slice.label}
            </span>
            <strong style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              {slice.value}
            </strong>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SettlementBarChart({
  bars,
  currency = "₹",
  unavailable,
}: {
  bars: SettlementBarPoint[];
  currency?: string;
  unavailable?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxVal = useMemo(
    () => Math.max(1, ...bars.map((b) => b.totalAmount)),
    [bars],
  );

  if (unavailable) {
    return (
      <div className="mr-admin-empty" style={{ padding: "18px 12px" }}>
        <p>Settlement chart data is currently unavailable.</p>
      </div>
    );
  }

  if (!bars.length || bars.every((b) => b.totalAmount === 0)) {
    return (
      <div className="mr-admin-empty" style={{ padding: "18px 12px" }}>
        <p>No completed or pending settlement payouts in this period.</p>
      </div>
    );
  }

  const width = 360;
  const height = 134;
  const padB = 22;
  const padT = 10;
  const plotH = height - padB - padT;
  const slotW = width / bars.length;
  const barW = Math.min(34, Math.max(14, slotW * 0.56));
  const hovered = hoveredIdx !== null ? bars[hoveredIdx] : null;

  return (
    <div className="mr-chart-box">
      {hovered && (
        <div className="mr-chart-tooltip" role="status">
          <strong>{hovered.label}</strong>
          <div>Total: {formatFullInr(hovered.totalAmount, currency)}</div>
          <div style={{ color: "var(--mr-muted)", fontSize: 11 }}>
            Seller {formatCompactInr(hovered.sellerAmount, currency)} · Delivery{" "}
            {formatCompactInr(hovered.deliveryAmount, currency)}
          </div>
        </div>
      )}

      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height={height}
        role="img"
        aria-label="Settlement payout trend chart"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <line
          x1="0"
          y1={padT + plotH}
          x2={width}
          y2={padT + plotH}
          stroke="#E5E7EB"
          strokeWidth="1"
        />

        {bars.map((bar, index) => {
          const barH = Math.max(
            bar.totalAmount > 0 ? 6 : 2,
            Math.round((bar.totalAmount / maxVal) * (plotH - 4)),
          );
          const x = index * slotW + (slotW - barW) / 2;
          const y = padT + plotH - barH;
          const highlight = bar.isCurrent || hoveredIdx === index;

          return (
            <g
              key={bar.key}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoveredIdx(index)}
            >
              <motion.rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx="4"
                fill={highlight ? "#CF293D" : "#D1D5DB"}
                initial={reduceMotion ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.3, delay: index * 0.04 }}
                style={{ transformOrigin: `${x + barW / 2}px ${padT + plotH}px` }}
              />
              <text
                x={index * slotW + slotW / 2}
                y={height - 5}
                textAnchor="middle"
                fill={highlight ? "#111318" : "#60616A"}
                fontSize="10.5"
                fontWeight={highlight ? "600" : "400"}
                fontFamily="Inter, sans-serif"
              >
                {bar.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
