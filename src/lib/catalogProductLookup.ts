import type { CatalogCategory, CatalogItem } from "../services/coreCommerceApi";
export interface ProductLocator {
  itemId?: string;
  categorySlug?: string;
  itemSlug?: string;
}
export function findCatalogDetail(categories: CatalogCategory[], locator: ProductLocator):
  { category: CatalogCategory; item: CatalogItem } | undefined {
  for (const category of categories) {
    if (category.is_active === false) continue;
    if (locator.categorySlug && category.slug !== locator.categorySlug) continue;
    for (const item of category.items || []) {
      if (item.is_active === false) continue;
      if (locator.itemId && (item.id === locator.itemId || item.variants?.some(v => v.id === locator.itemId)))
        return { category, item };
      if (!locator.itemId && locator.itemSlug && item.slug === locator.itemSlug)
        return { category, item };
    }
  }
  return undefined;
}
