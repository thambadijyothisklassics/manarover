import type { CatalogCategory, CatalogItem } from "../services/coreCommerceApi";
import { categoriesForShopMode } from "./shopDelivery";
export const DEALER_CATALOGUE = "/dealer/bulk-buy";
export const dealerCategoryHref = (category: Pick<CatalogCategory, "slug">) => `${DEALER_CATALOGUE}/category/${encodeURIComponent(category.slug)}`;
export const dealerProductHref = (id: string) => `/dealer/products/${encodeURIComponent(id)}`;
export const isBulkProduct = (item: CatalogItem) => item.bulk_order === true && item.is_active !== false && !item.variants?.length && Number(item.price) > 0 && Number.isInteger(item.bulk_min_quantity) && Number(item.bulk_min_quantity) >= 2 && Number(item.bulk_min_quantity) <= 10000;
export const bulkMinimum = (item: CatalogItem) => Number(item.bulk_min_quantity);
export const bulkStockLimit = (stock: number) => Math.min(10000, Math.max(0, Math.floor(stock)));
export function dealerCategories(categories: CatalogCategory[]): CatalogCategory[] {
  const rows = categoriesForShopMode(categories, "general").map(c => ({...c, items: (c.items || []).filter(isBulkProduct)}));
  const keep = new Set(rows.filter(c => c.items.length).map(c => c.id));
  let changed = true;
  while (changed) { changed = false; for (const c of rows) if (keep.has(c.id) && c.parent_id && !keep.has(c.parent_id)) { keep.add(c.parent_id); changed = true; } }
  return rows.filter(c => keep.has(c.id));
}
