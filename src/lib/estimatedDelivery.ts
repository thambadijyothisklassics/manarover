/** Display-only estimate. The server determines the final checkout promise. */
export function estimatedDelivery(days: number | undefined | null, quickMinutes?: number): string {
  if (quickMinutes != null && Number.isFinite(quickMinutes) && quickMinutes > 0) {
    return new Date(Date.now() + Math.ceil(quickMinutes) * 60_000)
      .toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  }
  const validDays = Math.min(3650, Math.max(0, Math.floor(Number(days ?? 2)) || 2));
  const date = new Date();
  date.setDate(date.getDate() + validDays);
  return date.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}
export function productMoney(value: number): string {
  return (Number.isFinite(value) ? value : 0).toLocaleString("en-IN", {
    maximumFractionDigits: 2, minimumFractionDigits: 0,
  });
}
