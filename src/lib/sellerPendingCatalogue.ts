/** Seller-only preview of unpublished catalogue requests.
 * This file never modifies catalog items: checkout and public APIs must continue
 * reading only approved published catalogue records.
 */
import type {CatalogProposal, SellerOwnedCategory} from '../services/sellerCatalogApprovalsApi';

export type SellerPendingIndex = {
  createsByCategory: Map<string, CatalogProposal[]>;
  changesByItemId: Map<string, CatalogProposal>;
};

export function indexSellerPendingItems(categories: SellerOwnedCategory[], proposals: CatalogProposal[]): SellerPendingIndex {
  const allowedCategories = new Map(categories.map(category => [String(category.id), category]));
  const createsByCategory = new Map<string, CatalogProposal[]>();
  const changesByItemId = new Map<string, CatalogProposal>();
  for (const proposal of proposals) {
    if (proposal.status !== 'pending' || proposal.kind !== 'item') continue;
    const categoryId = String(proposal.category_id || '');
    const category = allowedCategories.get(categoryId);
    if (!category) continue; // Do not render an unscoped/foreign category.
    if (!proposal.operation || proposal.operation === 'create') {
      const rows = createsByCategory.get(categoryId) || [];
      rows.push(proposal);
      createsByCategory.set(categoryId, rows);
    } else if (proposal.target_id && category.items?.some(i => String(i.id) === proposal.target_id)) {
      const old = changesByItemId.get(proposal.target_id);
      if (!old || String(old.created_at || '') < String(proposal.created_at || '')) {
        changesByItemId.set(proposal.target_id, proposal);
      }
    }
  }
  for (const rows of createsByCategory.values()) rows.sort((a,b)=>String(a.created_at||'').localeCompare(String(b.created_at||'')));
  return {createsByCategory, changesByItemId};
}

/** A category search match displays its entire list, including own pending items. */
export function matchingPendingItems(rows: CatalogProposal[], query: string, categoryMatched: boolean): CatalogProposal[] {
  const q = query.trim().toLowerCase();
  if (!q || categoryMatched) return rows;
  return rows.filter(p => ['name','description','sku','size','group_name'].some(key =>
    String(p.data[key] ?? '').toLowerCase().includes(q)));
}

/** Human-readable changes, while the approved record's fields stay untouched. */
export function proposedChangeSummary(live: Record<string,unknown>, request: CatalogProposal): string {
  if (request.operation === 'delete') return 'Deletion requested; this item remains published until review.';
  const proposed = request.data || {};
  const diffs: string[] = [];
  if (Object.prototype.hasOwnProperty.call(proposed, 'name') && String(proposed.name) !== String(live.name)) {
    diffs.push(`Name: ${String(proposed.name)}`);
  }
  for (const [key,label] of [['price','Price'],['stock_quantity','Stock'],['compare_price','Original price']] as const) {
    if (Object.prototype.hasOwnProperty.call(proposed, key) && String(proposed[key] ?? '') !== String(live[key] ?? '')) {
      diffs.push(`${label}: ${key === 'stock_quantity' ? '' : '₹'}${String(proposed[key])}`);
    }
  }
  if (Object.prototype.hasOwnProperty.call(proposed,'is_active') && Boolean(proposed.is_active) !== Boolean(live.is_active)) {
    diffs.push(proposed.is_active ? 'Requested activation' : 'Requested deactivation');
  }
  if (request.media?.length) diffs.push(`${request.media.length} media file(s) awaiting review`);
  return diffs.length ? `Proposed changes: ${diffs.slice(0,4).join(' · ')}` : 'Product details under review; current live values remain unchanged.';
}

export function proposedCategorySummary(live: Record<string,unknown>, request: CatalogProposal): string {
  if (request.operation === 'delete') return 'Category deletion awaiting approval; current category remains unchanged.';
  const draft = request.data || {};
  const diffs: string[] = [];
  for (const [key,label] of [['name','Name'],['serial_number','Serial'],['product_type','Product type'],['category_delivery_fee','Delivery fee']] as const) {
    if (Object.prototype.hasOwnProperty.call(draft,key) && String(draft[key] ?? '') !== String(live[key] ?? '')) {
      diffs.push(`${label}: ${key === 'category_delivery_fee' ? '₹' : ''}${String(draft[key])}`);
    }
  }
  if (request.media?.length) diffs.push('New category image awaiting review');
  return diffs.length ? `Proposed: ${diffs.slice(0,4).join(' · ')}` : 'Category details under review; current live category remains unchanged.';
}
