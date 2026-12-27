/** Session-only Quick Buy location; coordinates are never stored persistently. */
export type QuickLocation = { latitude: number; longitude: number; source: "gps" | "manual" };
export type NearbyItem = { available_quantity: number; nearby_seller_count: number; is_available: boolean; price?: number; admin_price?: number; price_adjustment?: number };
export type QuickAvailabilityResult = { success: true; items: Record<string, NearbyItem>; radius_km: number; nearest_shop_found?: boolean; nearest_distance_km?: number | null; note?: string };
const KEY = 'mana:quick:delivery-location:session-v1';
export const QUICK_LOCATION_EVENT = 'mana:quick-location-changed';
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export function validQuickLocation(latitude: unknown, longitude: unknown): boolean {
  const lat = Number(latitude), lng = Number(longitude);
  return latitude !== '' && longitude !== '' && latitude !== null && longitude !== null && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
export function readQuickLocation(): QuickLocation | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as QuickLocation;
    return validQuickLocation(record.latitude, record.longitude) ? record : null;
  } catch { return null; }
}
export function saveQuickLocation(latitude: number, longitude: number, source: QuickLocation['source']): void {
  if (!validQuickLocation(latitude, longitude)) throw new Error('Enter valid delivery coordinates.');
  sessionStorage.setItem(KEY, JSON.stringify({latitude, longitude, source}));
  window.dispatchEvent(new Event(QUICK_LOCATION_EVENT));
}
export function clearQuickLocation(): void {
  sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(QUICK_LOCATION_EVENT));
}
export function detectQuickLocation(): Promise<QuickLocation> {
  if (!navigator.geolocation) return Promise.reject(new Error('This browser does not support location detection. Enter coordinates manually.'));
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
    position => resolve({latitude: position.coords.latitude, longitude: position.coords.longitude, source:'gps'}),
    error => reject(new Error(error.code === 1 ? 'Location permission was denied. Please enable it or enter coordinates manually.' : 'Unable to detect your location. Enter coordinates manually.')),
    { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 },
  ));
}
export async function getQuickAvailability(location: QuickLocation, signal?: AbortSignal): Promise<QuickAvailabilityResult> {
  const params = new URLSearchParams({lat:String(location.latitude),lng:String(location.longitude)});
  const response = await fetch(`${API_BASE}/react/api/public/quick-availability?${params}`, {credentials:'include',cache:'no-store',signal});
  const json = await response.json().catch(() => ({})) as QuickAvailabilityResult & {message?: string};
  if (!response.ok || !json.success || !json.items) throw new Error(json.message || `Unable to check nearby sellers (HTTP ${response.status}).`);
  return json;
}

/** The commerce cart reads its delivery location from the secure server session.
 * Keep that location aligned before a logged-in customer adds or merges Quick items.
 */
let syncTask: Promise<void> | null = null;
export function syncQuickLocationToCommerce(): Promise<void> {
  if (syncTask) return syncTask;
  syncTask = (async () => {
    const location = readQuickLocation();
    if (!location) throw new Error('Choose your Quick Buy delivery location before adding items.');
    const stateResponse = await fetch(`${API_BASE}/react/api/commerce/location`, {credentials:'include',cache:'no-store'});
    const state = await stateResponse.json().catch(()=>({})) as {csrf_token?:string;location?:{latitude?:number|null;longitude?:number|null;revision?:number};message?:string};
    if (!stateResponse.ok) throw new Error(state.message || 'Unable to read the delivery location.');
    const last = state.location;
    if(last?.latitude!=null && last?.longitude!=null && Math.abs(Number(last.latitude)-location.latitude)<0.00001 && Math.abs(Number(last.longitude)-location.longitude)<0.00001) return;
    if (!state.csrf_token) throw new Error('Security token unavailable for location update.');
    const revision = Math.max(Date.now(),Number(last?.revision||0)+1);
    const r=await fetch(`${API_BASE}/react/api/commerce/location/current`,{
      method:'POST',credentials:'include',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':state.csrf_token},
      body:JSON.stringify({latitude:location.latitude,longitude:location.longitude,revision,csrf_token:state.csrf_token}),
    });
    const payload=await r.json().catch(()=>({})) as {message?:string};
    if(!r.ok) throw new Error(payload.message || 'Unable to set delivery location for cart.');
  })().finally(()=>{syncTask=null});
  return syncTask;
}
