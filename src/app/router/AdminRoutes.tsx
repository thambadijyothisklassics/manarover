import { Navigate, Route } from "react-router-dom";

import {
  AdminAccountDetailPage,
  AdminAccountsPage,
  AdminAssociatePage,
  AdminCatalogPage,
  AdminCategoryFormPage,
  AdminCreateManagerPage,
  AdminDashboardPage,
  AdminDeliveryBatchDetailPage,
  AdminDeliveryDispatchPage,
  AdminDeliveryPaymentsPage,
  AdminDeliverySettlementsPage,
  AdminDeliveryVerificationDetailPage,
  AdminDeliveryVerificationsPage,
  AdminEarningsPage,
  AdminItemFormPage,
  AdminLayout,
  AdminLocationApprovalsPage,
  AdminNearbyDiagnosticsPage,
  AdminOffersPage,
  AdminOfflineShopsPage,
  AdminOrderAllocationDetailPage,
  AdminOrderAllocationsPage,
  AdminOrderDeliveryTrackingPage,
  AdminPlatformEarningsPage,
  AdminRechargePage,
  AdminSellerBookingDetailPage,
  AdminSellerBookingsPage,
  AdminSellerCatalogApprovalsPage,
  AdminSellerCommissionPage,
  AdminSellerGatewayDetailPage,
  AdminSellerGatewaysPage,
  AdminSellerGatewayTestPage,
  AdminSellerIndividualCataloguePage,
  AdminSellerPaymentsPage,
  AdminSellerProposalReviewPage,
  AdminSellerSettlementsPage,
  AdminSellerVerificationDetailPage,
  AdminSellerVerificationsPage,
  AdminServiceCatalogPage,
  AdminServiceCategoryFormPage,
  AdminServiceItemFormPage,
  AdminServiceJobsPage,
  AdminServiceOverviewPage,
  AdminServicesPage,
  AdminSettlementSchedulesPage,
  AdminSubscriptionCategoryFormPage,
  AdminSubscriptionItemFormPage,
  AdminSubscriptionsPage,
  AdminTransactionsPage,
  AdminWalletRequestsPage,
  ComplaintManagementPage,
  DeliveryPricingAdminPage,
  GeneralCollectionTransferDetailPage,
  GeneralCollectionTransfersPage,
  GeneralDeliveryManagerPage,
  ProfilePage,
  ReturnsPage,
  ServiceAreasAdminPage,
  ServiceProviderPayoutPage,
} from "./routePages";

