/**
 * Single-flight client JWT identity check. No token is stored in JavaScript.
 * JWT remains in the HttpOnly cookie; EVERY protected API call is authorized
 * independently by FastAPI against the current PostgreSQL user record.
 */
const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export const JWT_AUTH_CHANGED_EVENT = "mana-rover:jwt-auth-changed";
export interface JwtUser {
  id: string;
  email: string;
  full_name?: string;
  name?: string;
  role: string;
  account_type?: string;
  status?: string;
}
export interface JwtAuthIdentity {
  authenticated: boolean;
  user: JwtUser | null;
}
interface MeResponse {
  success?: boolean;
  authenticated?: boolean;
  user?: JwtUser | null;
  message?: string;
}
const AUTHENTICATED_UI_TTL_MS = 6000;
const ANONYMOUS_UI_TTL_MS = 1200;
let identityCache: JwtAuthIdentity | null = null;
let identityCacheAt = 0;
let requestInFlight: Promise<JwtAuthIdentity> | null = null;
let revision = 0;

export async function getJwtAuthIdentity(forceRefresh = false): Promise<JwtAuthIdentity> {
  const now = Date.now();
  const maxAge = identityCache?.authenticated ? AUTHENTICATED_UI_TTL_MS : ANONYMOUS_UI_TTL_MS;
  if (!forceRefresh && identityCache && now - identityCacheAt < maxAge) return identityCache;
  if (requestInFlight) return requestInFlight;
  const startingRevision = revision;
  const promise = (async (): Promise<JwtAuthIdentity> => {
    const response = await fetch(`${API_BASE_URL}/react/api/auth/me`, {
      method: "GET", credentials: "include", cache: "no-store",
      headers: { Accept: "application/json" },
    });
    const payload = (await response.json().catch(() => ({}))) as MeResponse;
    let result: JwtAuthIdentity;
    if (response.status === 401 || response.status === 403) {
      result = { authenticated: false, user: null };
    } else if (!response.ok) {
      throw new Error(payload.message || `Unable to verify login (${response.status}).`);
    } else if (!payload.success || !payload.authenticated || !payload.user?.id) {
      result = { authenticated: false, user: null };
    } else {
      result = { authenticated: true, user: payload.user };
    }
    if (revision === startingRevision) {
      identityCache = result;
      identityCacheAt = Date.now();
    }
    return result;
  })();
  requestInFlight = promise;
  try { return await promise; }
  finally { if (requestInFlight === promise) requestInFlight = null; }
}

/** Clear only in-memory UI hints on login/logout/account switch. */
export function notifyJwtAuthChanged(): void {
  revision += 1;
  identityCache = null;
  identityCacheAt = 0;
  requestInFlight = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(JWT_AUTH_CHANGED_EVENT));
}
