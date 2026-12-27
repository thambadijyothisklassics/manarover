import type { CatalogCategory, CatalogItem } from "../services/coreCommerceApi";
import { addCartItem, getCart, removeCartItem, updateCartItem } from "./api";
import { getJwtAuthIdentity } from "./jwtAuth";
import { categoryShopMode, type ShopMode } from "./shopDelivery";
import { syncQuickLocationToCommerce } from "./quickAvailability";
import { getGeneralSellerStock, generalSellerQuantity } from "./generalSellerStock";
import { CART_MODES, LEGACY_GUEST_CART_KEY, claimGuestModeCarts, legacyMigrationKey, readModeCart, setModeCartQuantity, allModeCartCount } from "./modeCart";

const API_BASE_URL = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const MAX_CART_QUANTITY = 10000;
export interface GuestCartLine { itemId: string; quantity: number; }

/** Legacy export: new callers should use readModeCart(mode, accountId). */
export function readGuestCart(): GuestCartLine[] {
  return CART_MODES.flatMap(mode => readModeCart(mode));
}
export function guestCartCount(): number { return allModeCartCount(); }
export function setGuestQuantity(itemId: string, quantity: number, stockLimit = MAX_CART_QUANTITY, silent = false, mode: ShopMode = "general"): GuestCartLine[] {
  return setModeCartQuantity(mode, itemId, Math.max(0, Math.min(Math.floor(stockLimit), Math.trunc(quantity), MAX_CART_QUANTITY)), undefined, silent);
}

let catalogRequest: Promise<CatalogCategory[]> | null = null;
export function fetchCatalog(): Promise<CatalogCategory[]> {
  if (catalogRequest) return catalogRequest;
  catalogRequest = (async () => {
    const res = await fetch(`${API_BASE_URL}/react/api/catalog/categories`, {
      credentials: "include", cache: "no-store", headers: { Accept: "application/json" },
    });
    const body = await res.json().catch(() => ({})) as { success?: boolean; message?: string; categories?: CatalogCategory[] };
    if (!res.ok || body.success === false) throw new Error(body.message || `Unable to load categories (${res.status}).`);
    if (!Array.isArray(body.categories)) throw new Error("Unexpected catalogue response from server.");
    return body.categories.filter(category => category.is_active !== false);
  })();
  void catalogRequest.finally(() => { catalogRequest = null; }).catch(() => {});
  return catalogRequest;
}

export function findCatalogProduct(categories: CatalogCategory[], itemId: string):
  { category: CatalogCategory; item: CatalogItem } | undefined {
  for (const category of categories) {
    for (const item of category.items || []) {
      if (item.id === itemId && item.is_active !== false) return { category, item };
      const variant = item.variants?.find(v => v.id === itemId);
      if (variant && item.is_active !== false) return {
        category,
        item: { ...item, ...variant, id: variant.id || item.id, price: variant.price ?? item.price,
          stock_quantity: variant.stock_quantity ?? item.stock_quantity,
          image_url: variant.image_url || item.image_url },
      };
    }
  }
  return undefined;
}

export async function currentSession(): Promise<{
  authenticated: boolean; csrf_token: string; user?: { role: string; id: string };
}> {
  const response = await fetch(`${API_BASE_URL}/react/api/auth/session`, {
    credentials: "include", cache: "no-store", headers: { Accept: "application/json" },
  });
  const state = await response.json().catch(() => ({})) as { csrf_token?: string; message?: string };
  if (!response.ok) throw new Error(state.message || "Cannot retrieve authentication session.");
  const identity = await getJwtAuthIdentity();
  return { authenticated: identity.authenticated, csrf_token: String(state.csrf_token || ""),
    ...(identity.user ? { user: { role: identity.user.role, id: identity.user.id } } : {}) };
}

/**
 * Migrate an anonymous shopping cart into the logged-in CUSTOMER cart.
 * This is called after OTP login and before displaying cart/checkout. Items
 * are removed from the anonymous cart only after the server confirms a write.
 * A single in-flight promise prevents concurrent page/header merges.
 * No JWT or personal data is saved in browser storage.
 */
/**
 * One-time migration of existing mixed server and legacy guest carts into
 * separate mode buckets. Repeated calls never re-import the active checkout cart.
 * The server cart is used as a short-lived checkout staging area ONLY.
 */
