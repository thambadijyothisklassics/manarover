/** Shop-scoped cart. Never combines products from different physical sellers.
 * Store only product ids and quantities in sessionStorage, never JWT credentials.
 * The backend revalidates seller inventory, prices and address at checkout.
 */
export type OfflineCartMode = "takeaway" | "home_delivery";
export type OfflineCartEntry = { itemId: string; quantity: number };
type ShopCart = { sellerId: string; mode: OfflineCartMode; items: OfflineCartEntry[] };
const PREFIX = "mana-rover:offline-shop-cart:v2:";
const MAX_QTY = 50;
function key(sellerId: string): string { return `${PREFIX}${sellerId}`; }
function validId(id: string) { return Boolean(id && /^[a-zA-Z0-9_-]{1,100}$/.test(id)); }
export function offlineShopCart(sellerId: string): ShopCart {
  const fallback: ShopCart = { sellerId, mode: "home_delivery", items: [] };
  if (!validId(sellerId) || typeof window === "undefined") return fallback;
  try {
    const value: unknown = JSON.parse(window.sessionStorage.getItem(key(sellerId)) || "null");
    if (!value || typeof value !== "object") return fallback;
    const data = value as Partial<ShopCart>;
    if (data.sellerId !== sellerId) return fallback;
    const items = Array.isArray(data.items) ? data.items.filter((line): line is OfflineCartEntry =>
      Boolean(line && typeof line.itemId === "string" && validId(line.itemId) &&
        Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= MAX_QTY)) : [];
    return { sellerId, mode: data.mode === "takeaway" ? "takeaway" : "home_delivery", items: items.slice(0, 40) };
  } catch { return fallback; }
}
function save(cart: ShopCart): ShopCart {
  if (!validId(cart.sellerId)) throw new Error("Invalid shop identifier.");
  if (typeof window !== "undefined") {
    window.sessionStorage.setItem(key(cart.sellerId), JSON.stringify(cart));
    window.dispatchEvent(new Event("offline-shop-cart-updated"));
  }
  return cart;
}
export function setOfflineShopMode(sellerId: string, mode: OfflineCartMode): ShopCart {
  return save({ ...offlineShopCart(sellerId), mode });
}
export function setOfflineShopQuantity(sellerId: string, itemId: string, quantity: number, sellerStock: number): ShopCart {
  if (!validId(itemId) || !Number.isInteger(quantity) || !Number.isFinite(sellerStock)) throw new Error("Invalid product quantity.");
  const cart = offlineShopCart(sellerId);
  const next = Math.max(0, Math.min(MAX_QTY, Math.floor(sellerStock), quantity));
  const items = cart.items.filter(entry => entry.itemId !== itemId);
  if (next > 0) {
    if (items.length >= 40) throw new Error("A shop checkout supports up to 40 product types.");
    items.push({ itemId, quantity: next });
  }
  return save({ ...cart, items });
}
export function clearOfflineShopCart(sellerId: string): ShopCart {
  return save({ ...offlineShopCart(sellerId), items: [] });
}
export function offlineShopCartUrl(sellerId: string): string { return `/store/cart?delivery=offline&shop=${encodeURIComponent(sellerId)}`; }
export function offlineShopCheckoutUrl(sellerId: string): string { return `/store/checkout?delivery=offline&shop=${encodeURIComponent(sellerId)}`; }

/** Discover populated offline carts without navigating away from the unified cart. */
export function listOfflineShopCarts(): { sellerId: string; mode: OfflineCartMode; items: OfflineCartEntry[] }[] {
  if (typeof window === "undefined") return [];
  const found: ReturnType<typeof offlineShopCart>[] = [];
  try {
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const stored = window.sessionStorage.key(i);
      if (!stored?.startsWith(PREFIX)) continue;
      const sellerId = stored.slice(PREFIX.length);
      if (!validId(sellerId)) continue;
      const cart = offlineShopCart(sellerId);
      if (cart.items.length) found.push(cart);
    }
  } catch { /* Session storage may be denied; display empty cart safely. */ }
  return found.sort((a, b) => a.sellerId.localeCompare(b.sellerId));
}
