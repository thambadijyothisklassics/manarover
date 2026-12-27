const BASE = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const endpoint = "/react/api/general-collection";

export type TransferStage = "awaiting_manager_request" | "collection_requested" | "in_transit" | "received_at_partner" | "partner_declined" | "ready_at_source";
export type TransferPartner = {
  seller_id: string; name: string; address: string;
  latitude: number; longitude: number; delivery_area_km?: number | null; is_source_seller?: boolean; direct_pickup?: boolean;
};
export type GeneralTransfer = {
  booking_id: string; booking_number: string; parent_order_id: string;
  source_seller_id: string; source_seller_name: string; source_seller_phone?: string;
  partner_seller_id?: string; partner?: TransferPartner | null;
  status: TransferStage; booking_status: string; direct_pickup?: boolean; source_is_nearby?: boolean; source_delivery_area_km?: number | null; source_nearby_radius_km?: number;
  sent_at?: string | null; received_at?: string | null;
  updated_at?: string | null; created_at?: string | null;
  packing_complete?: boolean; dispatch_ready?: boolean; assignment_locked?: boolean;
  items: Array<{ index: number; item_id: string; name: string; quantity: number; image_url?: string }>;
  receipt_manifest?: Array<{ index: number; quantity: number }>;
  events: Array<{ type: string; at: string; by?: string; role?: string; note?: string }>;
};

type Result<T> = { success: boolean; message?: string; csrf_token?: string } & T;
export class GeneralCollectionError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
async function call<T>(path: string, method: "GET" | "POST" = "GET", csrf = "", body?: Record<string, unknown>): Promise<Result<T>> {
  const response = await fetch(`${BASE}${endpoint}${path}`, {
    method, credentials: "include", cache: "no-store",
    headers: { Accept: "application/json", ...(method === "POST" ? { "Content-Type": "application/json", "X-CSRF-Token": csrf } : {}) },
    ...(method === "POST" ? { body: JSON.stringify(body || {}) } : {}),
  });
  const payload = await response.json().catch(() => ({})) as Result<T>;
  if (!response.ok || payload.success === false) {
    throw new GeneralCollectionError(payload.message || `Transfer request failed (${response.status}).`, response.status);
  }
  return payload;
}
export const loadGeneralTransfers = () => call<{ transfers: GeneralTransfer[]; viewer_id?: string; csrf_token?: string }>("/transfers");
export const loadGeneralTransfer = (id: string) => call<{ transfer: GeneralTransfer; partners: TransferPartner[]; viewer_id?: string; csrf_token?: string }>(`/transfers/${encodeURIComponent(id)}`);
export const updateGeneralTransfer = (id: string, action: "request" | "change-partner" | "send" | "receive" | "decline", csrf: string, body: Record<string, unknown> = {}) =>
  call<{ transfer: GeneralTransfer }>(`/transfers/${encodeURIComponent(id)}/${action}`, "POST", csrf, body);
export const loadGeneralDispatchReadiness = (ids: string[]) => call<{ ready: boolean; bookings: Array<{ booking_id: string; booking_number?: string; status: string; ready: boolean; partner_name?: string }> }>(`/dispatch-readiness?booking_ids=${encodeURIComponent(ids.join(","))}`);
