/**
 * General Buy seller-owned inventory. NEVER infer sellable quantity from the
 * catalogue/admin stock_quantity. The backend sums eligible seller inventory
 * (including reservation deductions) across all General Buy sellers.
 */
const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export type GeneralSellerStock = {
  available_quantity: number;
  seller_count: number;
  is_available: boolean;
  minimum_price?: number;
  maximum_price?: number;
};
export type GeneralSellerStockTotals = Record<string, GeneralSellerStock>;

export function generalSellerQuantity(items: GeneralSellerStockTotals | null | undefined, itemId: string | undefined): number {
  if (!itemId) return 0;
  const value = Number(items?.[itemId]?.available_quantity);
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

// Shared in-flight request reduces simultaneous General / Farmer / cart reads.
// A fresh network request is made after each completed read, preventing stale stock.
let inFlightSellerTotals: Promise<GeneralSellerStockTotals> | null = null;

/** Throws on network/server/schema errors: fail closed rather than show admin stock. */
export function getGeneralSellerStock(signal?: AbortSignal): Promise<GeneralSellerStockTotals> {
  // Calls with an AbortSignal retain their own cancellation semantics.
  if (signal) return fetchSellerTotals(signal);
  if (inFlightSellerTotals) return inFlightSellerTotals;
  const task = fetchSellerTotals();
  inFlightSellerTotals = task;
  void task.then(() => { if (inFlightSellerTotals === task) inFlightSellerTotals = null; },
                 () => { if (inFlightSellerTotals === task) inFlightSellerTotals = null; });
  return task;
}

async function fetchSellerTotals(signal?: AbortSignal): Promise<GeneralSellerStockTotals> {
  const response = await fetch(`${API_BASE_URL}/react/api/public/general-stock-totals`, {
    credentials: "include", cache: "no-store", signal,
    headers: { Accept: "application/json" },
  });
  const payload = await response.json().catch(() => null) as
    | { success?: boolean; message?: string; items?: Record<string, unknown> }
    | null;
  if (!response.ok || payload?.success !== true || !payload.items ||
      typeof payload.items !== "object" || Array.isArray(payload.items)) {
    throw new Error(payload?.message || `Seller inventory unavailable (${response.status}).`);
  }
  const output: GeneralSellerStockTotals = {};
  for (const [itemId, value] of Object.entries(payload.items)) {
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    const row = value as Record<string, unknown>;
    const available = Number(row.available_quantity);
    const sellers = Number(row.seller_count);
    output[itemId] = {
      available_quantity: Number.isFinite(available) ? Math.max(0, Math.floor(available)) : 0,
      seller_count: Number.isFinite(sellers) ? Math.max(0, Math.floor(sellers)) : 0,
      is_available: Number.isFinite(available) && available > 0,
      minimum_price: typeof row.minimum_price === "number" ? row.minimum_price : undefined,
      maximum_price: typeof row.maximum_price === "number" ? row.maximum_price : undefined,
    };
  }
  return output;
}