let guestMergeTask: Promise<void> | null = null;
export function syncGuestCartIntoAccount(): Promise<void> {
  if (guestMergeTask) return guestMergeTask;
  guestMergeTask = (async () => {
    const identity = await getJwtAuthIdentity();
    if (!identity.authenticated || identity.user?.role !== "user") return;
    const userId = identity.user.id;
    const catalogue = await fetchCatalog();
    // Import the pre-update anonymous basket only once; map every item to its real channel.
    try {
      const raw = window.sessionStorage.getItem(LEGACY_GUEST_CART_KEY);
      const pending = raw ? JSON.parse(raw) as GuestCartLine[] : [];
      if (Array.isArray(pending)) {
        for (const line of pending) {
          if (!line || typeof line.itemId !== "string" || !Number.isInteger(line.quantity) || line.quantity < 1) continue;
          const found = findCatalogProduct(catalogue, line.itemId);
          if (!found) continue;
          const mode = categoryShopMode(found.category, catalogue);
          const saved = readModeCart(mode);
          if (!saved.some(row => row.itemId === line.itemId)) {
            setModeCartQuantity(mode, line.itemId, Math.min(MAX_CART_QUANTITY, line.quantity), undefined, true);
          }
        }
        window.sessionStorage.removeItem(LEGACY_GUEST_CART_KEY);
      }
    } catch { /* Browser storage may be disabled or pre-update data malformed. */ }
    let importedLegacyServerItems = false;
    const migrationKey = legacyMigrationKey(userId);
    // Server cart before this update may contain items from multiple modes.
    // Preserve them in their correct buckets instead of deleting them.
    if (window.localStorage.getItem(migrationKey) !== "done") {
      const oldCart = await getCart();
      if (!oldCart.authenticated) throw new Error("Please sign in as a customer before using your cart.");
      for (const line of oldCart.items || []) {
        const found = findCatalogProduct(catalogue, line.item_id);
        if (!found) continue;
        const mode = categoryShopMode(found.category, catalogue);
        const current = readModeCart(mode, userId);
        if (!current.some(row => row.itemId === line.item_id)) {
          setModeCartQuantity(mode, line.item_id, Math.max(1, Math.min(MAX_CART_QUANTITY, Math.trunc(line.quantity))), userId, true);
          importedLegacyServerItems = true;
        }
      }
      window.localStorage.setItem(migrationKey, "done");
    }
    claimGuestModeCarts(userId);
    if (importedLegacyServerItems) window.dispatchEvent(new Event("cart-updated"));
  })().finally(() => { guestMergeTask = null; });
  return guestMergeTask;
}

/** Set one product's absolute quantity only in its delivery-mode cart. */
export async function setShopQuantity(item: CatalogItem, requested: number, shopMode: ShopMode = "general"): Promise<void> {
  if (!Number.isInteger(requested) || requested < 0 || requested > MAX_CART_QUANTITY) throw new Error("Invalid cart quantity.");
  const session = await currentSession();
  if (session.user?.role === "dealer" && (shopMode !== "general" || (requested > 0 && (!item.bulk_order || requested < (item.bulk_min_quantity || 2))))) throw new Error("Dealer cart requires bulk products and minimum quantity.");
  if (session.user?.role !== "dealer" && requested > 99) throw new Error("Retail quantity cannot exceed 99 units.");
  if (session.authenticated && ! ["user","dealer"].includes(session.user?.role || "")) throw new Error("Please sign in with a customer account to shop.");
  if (session.authenticated) await syncGuestCartIntoAccount();
  const stock = shopMode === "quick" ? Math.max(0, Math.trunc(Number(item.stock_quantity) || 0)) :
    requested > 0 ? generalSellerQuantity(await getGeneralSellerStock(), item.id) : MAX_CART_QUANTITY;
  if (requested > stock) throw new Error(`Only ${stock} units are available for this delivery mode.`);
  setModeCartQuantity(shopMode, item.id, requested, session.user?.id);
}

/** Add only to Quick, General or Farmer cart; Offline Shops uses offlineShopCart.ts. */
export async function addProductToCart(item: CatalogItem, quantity: number, shopMode: ShopMode = "general"): Promise<void> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_QUANTITY) throw new Error("Invalid quantity.");
  const session = await currentSession();
  if (session.user?.role === "dealer" && (shopMode !== "general" || !item.bulk_order || quantity < (item.bulk_min_quantity || 2))) throw new Error("Dealer orders require the minimum bulk quantity.");
  if (session.user?.role !== "dealer" && quantity > 99) throw new Error("Retail quantity cannot exceed 99 units.");
  if (session.authenticated && ! ["user","dealer"].includes(session.user?.role || "")) throw new Error("Please use a customer account to shop.");
  if (session.authenticated) await syncGuestCartIntoAccount();
  const stock = shopMode === "quick" ? Math.max(0, Math.trunc(Number(item.stock_quantity) || 0)) : generalSellerQuantity(await getGeneralSellerStock(), item.id);
  const previous = readModeCart(shopMode, session.user?.id).find(row => row.itemId === item.id)?.quantity || 0;
  if (previous + quantity > stock || previous + quantity > (session.user?.role === "dealer" ? MAX_CART_QUANTITY : 99)) throw new Error(`Only ${stock} units are available for this delivery mode.`);
  setModeCartQuantity(shopMode, item.id, previous + quantity, session.user?.id);
}

