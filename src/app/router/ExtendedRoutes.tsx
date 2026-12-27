import { Navigate, Route } from "react-router-dom";

import { RoleRouteGuard } from "../../components/RoleRouteGuard";
import {
  DealerBulkPage,
  ItemPage,
  OfflineCpPaymentPage,
  OfflineCustomerBillsPage,
  SellerBillLookupPage,
  SellerOfflineBillingPage,
  SellerRegistrationPage,
  StaffPortalLayout,
} from "./routePages";

export function renderExtendedRoutes() {
  return (
    <>
      <Route path="/register/dealer" element={<SellerRegistrationPage sellerType="dealer" />} />
      <Route path="/dealer/bulk-buy" element={<RoleRouteGuard><DealerBulkPage /></RoleRouteGuard>} />
      <Route path="/dealer/bulk-buy/category/:slug" element={<RoleRouteGuard><DealerBulkPage /></RoleRouteGuard>} />
      <Route path="/dealer/products/:itemId" element={<RoleRouteGuard><ItemPage dealer /></RoleRouteGuard>} />
      <Route path="/dealer/verification" element={<Navigate to="/seller/verification" replace />} />
      <Route path="/offline-cp-pay/:billId" element={<OfflineCpPaymentPage />} />
      <Route path="/offline-bills" element={<OfflineCustomerBillsPage />} />

      <Route element={<StaffPortalLayout portal="seller" />}>
        <Route path="/seller/offline-shop/billing" element={<SellerOfflineBillingPage />} />
        <Route path="/seller/offline-shop/barcodes" element={<SellerOfflineBillingPage labelsOnly />} />
        <Route path="/seller/offline-shop/past-bills" element={<SellerOfflineBillingPage historyOnly />} />
        <Route path="/seller/bill-lookup" element={<SellerBillLookupPage />} />
      </Route>
    </>
  );
}
