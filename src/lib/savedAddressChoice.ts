import type { SavedAddress } from "../types/commerce";

/** Only an address identifier is persisted; never store recipient details locally. */
export type SavedAddressScope = "quick" | "offline";
const KEY_PREFIX = "mana-rover:preferred-saved-address:v1:";
export function hasValidAddressGps(address: SavedAddress): boolean {
  const lat = address.latitude;
  const lon = address.longitude;
  if (lat === null || lon === null || lat === undefined || lon === undefined || String(lat).trim() === "" || String(lon).trim() === "") return false;
  const latitude = Number(lat), longitude = Number(lon);
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= -90 && latitude <= 90 && longitude >= -180 && longitude <= 180;
}
export function readPreferredAddress(scope: SavedAddressScope): string {
  try { return typeof window === "undefined" ? "" : (window.sessionStorage.getItem(KEY_PREFIX + scope) || ""); }
  catch { return ""; }
}
export function savePreferredAddress(scope: SavedAddressScope, id: string): void {
  try {
    if (typeof window === "undefined") return;
    if (id) window.sessionStorage.setItem(KEY_PREFIX + scope, id);
    else window.sessionStorage.removeItem(KEY_PREFIX + scope);
  } catch { /* Session storage unavailable; current selection remains usable. */ }
}
export function preferredOwnedAddress(addresses: SavedAddress[], scope: SavedAddressScope): SavedAddress | undefined {
  const id = readPreferredAddress(scope);
  return addresses.find(address => address.id === id && hasValidAddressGps(address)) ||
    addresses.find(address => address.is_default && hasValidAddressGps(address)) ||
    addresses.find(hasValidAddressGps);
}
export function savedAddressLabel(address: SavedAddress): string {
  const type = address.address_type ? address.address_type.charAt(0).toUpperCase() + address.address_type.slice(1) : "Other";
  const title = [type, address.is_default ? "Default" : ""].filter(Boolean).join(" · ");
  return `${title} — ${[address.address_line1, address.address_line2, address.city, address.postal_code].filter(Boolean).join(", ")}`;
}
