const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export type LocationDetails = {
  address: string;
  latitude: number | null;
  longitude: number | null;
  location_name?: string;
  maps_url?: string;
  source?: string;
  accuracy_meters?: number | null;
};

export type LocationChangeRecord = {
  id: string;
  user_id: string;
  role: "seller" | "delivery";
  user_name: string;
  user_email: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  created_at: string;
  decided_at?: string | null;
  decided_by_name?: string | null;
  reason?: string;
  previous_location: LocationDetails;
  requested_location: LocationDetails;
};

export type MyLocationResponse = {
  success: boolean;
  role: "seller" | "delivery";
  registered_location: LocationDetails;
  pending_request: LocationChangeRecord | null;
  history: LocationChangeRecord[];
};

export type AdminLocationResponse = {
  success: boolean;
  pending_count: number;
  requests: LocationChangeRecord[];
};

async function api<T>(path: string, method: "GET" | "POST" = "GET", body?: Record<string, unknown>): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method === "POST") {
    const response = await fetch(`${BASE}/react/api/auth/session`, { credentials: "include", cache: "no-store" });
    const session = await response.json().catch(() => ({})) as { csrf_token?: string };
    if (!session.csrf_token) throw new Error("Security session expired. Sign in or reload the page.");
    headers["Content-Type"] = "application/json";
    headers["X-CSRF-Token"] = session.csrf_token;
    body = { ...body, csrf_token: session.csrf_token };
  }
  const response = await fetch(`${BASE}${path}`, {
    method, headers, credentials: "include", cache: "no-store",
    ...(method === "POST" ? { body: JSON.stringify(body || {}) } : {}),
  });
  const data = await response.json().catch(() => ({})) as T & { success?: boolean; message?: string };
  if (!response.ok || data.success === false) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }
  return data;
}

export const getMyRegisteredLocation = () => api<MyLocationResponse>("/react/api/location-changes/me");
export const requestRegisteredLocationChange = (details: Record<string, unknown>) =>
  api<{ success: boolean; message: string; request: LocationChangeRecord }>("/react/api/location-changes", "POST", details);
export const cancelRegisteredLocationChange = (id: string) =>
  api<{ success: boolean; message: string }>(`/react/api/location-changes/${encodeURIComponent(id)}/cancel`, "POST", {});
export const getLocationApprovalSummary = () => api<{ success: boolean; pending_count: number }>("/react/api/admin/location-changes/summary");
export const getLocationApprovals = (status: string) => api<AdminLocationResponse>(`/react/api/admin/location-changes?status=${encodeURIComponent(status)}`);
export const decideRegisteredLocationChange = (id: string, decision: "approve" | "reject", reason: string) =>
  api<{ success: boolean; message: string }>(`/react/api/admin/location-changes/${encodeURIComponent(id)}/decision`, "POST", { decision, reason });

export const getAdminRegisteredLocation = (role: "seller" | "delivery", userId: string) =>
  api<{ success: boolean; registered_location: LocationDetails }>(`/react/api/admin/registered-locations/${role}/${encodeURIComponent(userId)}`);
export const updateAdminRegisteredLocation = (role: "seller" | "delivery", userId: string, details: Record<string, unknown>) =>
  api<{ success: boolean; message: string; registered_location: LocationDetails }>(`/react/api/admin/registered-locations/${role}/${encodeURIComponent(userId)}`, "POST", details);
