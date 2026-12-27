import { Navigate, Route, useLocation } from "react-router-dom";

import {
  AboutUsPage,
  AddressFormPage,
  AddressesPage,
  AssociateProgramPage,
  CartPage,
  CategoriesPage,
  CheckoutPage,
  ContactUsPage,
  Countdown,
  CustomerServiceBookingsPage,
  CustomerWalletPage,
  DashboardPage,
  DeliveryRegistrationPage,
  FarmerProductsPage,
  GeneralBuyPage,
  GuestCartPage,
  HomePage,
  HomePageNew,
  ItemPage,
  LoginPage,
  OfflineShopsPage,
  OrderDetailPage,
  OrdersPage,
  PrivacyPolicy,
  ProfilePage,
  PublicOrderPage,
  QuickBuyPage,
  RaiseTicketPage,
  RechargePage,
  RefundPolicy,
  SellerRegistrationPage,
  ServiceCategoryPage,
  ServiceCheckoutPage,
  ServiceMarketplacePage,
  ShoppingPolicy,
  SubscriptionItemPage,
  SubscriptionsPage,
  SupportTicketsPage,
  TermsAndConditions,
  UserRegistrationPage,
} from "./routePages";

function OfflineShopLegacyRedirect({
  destination,
}: {
  destination: "cart" | "checkout" | "orders";
}) {
  const location = useLocation();
  const shopId = new URLSearchParams(location.search).get("shop") || "";
  const next =
    destination === "orders"
      ? "/orders"
      : `/store/${destination}?delivery=offline${
          shopId ? `&shop=${encodeURIComponent(shopId)}` : ""
        }`;

  return <Navigate to={next} replace />;
}

export function renderPublicCustomerRoutes() {
  return (
    <>
      <Route path="/" element={<PublicOrderPage />} />
      <Route path="/home" element={<HomePageNew />} />
      <Route path="/juice" element={<HomePage />} />
      <Route path="/item/:categorySlug/:itemSlug" element={<ItemPage />} />
      <Route path="/subscription" element={<SubscriptionsPage />} />
      <Route path="/subscriptions" element={<SubscriptionsPage />} />
      <Route path="/subscriptions/item/:itemId" element={<SubscriptionItemPage />} />
      <Route path="/cart" element={<CartPage />} />
      <Route path="/store/cart" element={<GuestCartPage />} />
      <Route path="/store/checkout" element={<CheckoutPage />} />
      <Route path="/offline-shops" element={<OfflineShopsPage />} />
      <Route path="/home-services" element={<ServiceMarketplacePage />} />
      <Route path="/home-services/category/:categoryId" element={<ServiceCategoryPage />} />
      <Route path="/service-checkout" element={<ServiceCheckoutPage />} />
      <Route path="/my-bookings" element={<CustomerServiceBookingsPage />} />
      <Route path="/offline-shops/cart" element={<OfflineShopLegacyRedirect destination="cart" />} />
      <Route path="/offline-shops/checkout" element={<OfflineShopLegacyRedirect destination="checkout" />} />
      <Route path="/offline-shops/my-orders" element={<OfflineShopLegacyRedirect destination="orders" />} />
      <Route path="/quick-buy" element={<QuickBuyPage />} />
      <Route path="/quick-buy/category/:slug" element={<QuickBuyPage />} />
      <Route path="/farmer-products" element={<FarmerProductsPage />} />
      <Route path="/farmer-products/category/:slug" element={<FarmerProductsPage />} />
      <Route path="/general-buy" element={<GeneralBuyPage />} />
      <Route path="/general-buy/category/:slug" element={<GeneralBuyPage />} />
      <Route path="/categories" element={<CategoriesPage />} />
      <Route path="/categories/:slug" element={<CategoriesPage />} />
      <Route path="/products/:itemId" element={<ItemPage />} />
      <Route path="/checkout" element={<CheckoutPage />} />
      <Route path="/orders" element={<OrdersPage />} />
      <Route path="/orders/:orderId" element={<OrderDetailPage />} />
      <Route path="/recharges" element={<RechargePage />} />
      <Route path="/wallet" element={<CustomerWalletPage />} />

      <Route path="/associate" element={<AssociateProgramPage section="overview" />} />
      <Route path="/associate/overview" element={<AssociateProgramPage section="overview" />} />
      <Route path="/associate/referrals" element={<AssociateProgramPage section="referrals" />} />
      <Route path="/associate/network" element={<AssociateProgramPage section="network" />} />
      <Route path="/associate/earnings" element={<AssociateProgramPage section="earnings" />} />
      <Route path="/associate/wallet" element={<AssociateProgramPage section="wallet" />} />
      <Route path="/associate/transactions" element={<AssociateProgramPage section="transactions" />} />

      <Route path="/support" element={<Navigate to="/support/tickets" replace />} />
      <Route path="/support/tickets" element={<SupportTicketsPage />} />
      <Route path="/support/tickets/new" element={<RaiseTicketPage />} />
      <Route path="/addresses" element={<AddressesPage />} />
      <Route path="/addresses/new" element={<AddressFormPage />} />
      <Route path="/addresses/:addressId/edit" element={<AddressFormPage />} />

      <Route path="/react/login" element={<LoginPage />} />
      <Route path="/login" element={<Navigate to="/react/login" replace />} />
      <Route path="/store/register" element={<Navigate to="/register/user" replace />} />
      <Route path="/register" element={<UserRegistrationPage />} />
      <Route path="/register/user" element={<UserRegistrationPage />} />
      <Route path="/register/seller" element={<SellerRegistrationPage />} />
      <Route path="/register/service-provider" element={<SellerRegistrationPage sellerType="service" />} />
      <Route path="/register/delivery" element={<DeliveryRegistrationPage />} />

      <Route path="/dashboard" element={<DashboardPage />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/privacy-policy" element={<PrivacyPolicy />} />
      <Route path="/terms-conditions" element={<TermsAndConditions />} />
      <Route path="/refund-policy" element={<RefundPolicy />} />
      <Route path="/shopping-policy" element={<ShoppingPolicy />} />
      <Route path="/about-us" element={<AboutUsPage />} />
      <Route path="/contact-us" element={<ContactUsPage />} />
      <Route path="/countdown" element={<Countdown />} />
    </>
  );
}
