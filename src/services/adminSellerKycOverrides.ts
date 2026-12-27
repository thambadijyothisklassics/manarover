// Admin-controlled onboarding resolution. Never send full Aadhaar or bank account numbers.
const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export type KycStep = "aadhaar" | "bank";
export type KycMode = "skip" | "manual";
export type KycOverride = {mode: KycMode; reason: string; data: Record<string, any>; updated_at: string; updated_by?: {name?: string}} | null;
export interface KycOverrideSummary {success: boolean; status: string; csrf_token?: string; aadhaar: KycOverride; bank: KycOverride; requires_seller_aadhaar: boolean; requires_seller_bank: boolean; message?: string; notice?: string;}
async function call<T>(path: string, method = "GET", body?: unknown, csrf?: string): Promise<T> {
  const res = await fetch(BASE + path, {method, credentials: "include", cache: "no-store", headers: {Accept: "application/json", ...(body ? {"Content-Type": "application/json"} : {}), ...(csrf ? {"X-CSRF-Token": csrf} : {})}, ...(body ? {body: JSON.stringify(body)} : {})});
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(payload.message || `Request failed (${res.status})`);
  return payload as T;
}
const route = (sellerId: string) => `/react/api/admin/seller-verifications/${encodeURIComponent(sellerId)}/admin-overrides`;
export const loadAdminKycOverrides = (sellerId: string) => call<KycOverrideSummary>(route(sellerId));
export const saveAdminKycOverride = (sellerId: string, step: KycStep, csrf: string, mode: KycMode, reason: string, data: Record<string, unknown>) => call<KycOverrideSummary>(route(sellerId) + `/${step}`, "PUT", {mode, reason, data}, csrf);
export const revokeAdminKycOverride = (sellerId: string, step: KycStep, csrf: string, reason: string) => call<KycOverrideSummary>(route(sellerId) + `/${step}`, "DELETE", {reason}, csrf);
export interface SellerKycResolution { success: boolean; status: string; aadhaar: {mode: KycMode} | null; bank: {mode: KycMode} | null; requires_seller_aadhaar: boolean; requires_seller_bank: boolean }
export const loadSellerKycResolution = () => call<SellerKycResolution>("/react/api/seller/verification/admin-overrides");
