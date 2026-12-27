import type { CatalogCategory } from "../services/coreCommerceApi";

/** The existing API uses these internal codes; only labels change in the UI. */
export type ShopMode = "quick" | "general" | "farmer";
export const shopModeLabel = (mode: ShopMode) => mode === "quick" ? "Quick Commerce" : mode === "farmer" ? "Farm Direct" : "RoverMart";
export const deliveryModeLabel = (mode: ShopMode) => mode === "quick" ? "Quick Commerce" : mode === "farmer" ? "Farm Direct · Expected Date" : "RoverMart";

export function shopModeFromSearch(search: string, fallback: ShopMode = "general"): ShopMode {
  const requested = new URLSearchParams(search).get("delivery")?.toLowerCase();
  return requested === "quick" || requested === "general" || requested === "farmer" ? requested : fallback;
}

/** Uncategorized older records are General, while child categories may inherit their parent type. */
export function categoryShopMode(category: CatalogCategory, all: CatalogCategory[] = []): ShopMode {
  let current: CatalogCategory | undefined = category;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    if (current.catalogue_channel === "farmer") return "farmer";
    if (current.delivery_type === "instant_delivery") return "quick";
    if (current.delivery_type === "one_day_delivery") return "general";
    const parentId: string | null | undefined = current.parent_id;
    current = parentId ? all.find(row => row.id === parentId) : undefined;
  }
  return "general";
}

export function categoriesForShopMode(categories: CatalogCategory[], mode: ShopMode): CatalogCategory[] {
  return categories.filter(category => category.is_active !== false && categoryShopMode(category, categories) === mode)
    .sort((a, b) => Number(a.serial_number ?? a.sort_order ?? 9999) - Number(b.serial_number ?? b.sort_order ?? 9999) || a.name.localeCompare(b.name));
}

export function categoryRoots(categories: CatalogCategory[]) {
  const ids = new Set(categories.map(category => category.id));
  return categories.filter(category => {
    const parentId = (category as CatalogCategory & { parent_id?: string | null }).parent_id;
    return !parentId || !ids.has(parentId);
  });
}

/** Dedicated independent URLs, but keep legacy category links readable. */
export const shopLandingHref = (mode: ShopMode) => mode === "quick" ? "/quick-buy" : mode === "farmer" ? "/farmer-products" : "/general-buy";
export const categoryShopHref = (category: Pick<CatalogCategory, "slug">, mode: ShopMode) =>
  `${shopLandingHref(mode)}/category/${encodeURIComponent(category.slug)}`;

export function modeForLocation(pathname: string, search: string, categories: CatalogCategory[] = []): ShopMode {
  // A dedicated route always wins, even when a leftover ?delivery= flag is present.
  if (pathname === "/farmer-products" || pathname.startsWith("/farmer-products/")) return "farmer";
  if (pathname === "/quick-buy" || pathname.startsWith("/quick-buy/")) return "quick";
  if (pathname === "/general-buy" || pathname.startsWith("/general-buy/")) return "general";
  const match = /^\/categories\/([^/?]+)/.exec(pathname);
  let fallback: ShopMode = "general";
  if (match) {
    let slug = match[1];
    try { slug = decodeURIComponent(slug); } catch { /* Use raw segment */ }
    const current = categories.find(category => category.slug === slug);
    if (current) fallback = categoryShopMode(current, categories);
  }
  return shopModeFromSearch(search, fallback);
}

/** Preserve valid URLs when a product-group/search query is added. */
export function withShopQuery(path: string, params: Record<string, string | undefined>): string {
  const [base, raw = ""] = path.split("?", 2);
  const search = new URLSearchParams(raw);
  Object.entries(params).forEach(([key, value]) => {
    if (value) search.set(key, value);
    else search.delete(key);
  });
  return `${base}${search.toString() ? `?${search.toString()}` : ""}`;
}
