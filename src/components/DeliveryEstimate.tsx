/** Delivery ETA is provided by the server, calculated in Asia/Kolkata. */
type EstimateProps = {
  item: {
    delivery_type?: string;
    delivery_type_label?: string;
    delivery_days?: number;
    quick_delivery_minutes?: number;
    estimated_delivery_date?: string;
    estimated_delivery_label?: string;
  };
};

export function DeliveryEstimate({ item }: EstimateProps) {
  const isQuick = item.delivery_type === "instant_delivery";
  const label = item.delivery_type_label || (isQuick ? "Quick Delivery" : "General Delivery");
  const eta = item.estimated_delivery_label || (isQuick
    ? `Estimated within ${item.quick_delivery_minutes || 60} minutes`
    : `Estimated ${item.delivery_days || 2} days after ordering`);
  return (
    <span aria-label="Estimated product delivery" style={{
      marginTop: 10, marginBottom: 10, padding: "10px 12px", borderRadius: 10,
      background: "#f1f8f1", border: "1px solid #d5e7d6", fontSize: 13,
      display: "grid", gap: 3, color: "#244a31",
    }}>
      <strong>{label}</strong>
      <span>{eta}</span>
      <small style={{ fontSize: 11, opacity: 0.8 }}>Estimated arrival; actual delivery depends on availability and location.</small>
    </span>
  );
}
