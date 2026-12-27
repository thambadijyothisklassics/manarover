import { Navigate, Route } from "react-router-dom";

import { SellerFinanceRoute } from "../../components/SellerFinanceRoute";
import {
  DashboardPage,
  ComplaintManagementPage,
  DeliveryAadhaarVerificationPage,
  DeliveryBankVerificationPage,
  DeliveryBatchesPage,
  DeliveryDraftDetailPage,
  DeliveryDraftPricePage,
  DeliveryEarningsPage,
  DeliveryPaymentRecordsPage,
  DeliveryPaymentSchedulePage,
  DeliveryVerificationOverviewPage,
  GeneralCollectionTransferDetailPage,
  GeneralCollectionTransfersPage,
  GeneralDeliveryManagerPage,
  LiveBookingsPage,
  ManagerDeliveryBatchDetailPage,
  ManagerSellerBookingDetailPage,
  ManagerSellerBookingsPage,
  MultipleBookingPreviewPage,
  MyDeliveryBatchDetailPage,
  MyLocationChangePage,
  ProfilePage,
  ReturnsPage,
  SellerAadhaarVerificationPage,
  SellerBankVerificationPage,
  SellerBookingDetailPage,
  SellerBookingsPage,
  SellerCatalogPage,
  SellerCatalogProposalsPage,
  SellerCategoryFormPage,
  SellerInventoryPage,
  SellerItemFormPage,
  SellerLiveBookingsPage,
  SellerOfflineShopPage,
  SellerPaymentRecordsPage,
  SellerRazorpayPage,
  SellerServiceProfilePage,
  SellerSubscriptionBookingDetailPage,
  SellerSubscriptionBookingsPage,
  SellerSubscriptionsPage,
  SellerVerificationOverviewPage,
  SellerDeliveryManagerDispatchPage,
  StaffPortalLayout,
  SupportTicketsPage,
} from "./routePages";

