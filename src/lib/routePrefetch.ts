/** Start loading a page chunk only when a user points at / focuses its navigation link.
 *  This keeps first paint light and makes the next intentional navigation faster.
 *  No fetch of private API data is performed here.
 */
const PREFETCHERS: ReadonlyArray<[string, () => Promise<unknown>]> = [
  ["/quick-buy", () => import("../pages/QuickBuyPage")],
  ["/general-buy", () => import("../pages/GeneralBuyPage")],
  ["/farmer-products", () => import("../pages/FarmerProductsPage")],
  ["/store/cart", () => import("../pages/GuestCartPage")],
  ["/store/checkout", () => import("../pages/CheckoutPage")],
  ["/orders", () => import("../pages/OrdersPage")],
  ["/wallet", () => import("../pages/CustomerWalletPage")],
  ["/associate", () => import("../pages/associate/AssociateProgramPage")],
  ["/admin/associates", () => import("../pages/associate/AdminAssociatePage")],
  ["/admin/order-allocations", () => import("../pages/AdminOrderAllocationsPage")],
  ["/admin/catalog", () => import("../pages/AdminCatalogPage")],
  ["/admin/collection-transfers", () => import("../pages/GeneralCollectionTransfersPage")],
  ["/admin", () => import("../pages/AdminDashboardPage")],
  ["/seller-delivery-manager/delivery-dispatch", () => import("../pages/DeliveryDispatchPage")],
  ["/seller-delivery-manager", () => import("../pages/DashboardPage")],
  ["/seller/inventory", () => import("../pages/SellerInventoryPage")],
  ["/seller/bookings", () => import("../pages/SellerBookingsPage")],
  ["/seller", () => import("../pages/DashboardPage")],
  ["/delivery/batches", () => import("../pages/DeliveryBatchesPage")],
  ["/delivery", () => import("../pages/DashboardPage")],
];
const alreadyRequested = new Set<string>();
export function prefetchRouteModule(path: string): void {
  const match = PREFETCHERS.find(([prefix]) => path === prefix ||
    (!["/admin", "/seller", "/delivery", "/seller-delivery-manager"].includes(prefix) && path.startsWith(prefix + "/")));
  if (!match || alreadyRequested.has(match[0])) return;
  alreadyRequested.add(match[0]);
  void match[1]().catch(() => { alreadyRequested.delete(match[0]); });
}