export function renderAdminRoutes() {
  return (
    <Route path="/admin" element={<AdminLayout />}>
      <Route index element={<AdminDashboardPage />} />
      <Route path="dashboard" element={<AdminDashboardPage />} />
      <Route path="returns" element={<ReturnsPage audience="admin" />} />
      <Route path="orders" element={<Navigate to="/admin/order-allocations" replace />} />
      <Route path="customers" element={<Navigate to="/admin/accounts?role=user" replace />} />
      <Route path="delivery-pricing" element={<DeliveryPricingAdminPage />} />
      <Route path="service-areas" element={<ServiceAreasAdminPage />} />
      <Route path="services" element={<AdminServiceCatalogPage />} />
      <Route path="services/overview" element={<AdminServiceOverviewPage />} />
      <Route path="services/providers" element={<AdminServicesPage />} />
      <Route path="services/categories/new" element={<AdminServiceCategoryFormPage />} />
      <Route path="services/categories/:categoryId/edit" element={<AdminServiceCategoryFormPage />} />
      <Route path="services/categories/:categoryId/items/new" element={<AdminServiceItemFormPage />} />
      <Route path="services/categories/:categoryId/items/:itemId/edit" element={<AdminServiceItemFormPage />} />
      <Route path="services/jobs" element={<AdminServiceJobsPage />} />
      <Route path="services/jobs/current" element={<AdminServiceJobsPage initialView="current" />} />
      <Route path="services/jobs/past" element={<AdminServiceJobsPage initialView="past" />} />
      <Route path="services/jobs/requests" element={<AdminServiceJobsPage initialView="requests" />} />
      <Route path="services/jobs/complaints" element={<AdminServiceJobsPage initialView="complaints" />} />
      <Route path="services/payouts" element={<ServiceProviderPayoutPage admin />} />
      <Route path="location-approvals" element={<AdminLocationApprovalsPage />} />
      <Route path="order-tracking" element={<AdminOrderDeliveryTrackingPage />} />
      <Route path="offers" element={<AdminOffersPage />} />
      <Route path="complaints" element={<ComplaintManagementPage />} />
      <Route path="enquiries" element={<ComplaintManagementPage />} />
      <Route path="accounts" element={<AdminAccountsPage />} />
      <Route path="accounts/:userId" element={<AdminAccountDetailPage />} />
      <Route path="catalog" element={<AdminCatalogPage />} />
      <Route path="catalog/categories/new" element={<AdminCategoryFormPage />} />
      <Route path="catalog/categories/:categoryId/edit" element={<AdminCategoryFormPage />} />
      <Route path="catalog/categories/:categoryId/items/new" element={<AdminItemFormPage />} />
      <Route path="catalog/categories/:categoryId/items/:itemId/edit" element={<AdminItemFormPage />} />
      <Route path="subscriptions" element={<AdminSubscriptionsPage />} />
      <Route path="subscriptions/categories/new" element={<AdminSubscriptionCategoryFormPage />} />
      <Route path="subscriptions/categories/:categoryId/edit" element={<AdminSubscriptionCategoryFormPage />} />
      <Route path="subscriptions/categories/:categoryId/items/new" element={<AdminSubscriptionItemFormPage />} />
      <Route path="subscriptions/categories/:categoryId/items/:itemId/edit" element={<AdminSubscriptionItemFormPage />} />
      <Route path="seller-delivery-managers" element={<AdminCreateManagerPage />} />
      <Route path="seller-delivery-managers/create" element={<AdminCreateManagerPage />} />
      <Route path="profile" element={<ProfilePage />} />
      <Route path="seller-catalog-approvals" element={<AdminSellerCatalogApprovalsPage />} />
      <Route path="seller-catalog-approvals/sellers/:sellerId" element={<AdminSellerIndividualCataloguePage />} />
      <Route path="seller-catalog-approvals/proposals/:proposalId" element={<AdminSellerProposalReviewPage />} />
      <Route path="general-orders" element={<GeneralDeliveryManagerPage />} />
      <Route path="offline-shops" element={<AdminOfflineShopsPage />} />
      <Route path="recharges" element={<AdminRechargePage />} />
      <Route path="associates" element={<AdminAssociatePage section="overview" />} />
      <Route path="associates/overview" element={<AdminAssociatePage section="overview" />} />
      <Route path="associates/members" element={<AdminAssociatePage section="members" />} />
      <Route path="associates/network" element={<AdminAssociatePage section="network" />} />
      <Route path="associates/settings" element={<AdminAssociatePage section="settings" />} />
      <Route path="associates/transactions" element={<AdminAssociatePage section="transactions" />} />
      <Route path="associates/reports" element={<AdminAssociatePage section="reports" />} />
      <Route path="wallet-requests" element={<AdminWalletRequestsPage />} />
      <Route path="payment-transactions" element={<AdminTransactionsPage />} />
      <Route path="earnings" element={<AdminEarningsPage />} />
      <Route path="platform-earnings" element={<AdminPlatformEarningsPage />} />
      <Route path="payments/sellers" element={<AdminSellerPaymentsPage />} />
      <Route path="payments/delivery" element={<AdminDeliveryPaymentsPage />} />
      <Route path="settlement-schedules" element={<AdminSettlementSchedulesPage />} />
      <Route path="seller-commissions" element={<AdminSellerCommissionPage />} />
      <Route path="settlements/sellers" element={<AdminSellerSettlementsPage />} />
      <Route path="settlements/delivery" element={<AdminDeliverySettlementsPage />} />
      <Route path="seller-verifications" element={<AdminSellerVerificationsPage />} />
      <Route path="seller-verifications/:sellerId" element={<AdminSellerVerificationDetailPage />} />
      <Route path="seller-payment-gateways" element={<AdminSellerGatewaysPage />} />
      <Route path="seller-payment-gateways/:sellerId" element={<AdminSellerGatewayDetailPage />} />
      <Route path="seller-payment-gateways/:sellerId/test" element={<AdminSellerGatewayTestPage />} />
      <Route path="order-allocations" element={<AdminOrderAllocationsPage />} />
      <Route path="order-allocations/:orderId" element={<AdminOrderAllocationDetailPage />} />
      <Route path="nearby-sellers" element={<AdminNearbyDiagnosticsPage />} />
      <Route path="seller-bookings" element={<AdminSellerBookingsPage />} />
      <Route path="seller-bookings/:bookingId" element={<AdminSellerBookingDetailPage />} />
      <Route path="delivery-verifications" element={<AdminDeliveryVerificationsPage />} />
      <Route path="delivery-verifications/:deliveryId" element={<AdminDeliveryVerificationDetailPage />} />
      <Route path="delivery-dispatch" element={<AdminDeliveryDispatchPage />} />
      <Route path="delivery-dispatch/batches/:batchId" element={<AdminDeliveryBatchDetailPage />} />
      <Route path="collection-transfers" element={<GeneralCollectionTransfersPage audience="admin" />} />
      <Route path="collection-transfers/:bookingId" element={<GeneralCollectionTransferDetailPage audience="admin" />} />
    </Route>
  );
}