export function renderStaffRoutes() {
  return (
    <>
    <Route element={<StaffPortalLayout portal="seller" />}>
      <Route path="/seller" element={<Navigate to="/seller/dashboard" replace />} />
      <Route path="/seller/dashboard" element={<DashboardPage />} />
      <Route path="/seller/live-bookings" element={<SellerLiveBookingsPage />} />
      <Route path="/seller/profile" element={<ProfilePage />} />
      <Route path="/seller/location-change" element={<MyLocationChangePage />} />
      <Route path="/seller/offline-shop" element={<SellerOfflineShopPage />} />
      <Route path="/seller/returns" element={<ReturnsPage audience="seller" />} />
      <Route path="/seller/support" element={<Navigate to="/seller/support/tickets" replace />} />
      <Route path="/seller/support/tickets" element={<SupportTicketsPage />} />
      <Route path="/seller/support/tickets/new" element={<Navigate to="/seller/bookings" replace />} />
      <Route path="/seller/catalog-proposals" element={<SellerCatalogProposalsPage />} />
      <Route path="/seller/custom-catalogues" element={<SellerCatalogProposalsPage />} />
      <Route path="/seller/custom-catalogues/categories/new" element={<SellerCategoryFormPage />} />
      <Route path="/seller/custom-catalogues/categories/:categoryId" element={<SellerCategoryFormPage />} />
      <Route path="/seller/custom-catalogues/categories/:categoryId/items/new" element={<SellerItemFormPage />} />
      <Route path="/seller/custom-catalogues/categories/:categoryId/items/:itemId" element={<SellerItemFormPage />} />
      <Route path="/seller/catalog-selection" element={<SellerCatalogPage />} />
      <Route path="/seller/subscriptions" element={<SellerSubscriptionsPage />} />
      <Route path="/seller/subscription-bookings" element={<SellerSubscriptionBookingsPage />} />
      <Route path="/seller/subscription-bookings/:orderId" element={<SellerSubscriptionBookingDetailPage />} />
      <Route path="/seller/verification" element={<SellerVerificationOverviewPage />} />
      <Route path="/seller/verification/aadhaar" element={<SellerAadhaarVerificationPage />} />
      <Route path="/seller/verification/bank" element={<SellerBankVerificationPage />} />
      <Route path="/seller/payments/razorpay" element={<SellerRazorpayPage />} />
      <Route path="/seller/inventory" element={<SellerInventoryPage />} />
      <Route path="/seller/bookings" element={<SellerBookingsPage />} />
      <Route path="/seller/bookings/:bookingId" element={<SellerBookingDetailPage />} />
      <Route path="/seller/earnings" element={<SellerFinanceRoute />} />
      <Route path="/seller/payment-schedule" element={<SellerFinanceRoute schedule />} />
      <Route path="/seller/payment-records" element={<SellerPaymentRecordsPage />} />
      <Route path="/seller/services" element={<SellerServiceProfilePage />} />
      <Route path="/seller/services/orders/current" element={<SellerServiceProfilePage view="current" />} />
      <Route path="/seller/services/orders/past" element={<SellerServiceProfilePage view="past" />} />
      <Route path="/seller/collection-transfers" element={<GeneralCollectionTransfersPage audience="seller" />} />
      <Route path="/seller/collection-transfers/:bookingId" element={<GeneralCollectionTransferDetailPage audience="seller" />} />
    </Route>

    <Route element={<StaffPortalLayout portal="delivery" />}>
      <Route path="/delivery/dashboard" element={<DashboardPage />} />
      <Route path="/delivery/live-bookings" element={<LiveBookingsPage />} />
      <Route path="/delivery/profile" element={<ProfilePage />} />
      <Route path="/delivery/location-change" element={<MyLocationChangePage />} />
      <Route path="/delivery/verification" element={<DeliveryVerificationOverviewPage />} />
      <Route path="/delivery/verification/aadhaar" element={<DeliveryAadhaarVerificationPage />} />
      <Route path="/delivery/verification/bank" element={<DeliveryBankVerificationPage />} />
      <Route path="/delivery/batches" element={<DeliveryBatchesPage />} />
      <Route path="/delivery/batches/:batchId" element={<MyDeliveryBatchDetailPage />} />
      <Route path="/delivery/earnings" element={<DeliveryEarningsPage />} />
      <Route path="/delivery/payment-schedule" element={<DeliveryPaymentSchedulePage />} />
      <Route path="/delivery/payment-records" element={<DeliveryPaymentRecordsPage />} />
      <Route path="/delivery/support" element={<Navigate to="/delivery/support/tickets" replace />} />
      <Route path="/delivery/support/tickets" element={<SupportTicketsPage />} />
      <Route path="/delivery/support/tickets/new" element={<Navigate to="/delivery/live-bookings" replace />} />
    </Route>

    <Route element={<StaffPortalLayout portal="seller_delivery_manager" />}>
      <Route path="/seller-delivery-manager/dashboard" element={<DashboardPage />} />
      <Route path="/seller-delivery-manager/profile" element={<ProfilePage />} />
      <Route path="/seller-delivery-manager/returns" element={<ReturnsPage audience="manager" />} />
      <Route path="/seller-delivery-manager/general-orders" element={<GeneralDeliveryManagerPage />} />
      <Route path="/seller-delivery-manager/seller-responses" element={<ManagerSellerBookingsPage />} />
      <Route path="/seller-delivery-manager/bookings" element={<ManagerSellerBookingsPage />} />
      <Route path="/seller-delivery-manager/bookings/:bookingId" element={<ManagerSellerBookingDetailPage />} />
      <Route path="/seller-delivery-manager/collection-transfers" element={<GeneralCollectionTransfersPage audience="manager" />} />
      <Route path="/seller-delivery-manager/collection-transfers/:bookingId" element={<GeneralCollectionTransferDetailPage audience="manager" />} />
      <Route path="/seller-delivery-manager/delivery-dispatch" element={<SellerDeliveryManagerDispatchPage />} />
      <Route path="/seller-delivery-manager/manage-multiple-bookings" element={<SellerDeliveryManagerDispatchPage />} />
      <Route path="/seller-delivery-manager/delivery-dispatch/batches/:batchId" element={<ManagerDeliveryBatchDetailPage />} />
    </Route>

    <Route path="/delivery-dispatch/preview" element={<MultipleBookingPreviewPage />} />
    <Route path="/delivery-dispatch/drafts/:draftId" element={<DeliveryDraftDetailPage />} />
    <Route path="/delivery-dispatch/drafts/:draftId/price" element={<DeliveryDraftPricePage />} />

    <Route element={<StaffPortalLayout portal="complaint_manager" />}>
      <Route path="/complaint-management" element={<ComplaintManagementPage />} />
    </Route>
    </>
  );
}
