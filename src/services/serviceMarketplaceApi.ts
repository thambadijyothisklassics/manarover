const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export interface ServiceMedia {
  id: string;
  name: string;
  kind: "image" | "video";
  mime_type: string;
  size_bytes: number;
  url: string;
}
export interface ServiceItem {
  id: string;
  category_id: string;
  name: string;
  description: string;
  sort_order: number;
  is_active: boolean;
  price_paise: number | null;
  override_price_paise?: number | null;
  pricing_mode: "fixed" | "visit" | "consultation";
  pricing_note?: string;
  price_rupees?: string;
  duration_minutes: number;
  image_url?: string;
  media?: ServiceMedia[];
}
export interface ServiceCategory {
  id: string;
  name: string;
  description?: string;
  consultation_fee_paise?: number | null;
  consultation_fee_rupees?: string;
  image_url?: string;
  sort_order: number;
  is_active: boolean;
  items: ServiceItem[];
}
export interface Provider {
  id: string;
  name: string;
  location: string;
  distance_km?: number;
}
export interface BookedServiceItem {
  item_id: string;
  category_id?: string;
  name: string;
  duration_minutes: number;
  price_paise: number;
  pricing_mode: "fixed" | "visit" | "consultation";
  pricing_note?: string;
}
export interface ServiceGroupPreview {
  provider_id: string;
  provider_name: string;
  service_items: BookedServiceItem[];
  duration_minutes: number;
  price_paise: number;
  appointment_at: string;
  appointment_end_at: string;
}
export interface ServiceBooking {
  id: string;
  service_name: string;
  item_ids?: string[];
  service_items?: BookedServiceItem[];
  duration_minutes?: number;
  appointment_end_at?: string | null;
  customer_id: string;
  provider_id: string;
  item_id: string;
  address: string;
  status: string;
  status_label?: string;
  payment_status?: "paid" | "partial" | "pending" | "failed" | null;
  payment_mode?: "full" | "partial" | "workplace";
  online_paid_paise?: number | null;
  workplace_paid_paise?: number | null;
  remaining_paise?: number | null;
  travel_started_at?: string | null;
  arrived_at?: string | null;
  work_started_at?: string | null;
  work_completed_at?: string | null;
  workplace_paid_at?: string | null;
  pending_time_change?: boolean;
  updated_at?: string;
  created_at: string;
  appointment_at?: string | null;
  amount_paise?: number | null;
  pricing_mode?: "fixed" | "visit" | "consultation";
  customer_name?: string;
  customer_phone?: string;
  provider_phone?: string;
  contact_available?: boolean;
  directions_available?: boolean;
  provider_name?: string;
}
export interface ServiceIdentity {
  id: string;
  role: string;
  full_name: string;
}
export async function serviceRequest<T>(path: string, csrfToken?: string, body?: unknown): Promise<T> {
  const response = await fetch(API_ROOT + path, {
    method: body === undefined ? "GET" : "POST",
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : {
        "Content-Type": "application/json",
        "X-CSRF-Token": csrfToken || "",
      }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.success) {
    throw new Error(result.message || (response.status === 404
      ? "Service API returned 404. Install and restart the matching backend, then check /react/api/services/health."
      : "Unable to complete your request."));
  }
  return result as T;
}
