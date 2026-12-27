/** Product links are stable by ID to avoid collisions between Quick and General category slugs. */
export function productDetailHref(itemId: string, variantId?: string): string {
  const path = `/products/${encodeURIComponent(itemId)}`;
  return variantId ? `${path}?variant=${encodeURIComponent(variantId)}` : path;
}
