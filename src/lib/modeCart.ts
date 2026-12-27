/** Independent storefront carts. JWTs are never stored in JavaScript.
 * Guest baskets are tab-scoped; signed-in baskets are stored per account and
 * delivery mode in this browser. Offline-shop carts retain their existing
 * independent seller-scoped storage and checkout.
 */
import type { ShopMode } from "./shopDelivery";

export type ScopedCartLine = { itemId: string; quantity: number };
export const CART_MODES: ShopMode[] = ["quick", "general", "farmer"];
export const MODE_CART_UPDATED_EVENT = "cart-updated";
const KEY_PREFIX = "mana-rover:mode-cart:v1:";
export const LEGACY_GUEST_CART_KEY = "mana-rover:guest-cart:v1";
const MAX_QTY = 10000;
const memoryCarts = new Map<string, ScopedCartLine[]>();

export function modeCartPath(mode: ShopMode): string {
  return `/store/cart?delivery=${encodeURIComponent(mode)}`;
}
export function modeCheckoutPath(mode: ShopMode): string {
  return `/store/checkout?delivery=${encodeURIComponent(mode)}`;
}
function safeUserId(userId?: string | null): string | null {
  return userId && /^[\w-]{1,128}$/.test(userId) ? userId : null;
}
function scopedKey(mode: ShopMode, userId?: string | null): string {
  if (!CART_MODES.includes(mode)) throw new Error("Invalid delivery cart mode.");
  return `${KEY_PREFIX}${safeUserId(userId) || "guest"}:${mode}`;
}
function cartStorage(userId?: string | null): Storage | null {
  if (typeof window === "undefined") return null;
  try { return safeUserId(userId) ? window.localStorage : window.sessionStorage; }
  catch { return null; }
}
function normaliseRows(value: unknown): ScopedCartLine[] {
  if (!Array.isArray(value)) return [];
  const rows = new Map<string, number>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const row = entry as Partial<ScopedCartLine>;
    if (typeof row.itemId !== "string" || row.itemId.length < 1 || row.itemId.length > 180 ||
        !Number.isInteger(row.quantity) || Number(row.quantity) < 1 || Number(row.quantity) > MAX_QTY) continue;
    rows.set(row.itemId, Math.min(MAX_QTY, (rows.get(row.itemId) || 0) + Number(row.quantity)));
  }
  return [...rows].map(([itemId, quantity]) => ({ itemId, quantity })).slice(0, 300);
}
export function readModeCart(mode: ShopMode, userId?: string | null): ScopedCartLine[] {
  const key = scopedKey(mode, userId);
  try {
    const raw = cartStorage(userId)?.getItem(key);
    if (raw) return normaliseRows(JSON.parse(raw) as unknown);
  } catch { /* Storage may be restricted. */ }
  return [...(memoryCarts.get(key) || [])];
}
export function writeModeCart(mode: ShopMode, rows: ScopedCartLine[], userId?: string | null, silent = false): ScopedCartLine[] {
  const key = scopedKey(mode, userId);
  const safeRows = normaliseRows(rows);
  const storage = cartStorage(userId);
  if (typeof window !== "undefined" && !storage) throw new Error("Cart storage is unavailable in this browser.");
  // A failed write must NOT appear successful: otherwise checkout could place an empty order.
  if (storage) storage.setItem(key, JSON.stringify(safeRows));
  memoryCarts.set(key, safeRows);
  if (!silent && typeof window !== "undefined") window.dispatchEvent(new Event(MODE_CART_UPDATED_EVENT));
  return safeRows;
}
export function setModeCartQuantity(mode: ShopMode, itemId: string, quantity: number, userId?: string | null, silent = false): ScopedCartLine[] {
  if (typeof itemId !== "string" || !itemId || !Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QTY) {
    throw new Error("Invalid cart quantity.");
  }
  const other = readModeCart(mode, userId).filter(row => row.itemId !== itemId);
  if (quantity) other.push({ itemId, quantity });
  return writeModeCart(mode, other, userId, silent);
}
export function clearModeCart(mode: ShopMode, userId?: string | null): void {
  writeModeCart(mode, [], userId);
}
export function modeCartCount(mode: ShopMode, userId?: string | null): number {
  return readModeCart(mode, userId).reduce((total, row) => total + row.quantity, 0);
}
export function allModeCartCount(userId?: string | null): number {
  return CART_MODES.reduce((total, mode) => total + modeCartCount(mode, userId), 0);
}
export function offlineShopCartCount(): number {
  // Independent cart keys are created by offlineShopCart.ts; do not merge products
  // between different sellers or add their contents to commerce checkout.
  if (typeof window === "undefined") return 0;
  try {
    let count = 0;
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const key = window.sessionStorage.key(i);
      if (!key?.startsWith("mana-rover:offline-shop-cart:v2:")) continue;
      const parsed = JSON.parse(window.sessionStorage.getItem(key) || "null") as {items?: ScopedCartLine[]} | null;
      count += normaliseRows(parsed?.items).reduce((n, x) => n + x.quantity, 0);
    }
    return count;
  } catch { return 0; }
}
/** Claim guest carts into ONE verified customer account, without mixing delivery modes. */
export function claimGuestModeCarts(userId: string): void {
  if (!safeUserId(userId)) throw new Error("A verified customer ID is required.");
  let changed = false;
  for (const mode of CART_MODES) {
    const guest = readModeCart(mode);
    if (!guest.length) continue;
    const saved = new Map(readModeCart(mode, userId).map(line => [line.itemId, line.quantity]));
    for (const row of guest) saved.set(row.itemId, Math.min(MAX_QTY, (saved.get(row.itemId) || 0) + row.quantity));
    writeModeCart(mode, [...saved].map(([itemId, quantity]) => ({itemId, quantity})), userId, true);
    writeModeCart(mode, [], undefined, true);
    changed = true;
  }
  if (changed && typeof window !== "undefined") window.dispatchEvent(new Event(MODE_CART_UPDATED_EVENT));
}
export function legacyMigrationKey(userId: string): string { return `${KEY_PREFIX}legacy-imported:${userId}`; }
