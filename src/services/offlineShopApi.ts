import { getAuthSession } from "../lib/api";

const ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export type OfflineShop = {
  id: string; name: string; description: string; category: string; address: string;
  landmark: string; phone: string; latitude: number; longitude: number;
  opening_time: string; closing_time: string; open_now: boolean;
  takeaway: boolean; home_delivery: boolean; distance_km: number | null;
  service_radius_km: number; packing_minutes: number; status?: string; is_open?: boolean;
  seller_name?: string; seller_email?: string; review_note?: string;
};
export type OfflineProduct = { id: string; name: string; image_url: string; price: number; stock: number; unit: string; compare_price?: number; quick_delivery_minutes?: number; category_id?: string; category_name?: string; category_parent_id?: string; category_parent_name?: string; group_name?: string };
export type OfflineOrder = {
  id: string; order_number?: string; booking_number?: string; parent_order_id?: string;
  mode: string; phase: string; status: string; created_at?: string;
  order_cancellation?: import("../components/OrderCancellationPanel").CancellationSummary | null;
  packing_checklist?: import("../components/BookingOrderItems").PackingChecklist | null;
  items: { name: string; quantity: number; price: number; item_id?: string; image_url?: string }[];
  total?: number; subtotal?: number; delivery_fee?: number; pickup_code?: string | null;
  customer_name?: string; delivery_address?: { address_line1?: string; phone?: string };
  payment_status?: string; payment_method?: string; discount?: number; coupon_code?: string;
  delivery_batch_id?: string; packing_minutes?: number; estimated_ready_at?: string | null; ready_at?: string | null;
};
export type OfflineRazorpayConfig = {
  key_id: string; order_id: string; amount: number; currency: string; name: string; description: string;
};
export type OfflinePlaceOrderResult = {
  success: boolean; order: OfflineOrder; payment_required?: boolean;
  razorpay?: OfflineRazorpayConfig | null; already_placed?: boolean;
};

export async function offlineRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const isMutation = !["GET", "HEAD"].includes(method);
  let csrf = "";
  if (isMutation) {
    const session = await getAuthSession();
    csrf = session.csrf_token || "";
    if (!session.authenticated || !csrf) throw new Error("Please sign in again to continue.");
  }
  const response = await fetch(`${ROOT}/react/api${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json", ...(isMutation ? { "Content-Type": "application/json", "X-CSRF-Token": csrf } : {}), ...options.headers },
  });
  let payload: any;
  try { payload = await response.json(); } catch { throw new Error(`Server returned ${response.status}.`); }
  if (!response.ok || payload?.success === false) throw new Error(String(payload?.message || `Request failed (${response.status})`));
  return payload as T;
}

export function getNearbyShops(latitude?: number, longitude?: number, radius = 15): Promise<{ success: boolean; shops: OfflineShop[] }> {
  const params = new URLSearchParams({ radius_km: String(radius) });
  if (latitude !== undefined && longitude !== undefined) {
    params.set("latitude", String(latitude)); params.set("longitude", String(longitude));
  }
  return offlineRequest(`/offline-shops?${params}`);
}
export const getOfflineProducts = (sellerId: string) =>
  offlineRequest<{ success: boolean; shop: OfflineShop; products: OfflineProduct[] }>(`/offline-shops/${encodeURIComponent(sellerId)}/products`);
export type OfflineQuote = { success: boolean; shop_id: string; shop_name: string;
  mode: "takeaway" | "home_delivery";
  items: { item_id: string; name: string; quantity: number; price: number; subtotal: number; available: number }[];
  subtotal: number; delivery_fee: number; discount: number; total: number;
  coupon: { id: string; code: string; description?: string; discount_amount: number } | null;
  online_payment_enabled: boolean;
  delivery_distance_km: number | null };
export const getOfflineCheckoutQuote = (sellerId: string, data: unknown) =>
  offlineRequest<OfflineQuote>(`/offline-shops/${encodeURIComponent(sellerId)}/checkout-quote`, { method: "POST", body: JSON.stringify(data) });
export const placeOfflineOrder = (sellerId: string, data: unknown) =>
  offlineRequest<OfflinePlaceOrderResult>(`/offline-shops/${encodeURIComponent(sellerId)}/orders`, { method: "POST", body: JSON.stringify(data) });
export const verifyOfflineRazorpayPayment = (orderId: string, response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
  offlineRequest<{ success: boolean; order: OfflineOrder }>(`/customer/offline-shop/orders/${encodeURIComponent(orderId)}/razorpay/verify`, {
    method: "POST", body: JSON.stringify(response),
  });
export const getMyOfflineOrders = () => offlineRequest<{ orders: OfflineOrder[] }>("/customer/offline-shop/orders");
export const getMyOfflineOrder = (id: string) => offlineRequest<{ order: OfflineOrder }>(`/customer/offline-shop/orders/${encodeURIComponent(id)}`);
export const cancelMyOfflineOrder = (orderId: string) => offlineRequest(`/customer/offline-shop/orders/${encodeURIComponent(orderId)}/cancel`, { method: "POST", body: "{}" });
export const getSellerOfflineShop = () => offlineRequest<{ shop: Record<string, unknown> }>("/seller/offline-shop");
export const saveSellerOfflineShop = (shop: unknown) => offlineRequest<{ shop: Record<string, unknown>; message: string }>("/seller/offline-shop", { method: "PUT", body: JSON.stringify(shop) });
export const setOfflineShopOpen = (isOpen: boolean) => offlineRequest("/seller/offline-shop/open-status", { method: "POST", body: JSON.stringify({ is_open: isOpen }) });
export const getOfflineSellerOrders = () => offlineRequest<{ orders: OfflineOrder[] }>("/seller/offline-shop/orders");
export const actOnOfflineSellerOrder = (bookingId: string, action: string, pickupCode = "", paymentReceived = false, packedItems: Array<{index: number; item_id: string; quantity: number}> = []) =>
  offlineRequest(`/seller/offline-shop/orders/${encodeURIComponent(bookingId)}/action`, { method: "POST", body: JSON.stringify({ action, pickup_code: pickupCode, payment_received: paymentReceived, packed_items: packedItems }) });
export type OfflineSellerCandidate = { id: string; name: string; business_name: string; address: string; latitude: number | null; longitude: number | null };
export const getOfflineAdminShops = () => offlineRequest<{ shops: OfflineShop[]; eligible_sellers: OfflineSellerCandidate[] }>("/admin/offline-shops");
export const createAdminOfflineShop = (sellerId: string, details: unknown) =>
  offlineRequest(`/admin/offline-shops/${encodeURIComponent(sellerId)}/create`, { method: "POST", body: JSON.stringify(details) });
export const reviewOfflineShop = (sellerId: string, status: "approved" | "rejected" | "suspended", note: string) =>
  offlineRequest(`/admin/offline-shops/${encodeURIComponent(sellerId)}/review`, { method: "POST", body: JSON.stringify({ status, note }) });
