import type { CommerceOrder } from "../types/commerce";
import { latestCancellation, type CaseView } from "../components/OrderCancellationPanel";
import type { OfflineOrder } from "../services/offlineShopApi";

/** Existing commerce orders stay authoritative; this adds shop pickup metadata. */
export type UnifiedShopOrder = CommerceOrder & {
  offline_shop_order?: boolean;
  offline_shop_mode?: "takeaway" | "home_delivery" | "buy_offline";
  offline_shop_phase?: string;
  offline_shop_pickup_code?: string | null;
  packing_minutes?: number;
  estimated_ready_at?: string | null;
  ready_at?: string | null;
};
export function mergeOfflineOrders<T extends CommerceOrder>(orders: T[], offline: OfflineOrder[]): UnifiedShopOrder[] {
  const byId = new Map(offline.map(value => [String(value.id), value]));
  return orders.map(order => {
    const row = byId.get(String(order.id));
    if (!row) return order;
    const current=latestCancellation(order.order_cancellation,row.order_cancellation);
    const approved=current?.request_status==="approved";
    return ({ ...order, offline_shop_order: true,
      order_cancellation:current,
      status:approved?"cancelled":order.status,
      payment_status:current?.refund_status==="refunded"?"refunded":order.payment_status,
      offline_shop_mode: row.mode === "buy_offline" ? "buy_offline" : row.mode === "takeaway" ? "takeaway" : "home_delivery",
      offline_shop_phase: approved?"cancelled":row.phase,
      offline_shop_pickup_code: row.pickup_code || null,
      packing_minutes: row.packing_minutes,
      estimated_ready_at: row.estimated_ready_at || null,
      ready_at: row.ready_at || null,
    } as UnifiedShopOrder);
  });
}
export function isBuyOffline(order: CommerceOrder | null | undefined): boolean {
  return Boolean(order && (order as UnifiedShopOrder).offline_shop_mode === "buy_offline");
}
export function isShopTakeaway(order: CommerceOrder | null | undefined): boolean {
  return Boolean(order && (order as UnifiedShopOrder).offline_shop_order &&
    ["takeaway", "buy_offline"].includes(String((order as UnifiedShopOrder).offline_shop_mode)));
}
export function isOfflineShop(order: CommerceOrder | null | undefined): boolean {
  return Boolean(order && (order as UnifiedShopOrder).offline_shop_order);
}
export function shopPhaseLabel(order: CommerceOrder): string {
  if (order.order_cancellation?.request_status === "approved" || String(order.status).toLowerCase() === "cancelled") return "Cancelled";
  if ((order as UnifiedShopOrder).offline_shop_mode === "buy_offline") return "Buy Offline · Purchased in shop";
  const phase = String((order as UnifiedShopOrder).offline_shop_phase || "placed").toLowerCase();
  return ({ placed: "Waiting for seller acceptance", preparing: "Accepted · Packing order",
    ready: isShopTakeaway(order) ? "Packed · Ready for pickup" : "Packed · Waiting for Quick Delivery rider",
    collected: "Collected by customer", rejected: "Rejected by shop", cancelled: "Cancelled" } as Record<string,string>)[phase] || phase.replaceAll("_", " ");
}

/** A successful, ownership-checked cancellation detail response overrides stale list/tracking values for this order only. */
export function applyCustomerCase<T extends CommerceOrder>(order:T, view?:CaseView):T {
  if (!view || String(view.order_id)!==String(order.id)) return order;
  const current=latestCancellation(order.order_cancellation,view.case);
  const approved=current?.request_status==="approved";
  const refunded=current?.refund_status==="refunded";
  return {...order, order_cancellation:current, status:approved?"cancelled":view.status||order.status,
    payment_status:refunded?"refunded":view.payment_status||order.payment_status,
    settlement_statuses:view.settlement_statuses??order.settlement_statuses,
    ...(approved && isOfflineShop(order)?{offline_shop_phase:"cancelled",offline_shop_pickup_code:null}:{})} as T;
}