/**
 * Stage exactly ONE selected mode in the existing FastAPI commerce cart prior to
 * checkout. Other delivery-mode selections are never removed from their own
 * local baskets. The backend remains authoritative for pricing and payment.
 */
let stageTask: Promise<void> | null = null;
export async function stageModeCartForCheckout(mode: ShopMode): Promise<void> {
  if (stageTask) return stageTask.then(() => stageModeCartForCheckout(mode));
  const task = (async () => {
    await syncGuestCartIntoAccount();
    const identity = await getJwtAuthIdentity();
    if (!identity.authenticated || !identity.user || !["user","dealer"].includes(identity.user.role)) throw new Error("Please sign in as a customer to check out.");
    if (identity.user.role === "dealer" && mode !== "general") throw new Error("Dealer checkout uses General Delivery only.");
    const userId = identity.user.id;
    const lines = readModeCart(mode, userId);
    if (!lines.length) throw new Error(`Your ${mode === "quick" ? "Quick Buy" : mode === "general" ? "General Buy" : "Farmer Products"} cart is empty.`);
    const catalogue = await fetchCatalog();
    for (const line of lines) {
      const found = findCatalogProduct(catalogue, line.itemId);
      if (!found || categoryShopMode(found.category, catalogue) !== mode) throw new Error("The selected cart contains an unavailable or mismatched product. Return to that cart and remove it.");
    }
    const state = await currentSession();
    if (!state.csrf_token) throw new Error("A security token is needed. Refresh the page.");
    if (mode === "quick") await syncQuickLocationToCommerce();
    let server = await getCart();
    if (!server.authenticated) throw new Error("Please sign in before checkout.");
    // Subscription/legacy lines cannot be safely recreated from product catalogue.
    // Never silently delete such an existing basket when staging another mode.
    const foreignRows = server.items.filter(row => !findCatalogProduct(catalogue, row.item_id));
    if (foreignRows.length) throw new Error("Your separate subscription/legacy checkout has items awaiting purchase. Complete or clear that cart at /cart first; it has NOT been changed.");
    const wanted = new Map(lines.map(line => [line.itemId, line.quantity]));
    for (const line of server.items) {
      if (!wanted.has(line.item_id)) server = await removeCartItem(line.item_id, state.csrf_token);
    }
    for (const line of lines) {
      const existing = Number(server.items.find(entry => entry.item_id === line.itemId)?.quantity || 0);
      if (existing === line.quantity) continue;
      server = existing ? await updateCartItem(line.itemId, {action:"set", quantity:line.quantity}, state.csrf_token)
        : await addCartItem(line.itemId, line.quantity, state.csrf_token);
    }
    // Never proceed with a partially staged or mixed cart.
    if (server.items.length !== wanted.size || server.items.some(row => wanted.get(row.item_id) !== Number(row.quantity))) {
      throw new Error("Unable to isolate the selected delivery cart. Retry before checkout.");
    }
  })();
  stageTask = task;
  try { return await task; }
  finally { if (stageTask === task) stageTask = null; }
}

/** Stop another tab's checkout staging from substituting different products. */
export async function confirmStagedModeCart(mode: ShopMode): Promise<void> {
  const identity = await getJwtAuthIdentity(true);
  if (!identity.authenticated || !identity.user || !["user","dealer"].includes(identity.user.role)) throw new Error("Your login expired. Sign in again.");
  const wanted = new Map(readModeCart(mode, identity.user.id).map(row => [row.itemId, row.quantity]));
  const cart = await getCart();
  if (!wanted.size || cart.items.length !== wanted.size || cart.items.some(row => wanted.get(row.item_id) !== Number(row.quantity))) {
    throw new Error("This delivery cart changed or another tab opened a different checkout. Return to this cart and reopen checkout before placing your order.");
  }
}
