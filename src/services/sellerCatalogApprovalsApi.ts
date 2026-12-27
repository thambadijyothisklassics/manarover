/** Seller category/product proposals and manually resolved General Delivery. */
export const API_BASE = String(import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export interface CatalogProposal {
  id: string;
  seller_id: string;
  seller_name?: string;
  kind: 'category' | 'item';
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  operation?: 'create' | 'update' | 'delete';
  target_id?: string;
  shared_target?: boolean;
  current_name?: string;
  original_price?: number | null;
  category_id?: string;
  resolved_catalogue_channel?: "standard" | "farmer";
  resolved_delivery_type?: string;
  data: Record<string, unknown>;
  reason?: string;
  published_id?: string;
  keep_media?: string[] | null;
  media_cover_url?: string;
  remove_image?: boolean;
  media?: Array<{url:string;name:string;type:'image'|'video'|'document';mime_type?:string;size_bytes?:number}>;
  created_at?: string;
  history?: Array<Record<string, unknown>>;
}
export interface SellerOwnedCategory {
  id: string; name: string; description?: string; product_type?: string; delivery_type: string;
  is_owned: boolean; is_shared?: boolean; can_edit?: boolean; can_add_item?: boolean;
  is_active?: boolean; items: Array<Record<string, unknown>>;
  [key: string]: unknown;
}
export type BusinessRole = "farmer" | "vendor" | "partner";
export interface SellerPricePolicy { enabled: boolean; minimum: number; maximum: number }
export interface SellerAccess { price_policy?: SellerPricePolicy; id: string; name?: string; email?: string; access: boolean; business_roles?: BusinessRole[]; requested_business_roles?: BusinessRole[]; blocked?: boolean }
export interface GeneralOrderRow {
  id: string;
  order_number: string;
  customer_name?: string;
  status: string;
  seller_id?: string;
  seller_name?: string;
  seller_booking_ids?: string[];
  mode?: 'unassigned' | 'seller_accepted' | 'scheduled_delivery';
  scheduled_date?: string;
  delivery_time_slot?: 'morning' | 'evening';
  delivery_person_id?: string;
  delivery_person_name?: string;
  available_time_slots?: Array<'morning' | 'evening'>;
  estimate?: string;
  created_at?: string;
  general_items: Array<Record<string, unknown>>;
  delivery_address?: Record<string, unknown>;
}
export interface NearbyDeliveryPerson {
  delivery_person_id: string;
  delivery_person_name: string;
  phone?: string;
  vehicle_type?: string;
  distance_km: number;
  service_radius_km: number;
}
export interface RiderSearchResult {
  success: boolean;
  candidates: NearbyDeliveryPerson[];
  scheduled_date: string;
  delivery_time_slot: string;
  counts: {
    approved_location_enabled: number;
    within_service_radius: number;
    unavailable_or_booked: number;
    outside_radius: number;
    available: number;
  };
}
export interface NearbySellerCandidate {
  seller_id: string;
  seller_name: string;
  business_name: string;
  distance_km: number;
}

async function api<T>(path: string, method = 'GET', body?: object, csrf?: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    method, credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(csrf ? { 'X-CSRF-Token': csrf } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  let json: any;
  try { json = await response.json(); } catch { throw new Error(`Server response ${response.status}`); }
  if (!response.ok || json.success === false) {
    const detail = Array.isArray(json.errors) && json.errors.length ? json.errors.join('; ') : '';
    throw new Error(detail || json.message || `Request failed (${response.status})`);
  }
  return json as T;
}
export const sellerDraftApi = {
  list: () => api<{ success: boolean; access: boolean; business_roles: BusinessRole[]; permitted_channels: string[]; requested_business_roles: BusinessRole[]; categories: Array<{id:string; name:string; delivery_type:string}>; custom_catalogue: SellerOwnedCategory[]; proposals: CatalogProposal[]; csrf_token:string }>('/react/api/seller/catalog-proposals'),
  change: (body: {kind:'category'|'item'; operation:'update'|'delete'; category_id:string; item_id?:string; data?:Record<string,unknown>}, csrf:string) =>
    api<{success:boolean;proposal:CatalogProposal}>('/react/api/seller/custom-catalogue/requests','POST',body,csrf),
  setStatus: (body: {kind:'category'|'item'; category_id:string; item_id?:string; is_active:boolean}, csrf:string) =>
    api<{success:boolean;is_active:boolean}>('/react/api/seller/custom-catalogue/status','POST',body,csrf),
  // Deliberately no direct content-edit or published-media mutation API.
  // Every seller change uses change() then adminDraftApi.review().
  create: (body: Record<string, unknown>, csrf: string) => api<{success:boolean;proposal:CatalogProposal}>('/react/api/seller/catalog-proposals', 'POST', body, csrf),
  edit: (id: string, body: Record<string, unknown>, csrf: string) => api<{success:boolean;proposal:CatalogProposal}>(`/react/api/seller/catalog-proposals/${encodeURIComponent(id)}`, 'PUT', body, csrf),
  withdraw: (id: string, csrf: string) => api<{success:boolean}>(`/react/api/seller/catalog-proposals/${encodeURIComponent(id)}`, 'DELETE', {csrf_token: csrf}, csrf),
  upload: async (id: string, files: File[], csrf: string) => {
    const body = new FormData();
    files.forEach(file=>body.append('media_files',file));
    const result = await fetch(`${API_BASE}/react/api/seller/catalog-proposals/${encodeURIComponent(id)}/media`,{
      method:'POST',credentials:'include',headers:{'X-CSRF-Token':csrf},body,
    });
    const data = await result.json();
    if(!result.ok || data.success===false) throw new Error(data.message || 'Media upload failed.');
    return data as {success:boolean};
  },
  deleteMedia: (id:string,fileId:string,csrf:string) =>
    api<{success:boolean}>(`/react/api/seller/catalog-proposals/${encodeURIComponent(id)}/media/${encodeURIComponent(fileId)}`,'DELETE',{csrf_token:csrf},csrf),
};
export const proposalMediaLink=(proposalId:string,url:string)=> {
  const id = url.split('/').pop() || '';
  return `${API_BASE}/react/api/catalog-proposals/${encodeURIComponent(proposalId)}/media/${encodeURIComponent(id)}`;
};
export const adminDraftApi = {
  pricePolicy: (sellerId:string, policy:SellerPricePolicy, csrf:string) => api<{success:boolean;policy:SellerPricePolicy}>(`/react/api/admin/seller-price-adjustments/${encodeURIComponent(sellerId)}`, 'POST', policy, csrf),
  list: () => api<{success:boolean;proposals:CatalogProposal[]; sellers: SellerAccess[];csrf_token:string}>('/react/api/admin/catalog-proposals'),
  businessRoles: (id:string, roles: BusinessRole[], blocked:boolean, csrf:string) => api<{success:boolean}>(`/react/api/admin/seller-business-roles/${encodeURIComponent(id)}`, 'POST', {roles,blocked}, csrf),
  access: (id: string, enabled: boolean, csrf: string) => api<{success:boolean}>(`/react/api/admin/seller-catalog-access/${encodeURIComponent(id)}`, 'POST', {enabled}, csrf),
  sellerCatalogue: (sellerId:string) => api<{success:boolean;seller:SellerAccess;categories:SellerOwnedCategory[];proposals:CatalogProposal[];csrf_token:string}>(`/react/api/admin/seller-catalogue/${encodeURIComponent(sellerId)}`),
  proposal: (id:string) => api<{success:boolean;proposal:CatalogProposal;published:Record<string,unknown>|null;csrf_token:string}>(`/react/api/admin/catalog-proposals/${encodeURIComponent(id)}`),
  editProposal: (id:string, data:Record<string,unknown>, csrf:string, extras?:{keep_media?:string[];media_cover_url?:string;remove_image?:boolean}) =>
    api<{success:boolean;proposal:CatalogProposal}>(`/react/api/admin/catalog-proposals/${encodeURIComponent(id)}`,'PUT',{data,...extras},csrf),
  removeMedia: (id:string,fileId:string,csrf:string) => api<{success:boolean}>(`/react/api/admin/catalog-proposals/${encodeURIComponent(id)}/media/${encodeURIComponent(fileId)}`,'DELETE',{csrf_token:csrf},csrf),
  uploadMedia: async (id:string, files:File[], csrf:string) => {
    const body=new FormData();files.forEach(file=>body.append('media_files',file));
    const res=await fetch(`${API_BASE}/react/api/admin/catalog-proposals/${encodeURIComponent(id)}/media`,{method:'POST',credentials:'include',headers:{'X-CSRF-Token':csrf},body});
    const value=await res.json();if(!res.ok||value.success===false)throw new Error(value.message||'Media upload failed');
    return value as {success:boolean};
  },
  review: (id: string, decision: 'approve' | 'reject', reason: string, csrf: string) => api<{success:boolean}>(`/react/api/admin/catalog-proposals/${encodeURIComponent(id)}/decision`, 'POST', {decision,reason}, csrf),
};
export const generalDeliveryApi = {
  list: () => api<{success:boolean;orders:GeneralOrderRow[];csrf_token:string}>('/react/api/manager/general-orders'),
  candidates: (id: string) => api<{success:boolean;candidates:NearbySellerCandidate[]}>(`/react/api/manager/general-orders/${encodeURIComponent(id)}/candidates`),
  deliveryPeople: (id: string, scheduledDate: string, slot: 'morning' | 'evening') =>
    api<RiderSearchResult>(`/react/api/manager/general-orders/${encodeURIComponent(id)}/delivery-people?scheduled_date=${encodeURIComponent(scheduledDate)}&delivery_time_slot=${encodeURIComponent(slot)}`),
  decide: (id: string, body: {mode:'scheduled_delivery'; scheduled_date?:string;delivery_time_slot?:'morning'|'evening';delivery_person_id?:string;note?:string}, csrf: string) =>
    api<{success:boolean;message:string}>(`/react/api/manager/general-orders/${encodeURIComponent(id)}/decision`, 'POST', body, csrf),
  status: (id: string, action: 'dispatched' | 'delivered', csrf: string) =>
    api<{success:boolean}>(`/react/api/manager/general-orders/${encodeURIComponent(id)}/scheduled-status`, 'POST', {action}, csrf),
};
