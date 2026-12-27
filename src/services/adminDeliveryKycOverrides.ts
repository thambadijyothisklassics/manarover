/** Admin-only delivery-person KYC bypass/manual review; never send full IDs. */
const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export type DeliveryKycStep = "aadhaar" | "bank";
export type DeliveryKycMode = "skip" | "manual";
export type DeliveryOverride = {mode: DeliveryKycMode; reason: string; data?: Record<string, unknown>; updated_at?: string; updated_by?: {id?: string; name?: string}} | null;
export interface DeliveryOverrideSummary {
  success: boolean;
  status: string;
  delivery_id: string;
  aadhaar: DeliveryOverride;
  bank: DeliveryOverride;
  requires_delivery_aadhaar: boolean;
  requires_delivery_bank: boolean;
  csrf_token?: string;
  message?: string;
  notice?: string;
}
async function api<T>(url: string, method = "GET", body?: unknown, csrf?: string): Promise<T> {
  const response = await fetch(BASE + url, {
    method,
    credentials: "include",
    cache: "no-store",
    headers: {Accept: "application/json", ...(body ? {"Content-Type": "application/json"} : {}), ...(csrf ? {"X-CSRF-Token": csrf} : {})},
    ...(body ? {body: JSON.stringify(body)} : {}),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.success === false) throw new Error(result.message || `Request failed (HTTP ${response.status})`);
  return result as T;
}
const route = (id: string) => `/react/api/admin/delivery-verifications/${encodeURIComponent(id)}/admin-overrides`;
export const loadDeliveryAdminOverrides = (id: string) => api<DeliveryOverrideSummary>(route(id));
export const saveDeliveryAdminOverride = (id: string, step: DeliveryKycStep, csrf: string, mode: DeliveryKycMode, reason: string, data: Record<string, unknown>) =>
  api<DeliveryOverrideSummary>(route(id) + `/${step}`, "PUT", {mode, reason, data}, csrf);
export const revokeDeliveryAdminOverride = (id: string, step: DeliveryKycStep, csrf: string, reason: string) =>
  api<DeliveryOverrideSummary>(route(id) + `/${step}`, "DELETE", {reason}, csrf);
