import "../styles/perf-checkout.css";
import { DeliveryEstimate } from "../components/DeliveryEstimate";
import { RewardEarnings } from "../components/RewardEarnings";
import { effectiveRewardPolicy, estimatedRewards, rupeesText } from "../lib/rewardEstimates";
import { getQuickAvailability, readQuickLocation, saveQuickLocation, syncQuickLocationToCommerce } from "../lib/quickAvailability";
import { readPreferredAddress, savePreferredAddress } from "../lib/savedAddressChoice";
import { categoryShopMode } from "../lib/shopDelivery";
import { fetchCatalog, findCatalogProduct, stageModeCartForCheckout, confirmStagedModeCart } from "../lib/guestCart";
import { modeCartPath, readModeCart, clearModeCart } from "../lib/modeCart";
import { OfflineShopCartPage } from "./OfflineShopCartPage";
import { shopModeFromSearch, type ShopMode } from "../lib/shopDelivery";
import type { CatalogCategory } from "../services/coreCommerceApi";
import "../styles/reward-earnings.css";
import {
  type ChangeEvent,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";

import {
  ApiRequestError,
  getCheckout,
} from "../lib/api";
import type {
  AddressFormValues,
  CheckoutPayload,
  SavedAddress,
} from "../types/commerce";

const EMPTY_ADDRESS: AddressFormValues = {
  recipient_name: "",
  phone: "",
  alternate_phone: "",
  address_line1: "",
  address_line2: "",
  landmark: "",
  city: "",
  state: "",
  postal_code: "",
  country: "India",
  address_type: "home",
  latitude: "",
  longitude: "",
  is_default: false,
};



type AddressMode = "existing" | "new";
type PaymentMethod =
  | "razorpay"
  | "cash_on_delivery";

type CouponAwareCheckoutPayload = CheckoutPayload & {
  coupon_enabled?: boolean;
  coupon_api_url?: string;
  active_coupon_count?: number;
};

type CheckoutTotalsWithDiscount =
  CheckoutPayload["totals"] & {
    discount?: number;
    delivery_distance_km?: number | null;
    delivery_base_fee?: number;
    delivery_distance_fee?: number;
    delivery_extra_distance_km?: number;
    delivery_charged_extra_km?: number;
    delivery_base_radius_km?: number;
    delivery_small_order_limit?: number;
    delivery_small_order_base_fee?: number;
    delivery_extra_per_km?: number;
  };

type AppliedCoupon = {
  id?: string;
  code: string;
  description?: string;
  discount_type?: "percentage" | "fixed" | string;
  discount_value?: number;
  discount_amount: number;
  minimum_order_amount?: number;
  maximum_discount_amount?: number;
  applicable_to?: string;
  valid_from?: string;
  valid_until?: string;
};

type CouponApiResponse = {
  success: boolean;
  message: string;
  code?: string;
  mode?: string;
  coupon: AppliedCoupon | null;
  totals: CheckoutTotalsWithDiscount;
  csrf_token: string;
};

type DeliveryQuoteResponse = {
  success: boolean;
  items?: CheckoutPayload["items"];
  mode?: string;
  coupon?: AppliedCoupon | null;
  totals: CheckoutTotalsWithDiscount;
  delivery_distance_km?: number | null;
  assigned_seller_count?: number;
  csrf_token?: string;
};

type CheckoutOrderRequest = {
  mode: string;
  address_mode: AddressMode;
  address_id?: string;
  payment_method: PaymentMethod;
  accept_fulfillment_terms: boolean;
  save_address?: boolean;
  recipient_name?: string;
  phone?: string;
  alternate_phone?: string;
  address_line1?: string;
  address_line2?: string;
  landmark?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  address_type?: string;
  latitude?: string;
  longitude?: string;
  is_default?: boolean;
  coupon_code: string;
  expected_total?: number;
  wallet_bonus_rupees?: string;
  wallet_cp_rupees?: string;
};

type CheckoutOrderResponse = {
  success: boolean;
  message?: string;
  order: {
    id: string;
    total?: number;
    discount?: number;
    coupon_code?: string;
  };
  payment_required: boolean;
  payment_api_url?: string;
  order_api_url?: string;
  csrf_token?: string;
};

type PendingOrderCouponResponse = {
  success: boolean;
  message?: string;
  coupon: AppliedCoupon | null;
  totals: CheckoutTotalsWithDiscount;
  payment_api_url?: string;
  csrf_token?: string;
};

type CheckoutErrorPayload = {
  success?: boolean;
  message?: string;
  code?: string;
  csrf_token?: string;
  login_url?: string;
  errors?: unknown[];
};

class CheckoutOrderRequestError extends Error {
  status: number;
  code: string;
  csrfToken: string;
  loginUrl: string;
  errors: string[];

  constructor(
    status: number,
    payload: CheckoutErrorPayload,
  ) {
    super(
      String(
        payload.message ||
          "Unable to place this order.",
      ),
    );
    this.name = "CheckoutOrderRequestError";
    this.status = status;
    this.code = String(payload.code || "");
    this.csrfToken = String(
      payload.csrf_token || "",
    );
    this.loginUrl = String(
      payload.login_url || "",
    );
    this.errors = Array.isArray(payload.errors)
      ? payload.errors.map(String)
      : [];
  }
}

type RazorpaySuccessResponse = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

type PaymentVerificationResponse = {
  success: boolean;
  message?: string;
  email_confirmation?: {
    status?: string;
    recipient?: string;
  };
  order_api_url?: string;
  csrf_token?: string;
};

type RazorpayPaymentConfiguration = {
  success: boolean;
  order: {
    id: string;
    order_number?: string;
  };
  razorpay: {
    key_id: string;
    order_id: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    prefill?: {
      name?: string;
      email?: string;
      contact?: string;
    };
  };
  csrf_token: string;
};

class RazorpayPaymentDismissedError extends Error {
  constructor() {
    super("Razorpay payment was closed before completion.");
    this.name = "RazorpayPaymentDismissedError";
  }
}

function money(
  symbol: string,
  value: number | undefined,
): string {
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

function validDeliveryCoordinates(latitude: unknown, longitude: unknown): boolean {
  if (latitude === null || longitude === null || latitude === undefined || longitude === undefined) return false;
  if (String(latitude).trim() === "" || String(longitude).trim() === "") return false;
  const lat = Number(latitude);
  const lng = Number(longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

function hasCoordinates(address: SavedAddress): boolean {
  return validDeliveryCoordinates(address.latitude, address.longitude);
}

interface CheckoutLocationSuggestion {
  latitude: number | string;
  longitude: number | string;
  name?: string;
  display_name?: string;
  maps_url?: string;
}

interface CheckoutLocationResult {
  success?: boolean;
  message?: string;
  suggestions?: CheckoutLocationSuggestion[];
  location?: CheckoutLocationSuggestion;
}

function checkoutMapUrl(latitude: number, longitude: number): string {
  return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
}

/**
 * Detect subscription checkout items without forcing a change to the shared
 * CheckoutPayload type. This supports the common subscription fields used by
 * commerce APIs while keeping normal one-time orders unaffected.
 */
function isSubscriptionCheckoutItem(
  item: unknown,
): boolean {
  if (!item || typeof item !== "object") {
    return false;
  }

  const value = item as Record<string, unknown>;

  if (
    value.is_subscription === true ||
    value.subscription === true
  ) {
    return true;
  }

  const textFields = [
    value.purchase_type,
    value.item_type,
    value.order_type,
    value.product_type,
    value.fulfillment_type,
    value.plan_type,
    value.subscription_type,
  ];

  if (
    textFields.some((field) =>
      String(field || "")
        .trim()
        .toLowerCase()
        .includes("subscription"),
    )
  ) {
    return true;
  }

  const subscriptionIdentifiers = [
    value.subscription_id,
    value.subscription_plan_id,
    value.plan_id,
    value.subscription_plan,
    value.subscription_frequency,
    value.subscription_duration,
  ];

  return subscriptionIdentifiers.some(
    (field) =>
      field !== undefined &&
      field !== null &&
      String(field).trim() !== "",
  );
}

function validateNewAddress(
  address: AddressFormValues,
  requireCoordinates = true,
): string[] {
  const errors: string[] = [];

  if (address.recipient_name.trim().length < 2) {
    errors.push(
      "Enter the recipient's full name.",
    );
  }

  if (address.phone.trim().length < 8) {
    errors.push(
      "Enter a valid contact number.",
    );
  }

  if (!address.address_line1.trim()) {
    errors.push(
      "House, flat, building, or street is required.",
    );
  }

  if (!address.city.trim()) {
    errors.push("City is required.");
  }

  if (!address.state.trim()) {
    errors.push("State is required.");
  }

  if (address.postal_code.trim().length < 4) {
    errors.push(
      "Enter a valid postal code.",
    );
  }

  const latitude = Number(address.latitude);
  const longitude = Number(address.longitude);

  if (requireCoordinates && (address.latitude.trim() === '' || !Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
    errors.push("Select a valid delivery latitude using GPS, place search, or a map link.");
  }
  if (requireCoordinates && (address.longitude.trim() === '' || !Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
    errors.push("Select a valid delivery longitude using GPS, place search, or a map link.");
  }

  return errors;
}

function getBrowserPosition(
  options: PositionOptions,
): Promise<GeolocationPosition> {
  return new Promise(
    (resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        reject,
        options,
      );
    },
  );
}

async function captureBrowserLocation(): Promise<GeolocationPosition> {
  try {
    return await getBrowserPosition({
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 0,
    });
  } catch {
    return getBrowserPosition({
      enableHighAccuracy: false,
      timeout: 12000,
      maximumAge: 60000,
    });
  }
}

const RAZORPAY_SCRIPT_URL =
  "https://checkout.razorpay.com/v1/checkout.js";

let razorpayScriptPromise: Promise<void> | null = null;

function loadRazorpayScript(): Promise<void> {
  if (window.Razorpay) {
    return Promise.resolve();
  }

  if (razorpayScriptPromise) {
    return razorpayScriptPromise;
  }

  razorpayScriptPromise = new Promise(
    (resolve, reject) => {
      const existingScript =
        document.querySelector<HTMLScriptElement>(
          `script[src="${RAZORPAY_SCRIPT_URL}"]`,
        );

      if (existingScript) {
        existingScript.addEventListener(
          "load",
          () => resolve(),
          { once: true },
        );
        existingScript.addEventListener(
          "error",
          () =>
            reject(
              new Error(
                "Unable to load Razorpay Checkout.",
              ),
            ),
          { once: true },
        );
        return;
      }

      const script =
        document.createElement("script");
      script.src = RAZORPAY_SCRIPT_URL;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () =>
        reject(
          new Error(
            "Unable to load Razorpay Checkout.",
          ),
        );
      document.head.appendChild(script);
    },
  );

  return razorpayScriptPromise;
}

async function parseJsonResponse<T>(
  response: Response,
): Promise<T> {
  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload &&
      typeof payload === "object" &&
      "message" in payload
        ? String(
            (payload as { message?: unknown })
              .message ||
              "Payment request failed.",
          )
        : "Payment request failed.";

    throw new Error(message);
  }

  return payload as T;
}

class CouponRequestError extends Error {
  payload: Partial<CouponApiResponse>;

  constructor(
    message: string,
    payload: Partial<CouponApiResponse> = {},
  ) {
    super(message);
    this.name = "CouponRequestError";
    this.payload = payload;
  }
}

async function updateCheckoutCoupon(
  couponApiUrl: string,
  mode: string,
  couponCode: string,
  csrfToken: string,
): Promise<CouponApiResponse> {
  const body = new URLSearchParams({
    mode,
    coupon_code: couponCode,
    csrf_token: csrfToken,
  });

  const response = await fetch(
    couponApiUrl || "/react/api/commerce/checkout/coupon",
    {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type":
          "application/x-www-form-urlencoded;charset=UTF-8",
        "X-CSRF-Token": csrfToken,
      },
      body: body.toString(),
    },
  );

  const payload = await response.json()
    .catch(() => ({})) as Partial<CouponApiResponse>;

  if (!response.ok || payload.success === false) {
    throw new CouponRequestError(
      String(
        payload.message ||
          "Unable to apply this coupon.",
      ),
      payload,
    );
  }

  if (!payload.totals) {
    throw new CouponRequestError(
      "The coupon response does not contain updated totals.",
      payload,
    );
  }

  return payload as CouponApiResponse;
}

function checkoutFormBody(
  values: Record<string, unknown>,
  csrfToken: string,
): URLSearchParams {
  const body = new URLSearchParams();

  Object.entries(values).forEach(
    ([key, value]) => {
      if (
        value === undefined ||
        value === null
      ) {
        return;
      }

      if (typeof value === "boolean") {
        body.set(key, value ? "true" : "false");
        return;
      }

      body.set(key, String(value));
    },
  );

  body.set("csrf_token", csrfToken);
  return body;
}

async function checkoutPost<T>(
  url: string,
  values: Record<string, unknown>,
  csrfToken: string,
  signal?: AbortSignal,
): Promise<T> {
  const body = checkoutFormBody(
    values,
    csrfToken,
  );

  const response = await fetch(url, {
    method: "POST",
    signal,
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type":
        "application/x-www-form-urlencoded;charset=UTF-8",
      "X-CSRF-Token": csrfToken,
    },
    body: body.toString(),
  });

  const payload = await response.json()
    .catch(() => ({})) as CheckoutErrorPayload;

  if (!response.ok || payload.success === false) {
    throw new CheckoutOrderRequestError(
      response.status,
      payload,
    );
  }

  return payload as unknown as T;
}

async function requestDeliveryQuote(
  values: Record<string, unknown>,
  csrfToken: string,
  signal?: AbortSignal,
): Promise<DeliveryQuoteResponse> {
  return checkoutPost<DeliveryQuoteResponse>(
    "/react/api/commerce/checkout/delivery-quote",
    values,
    csrfToken,
    signal,
  );
}

async function submitCheckoutOrder(
  order: CheckoutOrderRequest,
  csrfToken: string,
): Promise<CheckoutOrderResponse> {
  return checkoutPost<CheckoutOrderResponse>(
    "/react/api/commerce/checkout/place-order",
    order as unknown as Record<string, unknown>,
    csrfToken,
  );
}

async function applyCouponToPendingOrder(
  orderId: string,
  couponCode: string,
  csrfToken: string,
): Promise<PendingOrderCouponResponse> {
  return checkoutPost<PendingOrderCouponResponse>(
    `/react/api/commerce/orders/${encodeURIComponent(
      orderId,
    )}/coupon`,
    {
      coupon_code: couponCode,
    },
    csrfToken,
  );
}

async function getRazorpayConfiguration(
  paymentApiUrl: string,
): Promise<RazorpayPaymentConfiguration> {
  const response = await fetch(
    paymentApiUrl,
    {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    },
  );

  const payload =
    await parseJsonResponse<RazorpayPaymentConfiguration>(
      response,
    );

  if (
    !payload.razorpay?.key_id ||
    !payload.razorpay?.order_id ||
    Number(payload.razorpay?.amount || 0) <= 0
  ) {
    throw new Error(
      "Razorpay payment information is incomplete.",
    );
  }

  return payload;
}

function openRazorpayCheckout(
  configuration: RazorpayPaymentConfiguration,
): Promise<RazorpaySuccessResponse> {
  return new Promise(
    (resolve, reject) => {
      if (!window.Razorpay) {
        reject(
          new Error(
            "Razorpay Checkout is unavailable.",
          ),
        );
        return;
      }

      let completed = false;

      const instance = new window.Razorpay({
        key: configuration.razorpay.key_id,
        amount: Number(
          configuration.razorpay.amount,
        ),
        currency:
          configuration.razorpay.currency ||
          "INR",
        name:
          configuration.razorpay.name ||
          "CommerceHub",
        description:
          configuration.razorpay.description ||
          "Order payment",
        order_id:
          configuration.razorpay.order_id,
        prefill:
          configuration.razorpay.prefill,
        theme: {
          color: "#cf293d",
        },
        handler: (response) => {
          completed = true;
          resolve(response);
        },
        modal: {
          escape: true,
          backdropclose: false,
          ondismiss: () => {
            if (!completed) {
              reject(
                new RazorpayPaymentDismissedError(),
              );
            }
          },
        },
      });

      instance.on(
        "payment.failed",
        (response) => {
          const message =
            response.error?.description ||
            response.error?.reason ||
            "Razorpay payment failed.";

          reject(new Error(message));
        },
      );

      instance.open();
    },
  );
}

async function verifyRazorpayPayment(
  orderId: string,
  payment: RazorpaySuccessResponse,
  csrfToken: string,
): Promise<PaymentVerificationResponse> {
  const body = new URLSearchParams({
    csrf_token: csrfToken,
    razorpay_payment_id:
      payment.razorpay_payment_id,
    razorpay_order_id:
      payment.razorpay_order_id,
    razorpay_signature:
      payment.razorpay_signature,
  });

  const response = await fetch(
    `/react/api/commerce/orders/${encodeURIComponent(
      orderId,
    )}/razorpay/verify`,
    {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type":
          "application/x-www-form-urlencoded;charset=UTF-8",
        "X-CSRF-Token": csrfToken,
      },
      body: body.toString(),
    },
  );

  return parseJsonResponse<PaymentVerificationResponse>(
    response,
  );
}

async function recordRazorpayFailure(
  orderId: string,
  reason: string,
  csrfToken: string,
): Promise<void> {
  const body = new URLSearchParams({
    csrf_token: csrfToken,
    reason,
  });

  try {
    await fetch(
      `/react/api/commerce/orders/${encodeURIComponent(
        orderId,
      )}/razorpay/failed`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type":
            "application/x-www-form-urlencoded;charset=UTF-8",
          "X-CSRF-Token": csrfToken,
        },
        body: body.toString(),
      },
    );
  } catch {
    // Failure recording must not hide the original payment result.
  }
}

/** Share only requests currently in flight (including React StrictMode remounts).
 * Never cache checkout totals, permissions, CSRF tokens, or inventory after the
 * response: every new visit still gets fresh server-authoritative data.
 */
const checkoutInitialRequests = new Map<string, Promise<CouponAwareCheckoutPayload>>();
function checkoutInitialRequest(mode: "cart" | "buy_now", deliveryMode: ShopMode, storefront: boolean): Promise<CouponAwareCheckoutPayload> {
  const key = `${mode}:${deliveryMode}:${storefront ? "store" : "legacy"}`;
  const active = checkoutInitialRequests.get(key);
  if (active) return active;
  const task = (async () => {
    // Only the selected delivery cart is staged in the legacy commerce backend.
    // Other carts stay persisted independently and are not included in this order.
    if (mode === "cart" && storefront) await stageModeCartForCheckout(deliveryMode);
    const payload = (await getCheckout(mode)) as CouponAwareCheckoutPayload;
    if (mode === "cart" && storefront) {
      const expected = new Map(readModeCart(deliveryMode, payload.user?.id).map(x => [x.itemId, x.quantity]));
      if (!expected.size || payload.items.length !== expected.size ||
          payload.items.some(line => expected.get(line.item_id) !== Number(line.quantity))) {
        throw new Error("Checkout contains items from a different delivery cart. Return to your selected cart and retry.");
      }
    }
    return payload;
  })();
  checkoutInitialRequests.set(key, task);
  void task.finally(() => {
    if (checkoutInitialRequests.get(key) === task) checkoutInitialRequests.delete(key);
  }).catch(() => {});
  return task;
}

function StandardCheckoutPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const deliveryCartMode = shopModeFromSearch(location.search, "general");
  const storefrontCheckout = location.pathname.startsWith("/store/checkout");

  const requestedMode =
    searchParams.get("mode") === "buy_now"
      ? "buy_now"
      : "cart";

  const [quoteRevision, setQuoteRevision] = useState(0);
  const [quotedItems, setQuotedItems] = useState<CheckoutPayload["items"] | null>(null);
  const [checkout, setCheckout] =
    useState<CouponAwareCheckoutPayload | null>(null);
  const [rewardCategories, setRewardCategories] = useState<CatalogCategory[]>([]);
  useEffect(() => { let live = true; void fetchCatalog().then(data => { if (live) setRewardCategories(data); }).catch(() => {}); return () => { live = false; }; }, []);

  const needsQuickLocation = useMemo(() => Boolean(checkout?.items?.some(line => {
    const match = findCatalogProduct(rewardCategories, line.item_id);
    return match ? categoryShopMode(match.category, rewardCategories) === "quick"
      : String((line as unknown as Record<string, unknown>).delivery_type || "") === "instant_delivery";
  })), [checkout?.items, rewardCategories]);

  // Cache the full reward calculation once per checkout/catalogue update.
  // Wallet typing and address changes should only look up a policy, not scan
  // every category and variant for every cart line on every keystroke.
  const rewardPoliciesByItem = useMemo(() => {
    const lookup = new Map<string, ReturnType<typeof effectiveRewardPolicy>>();
    for (const line of checkout?.items || []) {
      const catalogMatch = findCatalogProduct(rewardCategories, line.item_id);
      const productRewards = {...catalogMatch?.item};
      for (const key of ["bonus_eligible", "bonus_commission_percent", "bonus_fixed_rupees", "cp_points"] as const) {
        const source = line as unknown as Record<string, unknown>;
        if (source[key] !== undefined && source[key] !== null) {
          (productRewards as Record<string, unknown>)[key] = source[key];
        }
      }
      lookup.set(line.item_id, effectiveRewardPolicy(catalogMatch?.category, productRewards));
    }
    return lookup;
  }, [checkout?.items, rewardCategories]);
  const rewardPolicyForLine = (line: NonNullable<typeof checkout>["items"][number]) =>
    rewardPoliciesByItem.get(line.item_id)!;



  const [addressMode, setAddressMode] =
    useState<AddressMode>("existing");

  const [
    selectedAddressId,
    setSelectedAddressId,
  ] = useState("");

  const [quickAddressPending, setQuickAddressPending] = useState(false);

  const [newAddress, setNewAddress] =
    useState<AddressFormValues>(
      EMPTY_ADDRESS,
    );

  const [saveAddress, setSaveAddress] =
    useState(true);

  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("razorpay");

  const [couponCode, setCouponCode] =
    useState("");
  const [walletBonus,setWalletBonus]=useState('0');
  const [walletCP,setWalletCP]=useState('0');
  const [walletBalance,setWalletBalance]=useState<{bonus_paise:number;cp_redeemable_paise:number}|null>(null);
  const [walletCheckoutEnabled,setWalletCheckoutEnabled]=useState(false);
  // Wallet information can arrive after the core checkout. Do not compete
  // with the initial /checkout query for PostgreSQL connections / workers.
  useEffect(() => {
    if (!checkout?.user?.id) return;
    const controller = new AbortController();
    void fetch('/react/api/customer/wallet', {credentials:'include',signal:controller.signal})
      .then(async r => r.ok ? r.json() : null)
      .then(p => {if(!controller.signal.aborted && p?.success) {
        setWalletBalance(p.balances);
        setWalletCheckoutEnabled(Boolean(p.rules?.checkout_enabled));
      }})
      .catch(() => {});
    return () => controller.abort();
  }, [checkout?.user?.id]);


  const [appliedCoupon, setAppliedCoupon] =
    useState<AppliedCoupon | null>(null);

  const [couponTotals, setCouponTotals] =
    useState<CheckoutTotalsWithDiscount | null>(null);

  const [
    deliveryQuoteTotals,
    setDeliveryQuoteTotals,
  ] = useState<CheckoutTotalsWithDiscount | null>(null);

  const [
    deliveryQuoteLoading,
    setDeliveryQuoteLoading,
  ] = useState(false);

  const [
    deliveryQuoteMessage,
    setDeliveryQuoteMessage,
  ] = useState("");

  const [applyingCoupon, setApplyingCoupon] =
    useState(false);

  const [couponMessage, setCouponMessage] =
    useState("");

  const [couponMessageType, setCouponMessageType] =
    useState<"" | "success" | "error">("");

  const [acceptedTerms, setAcceptedTerms] =
    useState(false);

  const [loading, setLoading] =
    useState(true);

  const [placingOrder, setPlacingOrder] =
    useState(false);

  const [capturingLocation, setCapturingLocation] =
    useState(false);

  const [pageError, setPageError] =
    useState("");

  const [validationErrors, setValidationErrors] =
    useState<string[]>([]);

  const [locationStatus, setLocationStatus] =
    useState("");

  const [
    locationStatusType,
    setLocationStatusType,
  ] = useState<
    "" | "success" | "error"
  >("");

  // Uses the same location-suggestion and map-link parsing endpoints as
  // delivery-person registration. No new backend API is required.
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeSuggestions, setPlaceSuggestions] = useState<CheckoutLocationSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [parsingPlace, setParsingPlace] = useState(false);
  const [selectedPlaceName, setSelectedPlaceName] = useState("");
  const [placeResultsOpen, setPlaceResultsOpen] = useState(false);

  useEffect(() => {
    if (addressMode !== "new") return;
    const query = placeQuery.trim();
    if (selectedPlaceName && query === selectedPlaceName.trim()) {
      setPlaceSuggestions([]);
      return;
    }
    setPlaceSuggestions([]);
    if (query.length < 3 || /^https?:\/\//i.test(query) || /@-?\d+\.\d+,/i.test(query)) {
      setSearchingPlaces(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setSearchingPlaces(true);
      try {
        const response = await fetch(
          `/react/api/delivery-location/suggest?q=${encodeURIComponent(query)}`,
          { credentials: "include", signal: controller.signal, headers: { Accept: "application/json" } },
        );
        const result = (await response.json().catch(() => ({}))) as CheckoutLocationResult;
        if (!response.ok || result.success === false) throw new Error(result.message || "Location search is unavailable.");
        if (!controller.signal.aborted) {
          setPlaceSuggestions(result.suggestions || []);
          setPlaceResultsOpen(true);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLocationStatus(error instanceof Error ? error.message : "Location search is unavailable. Use GPS or a map link.");
          setLocationStatusType("error");
        }
      } finally {
        if (!controller.signal.aborted) setSearchingPlaces(false);
      }
    }, 450);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [addressMode, placeQuery, selectedPlaceName]);

  const csrfTokenRef = useRef("");

  const hasSubscriptionItems = useMemo(
    () =>
      Boolean(
        checkout?.items.some(
          isSubscriptionCheckoutItem,
        ),
      ),
    [checkout?.items],
  );

  const handleApiError = useCallback(
    (error: unknown) => {
      if (
        error instanceof ApiRequestError ||
        error instanceof CheckoutOrderRequestError
      ) {
        if (
          error.status === 401 ||
          error.code === "AUTH_REQUIRED"
        ) {
          const next = encodeURIComponent(
            `${location.pathname}${location.search}`,
          );

          navigate(
            `${error.loginUrl || "/react/login"}?next=${next}`,
            {
              replace: true,
            },
          );

          return;
        }

        if (
          error.code === "CHECKOUT_EMPTY"
        ) {
          navigate(storefrontCheckout ? modeCartPath(deliveryCartMode) : "/cart", {
            replace: true,
          });
          return;
        }

        if (error.csrfToken) {
          csrfTokenRef.current =
            error.csrfToken;
        }

        if (error.code === "PRICE_CHANGED") {
          setQuotedItems(null);
          setDeliveryQuoteTotals(null);
          setQuoteRevision(value=>value+1);
        }
        if (error.errors.length) {
          setValidationErrors(
            error.errors,
          );
        }

        setPageError(error.message);
        return;
      }

      setPageError(
        error instanceof Error
          ? error.message
          : "Unable to complete checkout.",
      );
    },
    [
      location.pathname,
      location.search,
      navigate,
    ],
  );

  const applyCheckout = useCallback(
    (payload: CouponAwareCheckoutPayload) => {
      setCheckout(payload);
      setQuotedItems(null);
      setQuoteRevision(value=>value+1);
      setDeliveryQuoteTotals(null);
      setDeliveryQuoteMessage("");
      csrfTokenRef.current =
        payload.csrf_token;

      const quickCart = String(payload.mode || "").toLowerCase() === "quick" ||
        payload.items?.some(line => String((line as unknown as Record<string, unknown>).delivery_type || "").toLowerCase() === "instant_delivery");
      const preferredAddress =
        (quickCart ? payload.addresses.find(a => a.id === readPreferredAddress("quick") && hasCoordinates(a)) : undefined) ||
        payload.addresses.find(
          (address) =>
            address.is_default &&
            hasCoordinates(address),
        ) ||
        payload.addresses.find(
          hasCoordinates,
        ) ||
        payload.addresses[0];

      if (preferredAddress) {
        setSelectedAddressId(
          preferredAddress.id,
        );
        setAddressMode("existing");
      } else {
        setAddressMode("new");
      }

      setNewAddress((current) => ({
        ...current,
        recipient_name:
          current.recipient_name ||
          payload.user.full_name ||
          "",
      }));

      const payloadHasSubscription =
        payload.items.some(
          isSubscriptionCheckoutItem,
        );

      // Subscription orders must always use online payment.
      if (payloadHasSubscription) {
        setPaymentMethod("razorpay");
      } else if (
        payload.razorpay_payment_enabled
      ) {
        setPaymentMethod("razorpay");
      } else if (
        payload.cash_on_delivery_enabled
      ) {
        setPaymentMethod(
          "cash_on_delivery",
        );
      }
    },
    [],
  );

  const loadCheckout = useCallback(
    async () => {
      setLoading(true);
      setPageError("");
      setCouponCode("");
      setAppliedCoupon(null);
      setCouponTotals(null);
      setDeliveryQuoteTotals(null);
      setDeliveryQuoteMessage("");
      setCouponMessage("");
      setCouponMessageType("");

      try {
        // The backend's checkout endpoint validates the JWT and customer role.
        // Anonymous cart merge (only when necessary) performs its own auth check.
        const payload = await checkoutInitialRequest(requestedMode, deliveryCartMode, storefrontCheckout);
        if (payload.authenticated === false || !payload.user?.id) {
          navigate(`/react/login?next=${encodeURIComponent(location.pathname + location.search)}`, {replace: true});
          return;
        }
        applyCheckout(payload);
      } catch (error) {
        handleApiError(error);
      } finally {
        setLoading(false);
      }
    },
    [
      applyCheckout,
      handleApiError,
      requestedMode,
      deliveryCartMode,
      storefrontCheckout,
      navigate,
    ],
  );

  useEffect(() => {
    // No artificial route-load timer; render as soon as the authenticated
    // checkout payload arrives. In-flight requests are deduplicated above.
    void loadCheckout();
  }, [loadCheckout]);

  useEffect(() => {
    if (
      hasSubscriptionItems &&
      paymentMethod !== "razorpay"
    ) {
      setPaymentMethod("razorpay");
    }
  }, [
    hasSubscriptionItems,
    paymentMethod,
  ]);

  // Changing the Quick Buy delivery address after items were added must not
  // silently move the order to an unverified seller. Recheck stock for the new
  // GPS point before updating the cart's saved Quick delivery area.
  async function chooseCheckoutSavedAddress(address: SavedAddress) {
    if (!hasCoordinates(address)) {
      setPageError("This saved address has no GPS pin. Edit it before delivery.");
      return;
    }
    if (!needsQuickLocation) {
      setSelectedAddressId(address.id);
      setPageError("");
      return;
    }
    if (quickAddressPending) return;
    setQuickAddressPending(true);
    setPageError("");
    try {
      const point = { latitude: Number(address.latitude), longitude: Number(address.longitude), source: "manual" as const };
      const live = await getQuickAvailability(point);
      const quickItems = (checkout?.items || []).filter(line => {
        const matched = findCatalogProduct(rewardCategories, line.item_id);
        return matched ? categoryShopMode(matched.category, rewardCategories) === "quick"
          : String((line as unknown as Record<string, unknown>).delivery_type || "") === "instant_delivery";
      });
      for (const line of quickItems) {
        const inArea = live.items[line.item_id];
        if (!inArea?.is_available || Number(inArea.available_quantity || 0) < Number(line.quantity || 0)) {
          throw new Error("This address uses a different Quick shop without enough stock for your cart. Return to Quick Commerce to update the items or select another saved address.");
        }
      }
      const previous = readQuickLocation();
      saveQuickLocation(point.latitude, point.longitude, "manual");
      try {
        await syncQuickLocationToCommerce();
      } catch (e) {
        if (previous) saveQuickLocation(previous.latitude, previous.longitude, previous.source);
        throw e;
      }
      setSelectedAddressId(address.id);
      savePreferredAddress("quick", address.id);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to verify Quick Commerce stock at this saved address.");
    } finally {
      setQuickAddressPending(false);
    }
  }

  const selectedAddress = useMemo(
    () =>
      checkout?.addresses.find(
        (address) =>
          address.id ===
          selectedAddressId,
      ) || null,
    [
      checkout?.addresses,
      selectedAddressId,
    ],
  );

  // Catalogue metadata can arrive after checkout; apply the Quick Buy address
  // chosen on the product listing once its delivery mode becomes known.
  useEffect(() => {
    if (!needsQuickLocation || !checkout?.addresses.length) return;
    const preferredId = readPreferredAddress("quick");
    if (!preferredId) return;
    const owned = checkout.addresses.find(a => a.id === preferredId && hasCoordinates(a));
    if (owned) setSelectedAddressId(current => current === owned.id ? current : owned.id);
  }, [needsQuickLocation, checkout?.addresses]);

  useEffect(() => {
    if (!checkout) {
      return;
    }

    const csrfToken = csrfTokenRef.current;
    if (!csrfToken) {
      return;
    }

    let quoteValues: Record<string, unknown> | null = null;

    if (
      addressMode === "existing" &&
      selectedAddress &&
      hasCoordinates(selectedAddress)
    ) {
      quoteValues = {
        mode: checkout.mode,
        address_mode: "existing",
        address_id: selectedAddress.id,
        coupon_code: appliedCoupon?.code || "",
      };
    } else if (addressMode === "new") {
      const latitude = Number(newAddress.latitude);
      const longitude = Number(newAddress.longitude);

      if (
        validDeliveryCoordinates(latitude, longitude) &&
        newAddress.latitude.trim() !== "" && newAddress.longitude.trim() !== ""
      ) {
        quoteValues = {
          mode: checkout.mode,
          address_mode: "new",
          latitude: newAddress.latitude,
          longitude: newAddress.longitude,
          coupon_code: appliedCoupon?.code || "",
        };
      }
    }

    if (!quoteValues) {
      setQuotedItems(null);
      setDeliveryQuoteTotals(null);
      setDeliveryQuoteLoading(false);
      setDeliveryQuoteMessage(
        addressMode === "new"
          ? "Select delivery coordinates to calculate the delivery charge."
          : addressMode === "existing" && selectedAddress && !hasCoordinates(selectedAddress)
            ? "Saved address has no valid GPS location. Edit its location or add a new address."
            : "",
      );
      return;
    }

    let cancelled = false;
    setQuotedItems(null);
    setDeliveryQuoteTotals(null);
    setDeliveryQuoteLoading(true);
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setDeliveryQuoteLoading(true);
      setDeliveryQuoteMessage("");

      void requestDeliveryQuote(
        quoteValues as Record<string, unknown>,
        csrfToken,
        controller.signal,
      )
        .then((result) => {
          if (cancelled) {
            return;
          }

          if (result.csrf_token) {
            csrfTokenRef.current = result.csrf_token;
          }

          setQuotedItems(result.items || null);
          setDeliveryQuoteTotals(result.totals);
          setDeliveryQuoteMessage("");
        })
        .catch((error) => {
          if (cancelled) {
            return;
          }

          setDeliveryQuoteTotals(null);
          setDeliveryQuoteMessage(
            error instanceof Error
              ? error.message
              : "Unable to calculate the delivery charge for this address.",
          );
        })
        .finally(() => {
          if (!cancelled) {
            setDeliveryQuoteLoading(false);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    addressMode,
    quoteRevision,
    appliedCoupon?.code,
    checkout?.mode,
    couponTotals,
    newAddress.latitude,
    newAddress.longitude,
    selectedAddress?.id,
    selectedAddress?.latitude,
    selectedAddress?.longitude,
  ]);

  function updateNewAddress(
    event:
      | ChangeEvent<HTMLInputElement>
      | ChangeEvent<HTMLSelectElement>,
  ) {
    const { name } = event.target;

    const value =
      event.target instanceof
        HTMLInputElement &&
      event.target.type === "checkbox"
        ? event.target.checked
        : event.target.value;

    setNewAddress((current) => ({
      ...current,
      [name]: value,
    }));

    if (name === "latitude" || name === "longitude") {
      setSelectedPlaceName("Manually entered coordinates");
      setLocationStatus("");
      setLocationStatusType("");
    }
    setValidationErrors([]);
    setPageError("");
  }

  function chooseLocation(place: CheckoutLocationSuggestion, description?: string) {
    if (!validDeliveryCoordinates(place.latitude, place.longitude)) {
      setLocationStatus("This location has invalid coordinates. Choose another result.");
      setLocationStatusType("error");
      return;
    }
    const latitude = Number(place.latitude);
    const longitude = Number(place.longitude);
    const name = description || place.display_name || place.name || "Selected delivery location";
    setNewAddress(current => ({
      ...current,
      latitude: latitude.toFixed(7),
      longitude: longitude.toFixed(7),
    }));
    setSelectedPlaceName(name);
    setPlaceQuery(name);
    setPlaceSuggestions([]);
    setPlaceResultsOpen(false);
    setLocationStatus("Delivery location selected. Confirm the written address matches this map pin.");
    setLocationStatusType("success");
    setPageError("");
    setValidationErrors([]);
  }

  function findTypedAddress() {
    const fullAddress = [
      newAddress.address_line1,
      newAddress.address_line2,
      newAddress.landmark,
      newAddress.city,
      newAddress.state,
      newAddress.postal_code,
      newAddress.country,
    ].map(part => part.trim()).filter(Boolean).join(", ");
    if (fullAddress.length < 3) {
      setLocationStatus("Enter your delivery address first, or search for a location by area and landmark.");
      setLocationStatusType("error");
      return;
    }
    setPlaceQuery(fullAddress);
    setPlaceResultsOpen(true);
    setLocationStatus("Choose the correct place from the search results to set the GPS pin.");
    setLocationStatusType("");
  }

  async function parseMapLocation() {
    const input = placeQuery.trim();
    if (!input) {
      setLocationStatus("Paste a maps URL or coordinates in the location search box.");
      setLocationStatusType("error");
      return;
    }
    setParsingPlace(true);
    try {
      const response = await fetch(
        `/react/api/delivery-location/parse?value=${encodeURIComponent(input)}`,
        { credentials: "include", headers: { Accept: "application/json" } },
      );
      const result = (await response.json().catch(() => ({}))) as CheckoutLocationResult;
      if (!response.ok || !result.location) throw new Error(result.message || "No GPS coordinates found. Paste a maps link containing the location pin.");
      chooseLocation(result.location, result.location.name || "Location from map link");
    } catch (error) {
      setLocationStatus(error instanceof Error ? error.message : "Unable to read the map pin.");
      setLocationStatusType("error");
    } finally {
      setParsingPlace(false);
    }
  }

  async function captureLocation() {
    if (!navigator.geolocation) {
      setLocationStatus(
        "Location is not supported by this browser.",
      );
      setLocationStatusType("error");
      return;
    }

    const secureContext =
      window.location.protocol ===
        "https:" ||
      window.location.hostname ===
        "localhost" ||
      window.location.hostname ===
        "127.0.0.1";

    if (!secureContext) {
      setLocationStatus(
        "Location access requires HTTPS or localhost.",
      );
      setLocationStatusType("error");
      return;
    }

    setCapturingLocation(true);
    setLocationStatus(
      "Getting current location…",
    );
    setLocationStatusType("");

    try {
      const position =
        await captureBrowserLocation();

      chooseLocation({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      }, "Current GPS location");
      setLocationStatus(
        `GPS pin captured (approximately ${Math.round(position.coords.accuracy || 0)} m accuracy). Confirm the written delivery address matches this pin.`,
      );
      setLocationStatusType("success");
    } catch {
      setLocationStatus(
        "Unable to capture GPS. Search your address, paste a map pin, or enter coordinates manually.",
      );
      setLocationStatusType("error");
    } finally {
      setCapturingLocation(false);
    }
  }

  async function handleCouponAction(
    removeCoupon = false,
  ) {
    if (!checkout || applyingCoupon || placingOrder) {
      return;
    }

    const requestedCode = removeCoupon
      ? ""
      : couponCode.trim().toUpperCase();

    if (!removeCoupon && !requestedCode) {
      setCouponMessage("Enter a coupon code.");
      setCouponMessageType("error");
      return;
    }

    setApplyingCoupon(true);
    setCouponMessage("");
    setCouponMessageType("");
    setPageError("");

    try {
      let csrfToken = csrfTokenRef.current;

      if (!csrfToken) {
        const fresh = await getCheckout(requestedMode);
        applyCheckout(fresh);
        csrfToken = fresh.csrf_token;
      }

      let result: CouponApiResponse;

      try {
        result = await updateCheckoutCoupon(
          checkout.coupon_api_url ||
            "/react/api/commerce/checkout/coupon",
          checkout.mode,
          requestedCode,
          csrfToken,
        );
      } catch (error) {
        if (
          error instanceof CouponRequestError &&
          error.payload.code === "CSRF_FAILED"
        ) {
          const fresh = await getCheckout(requestedMode);
          applyCheckout(fresh);
          csrfTokenRef.current = fresh.csrf_token;

          result = await updateCheckoutCoupon(
            checkout.coupon_api_url ||
              "/react/api/commerce/checkout/coupon",
            checkout.mode,
            requestedCode,
            fresh.csrf_token,
          );
        } else {
          throw error;
        }
      }

      if (result.csrf_token) {
        csrfTokenRef.current = result.csrf_token;
      }

      setCouponTotals(result.totals);
      setDeliveryQuoteTotals(null);
      setAppliedCoupon(result.coupon);
      setCouponCode(result.coupon?.code || "");
      setCouponMessage(
        result.message ||
          (removeCoupon
            ? "Coupon removed."
            : "Coupon applied successfully."),
      );
      setCouponMessageType("success");
    } catch (error) {
      if (error instanceof CouponRequestError) {
        if (error.payload.csrf_token) {
          csrfTokenRef.current =
            error.payload.csrf_token;
        }

        if (error.payload.totals) {
          setCouponTotals(error.payload.totals);
        }

        setDeliveryQuoteTotals(null);
        setAppliedCoupon(null);
        setCouponMessage(error.message);
        setCouponMessageType("error");
      } else {
        setCouponMessage(
          error instanceof Error
            ? error.message
            : "Unable to apply this coupon.",
        );
        setCouponMessageType("error");
      }
    } finally {
      setApplyingCoupon(false);
    }
  }

  function validateCheckout(): string[] {
    const errors: string[] = [];
    if (deliveryQuoteLoading || !deliveryQuoteTotals) errors.push("Wait for the live price and delivery quote, or reselect your address to retry.");
    if (quickAddressPending) errors.push("Complete the saved address stock check before placing this order.");
    // The Quick Buy product grid is location-scoped. Prevent placing an order
    // to a different address without first rechecking nearby seller inventory.
    if (needsQuickLocation) {
      const selected = readQuickLocation();
      const deliveryCoords = addressMode === 'existing' ? selectedAddress : newAddress;
      const lat = Number(deliveryCoords?.latitude), lng = Number(deliveryCoords?.longitude);
      if (!selected) errors.push('Choose your Quick Commerce location and confirm nearby stock before checking out.');
      else if (Number.isFinite(lat) && Number.isFinite(lng) &&
          (Math.abs(lat - selected.latitude) > 0.001 || Math.abs(lng - selected.longitude) > 0.001))
        errors.push('Your delivery address differs from the Quick Commerce location. Return to Quick Commerce, choose this location and check nearby stock again.');
    }


    if (
      addressMode === "existing"
    ) {
      if (!selectedAddress) {
        errors.push(
          "Select a saved delivery address.",
        );
      } else if (
        !hasCoordinates(
          selectedAddress,
        )
      ) {
        errors.push(
          "The saved address has no valid GPS coordinates. Edit its location or add a new address.",
        );
      }
    } else {
      errors.push(
        ...validateNewAddress(
          newAddress, true,
        ),
      );
    }

    if (walletCheckoutEnabled && walletBalance && checkout) {
      const currentTotal = Number((deliveryQuoteTotals || couponTotals || checkout.totals).total || 0);
      const eligibleItemsTotal = checkout.items.reduce((sum, line) =>
        sum + (rewardPolicyForLine(line).bonusEligible ? Math.max(0, Number(line.subtotal) || 0) : 0), 0);
      const bonusSpend = Number(walletBonus || 0);
      const cpSpend = Number(walletCP || 0);
      if (!Number.isFinite(bonusSpend) || !Number.isFinite(cpSpend) || bonusSpend < 0 || cpSpend < 0) {
        errors.push('Enter non-negative wallet amounts.');
      } else {
        if (bonusSpend > walletBalance.bonus_paise / 100 + 0.001 || bonusSpend > eligibleItemsTotal + 0.001) {
          errors.push('Bonus Wallet can only cover bonus-eligible items within your available balance.');
        }
        if (cpSpend > walletBalance.cp_redeemable_paise / 100 + 0.001) {
          errors.push('Your CP Wallet amount exceeds the available redeemable balance.');
        }
        if (bonusSpend + cpSpend > Math.max(0, currentTotal - 1) + 0.001) {
          errors.push('At least ₹1 must remain payable; reduce wallet amounts.');
        }
      }
    }

    if (!acceptedTerms) {
      errors.push(
        "Accept the delivery and payment terms.",
      );
    }

    if (
      hasSubscriptionItems &&
      paymentMethod === "cash_on_delivery"
    ) {
      errors.push(
        "Cash on Delivery is not available for subscription orders. Please pay online with Razorpay.",
      );
    }

    if (
      paymentMethod === "razorpay" &&
      !checkout
        ?.razorpay_payment_enabled
    ) {
      errors.push(
        hasSubscriptionItems
          ? "Online payment is required for subscription orders, but Razorpay is currently unavailable."
          : "Razorpay is currently unavailable.",
      );
    }

    if (
      paymentMethod ===
        "cash_on_delivery" &&
      !checkout
        ?.cash_on_delivery_enabled
    ) {
      errors.push(
        "Cash on Delivery is currently unavailable.",
      );
    }

    return errors;
  }

  async function submitWithCsrf(
    csrfToken: string,
  ) {
    if (!checkout) {
      throw new Error(
        "Checkout data is unavailable.",
      );
    }

    // Final client-side safety: subscription orders can never be submitted as COD.
    const effectivePaymentMethod: PaymentMethod =
      hasSubscriptionItems
        ? "razorpay"
        : paymentMethod;

    if (
      hasSubscriptionItems &&
      !checkout.razorpay_payment_enabled
    ) {
      throw new Error(
        "Online payment is required for subscription orders, but Razorpay is currently unavailable.",
      );
    }

    const orderPayload: CheckoutOrderRequest = {
      mode: checkout.mode,
      address_mode: addressMode,
      address_id:
        addressMode === "existing"
          ? selectedAddressId
          : undefined,
      payment_method:
        effectivePaymentMethod,
      accept_fulfillment_terms:
        acceptedTerms,
      save_address:
        addressMode === "new"
          ? saveAddress
          : undefined,
      ...(addressMode === "new"
        ? {
            recipient_name:
              newAddress.recipient_name,
            phone:
              newAddress.phone,
            alternate_phone:
              newAddress.alternate_phone,
            address_line1:
              newAddress.address_line1,
            address_line2:
              newAddress.address_line2,
            landmark:
              newAddress.landmark,
            city: newAddress.city,
            state: newAddress.state,
            postal_code:
              newAddress.postal_code,
            country:
              newAddress.country,
            address_type:
              newAddress.address_type,
            latitude:
              newAddress.latitude,
            longitude:
              newAddress.longitude,
            is_default:
              newAddress.is_default,
          }
        : {}),
      coupon_code: appliedCoupon?.code || "",
      expected_total: deliveryQuoteTotals?.total,
      wallet_bonus_rupees: walletCheckoutEnabled?walletBonus:"0",
      wallet_cp_rupees: walletCheckoutEnabled?walletCP:"0",
    };

    return submitCheckoutOrder(
      orderPayload,
      csrfToken,
    );
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const errors =
      validateCheckout();

    if (errors.length) {
      setValidationErrors(errors);
      setPageError(
        "Correct the checkout details.",
      );
      return;
    }

    setPlacingOrder(true);
    setPageError("");
    setValidationErrors([]);

    try {
      if (requestedMode === "cart" && storefrontCheckout) await confirmStagedModeCart(deliveryCartMode);
      let csrfToken =
        csrfTokenRef.current;

      if (!csrfToken) {
        const fresh =
          await getCheckout(
            requestedMode,
          );

        applyCheckout(fresh);
        csrfToken =
          fresh.csrf_token;
      }

      let result;

      try {
        result =
          await submitWithCsrf(
            csrfToken,
          );
      } catch (error) {
        if (
          (error instanceof ApiRequestError ||
            error instanceof CheckoutOrderRequestError) &&
          error.code === "CSRF_FAILED"
        ) {
          const fresh =
            await getCheckout(
              requestedMode,
            );

          csrfTokenRef.current =
            fresh.csrf_token;

          result =
            await submitWithCsrf(
              fresh.csrf_token,
            );
        } else {
          throw error;
        }
      }

      // An order was created by the backend. Clear only this delivery cart;
      // payment may still be pending, but other carts remain untouched.
      if (requestedMode === "cart" && storefrontCheckout) clearModeCart(deliveryCartMode, checkout?.user?.id);
      window.dispatchEvent(
        new Event("cart-updated"),
      );

      if (
        result.payment_required
      ) {
        const orderId = String(
          result.order.id,
        );

        let paymentApiUrl =
          result.payment_api_url ||
          `/react/api/commerce/orders/${encodeURIComponent(
            orderId,
          )}/payment`;

        let paymentCsrfToken =
          result.csrf_token ||
          csrfTokenRef.current ||
          csrfToken;

        let expectedPaymentTotal = Number(
          (
            deliveryQuoteTotals || couponTotals ||
            checkout?.totals || { total: 0 }
          ).total || 0,
        );

        const placedOrderTotal = Number(
          result.order.total,
        );

        const placedWithoutDisplayedDiscount =
          Boolean(appliedCoupon?.code) &&
          (
            !Number.isFinite(placedOrderTotal) ||
            Math.abs(
              placedOrderTotal -
                expectedPaymentTotal,
            ) > 0.009
          );

        if (placedWithoutDisplayedDiscount) {
          if (!paymentCsrfToken) {
            throw new Error(
              "The payment security token is missing. Refresh and try again.",
            );
          }

          const repriced =
            await applyCouponToPendingOrder(
              orderId,
              appliedCoupon?.code || "",
              paymentCsrfToken,
            );

          if (repriced.csrf_token) {
            csrfTokenRef.current =
              repriced.csrf_token;
            paymentCsrfToken =
              repriced.csrf_token;
          }

          if (repriced.payment_api_url) {
            paymentApiUrl =
              repriced.payment_api_url;
          }

          if (repriced.totals) {
            setCouponTotals(repriced.totals);
            expectedPaymentTotal = Number(
              repriced.totals.total || 0,
            );
          }

          if (repriced.coupon) {
            setAppliedCoupon(repriced.coupon);
          }
        } else if (
          Number.isFinite(placedOrderTotal)
        ) {
          expectedPaymentTotal =
            placedOrderTotal;
        }

        await loadRazorpayScript();

        const paymentConfiguration =
          await getRazorpayConfiguration(
            paymentApiUrl,
          );

        paymentCsrfToken =
          paymentConfiguration.csrf_token ||
          paymentCsrfToken ||
          csrfTokenRef.current;

        if (!paymentCsrfToken) {
          throw new Error(
            "The payment security token is missing. Refresh and try again.",
          );
        }

        const razorpayAmountSubunits =
          Math.round(
            Number(
              paymentConfiguration.razorpay.amount ||
                0,
            ),
          );

        const expectedAmountSubunits =
          Math.round(
            expectedPaymentTotal * 100,
          );

        if (
          Boolean(appliedCoupon?.code) &&
          razorpayAmountSubunits !==
            expectedAmountSubunits
        ) {
          throw new Error(
            `Payment amount mismatch. Coupon total is ${money(
              checkout?.currency_symbol || "₹",
              expectedPaymentTotal,
            )}, but Razorpay received ${money(
              checkout?.currency_symbol || "₹",
              razorpayAmountSubunits / 100,
            )}. Payment was stopped; please retry.`,
          );
        }

        try {
          const razorpayResponse =
            await openRazorpayCheckout(
              paymentConfiguration,
            );

          const verification =
            await verifyRazorpayPayment(
              orderId,
              razorpayResponse,
              paymentCsrfToken,
            );

          const successQuery =
            new URLSearchParams({
              payment: "success",
            });

          if (
            verification.email_confirmation
              ?.status
          ) {
            successQuery.set(
              "email",
              verification.email_confirmation
                .status,
            );
          }

          navigate(
            `/orders/${encodeURIComponent(
              orderId,
            )}?${successQuery.toString()}`,
            {
              replace: true,
              state: {
                paymentMessage:
                  verification.message ||
                  "Payment verified successfully.",
                emailConfirmation:
                  verification.email_confirmation ||
                  null,
              },
            },
          );
          return;
        } catch (paymentError) {
          const reason =
            paymentError instanceof Error
              ? paymentError.message
              : "Razorpay payment was not completed.";

          await recordRazorpayFailure(
            orderId,
            reason,
            paymentCsrfToken,
          );

          if (
            paymentError instanceof
              RazorpayPaymentDismissedError
          ) {
            navigate(
              `/orders/${encodeURIComponent(
                orderId,
              )}`,
              {
                replace: true,
              },
            );
            return;
          }

          throw paymentError;
        }
      }

      navigate(
        `/orders/${encodeURIComponent(
          result.order.id,
        )}`,
        {
          replace: true,
        },
      );
    } catch (error) {
      handleApiError(error);
    } finally {
      setPlacingOrder(false);
    }
  }

  if (loading) {
    return (
      <>
        <main className="react-checkout-page">
          <section className="checkout-loading">
            Loading checkout…
          </section>
        </main>
      </>
    );
  }

  if (!checkout) {
    return (
      <>
        <main className="react-checkout-page">
          <section className="checkout-empty">
            <h2>
              Checkout is unavailable
            </h2>

            <p>
              Return to your cart and try
              again.
            </p>

            <Link
              className="checkout-button checkout-button-primary"
              to={storefrontCheckout ? modeCartPath(deliveryCartMode) : "/cart"}
            >
              Return to Cart
            </Link>
          </section>
        </main>
      </>
    );
  }

  const displayTotals = (
    deliveryQuoteTotals ||
    couponTotals ||
    checkout.totals
  ) as CheckoutTotalsWithDiscount;
  // The server calculates final award from the immutable order snapshot after payment/delivery.
  const displayItems = quotedItems || checkout.items;
  const eligibleBonusSubtotal = displayItems.reduce((sum, line) =>
    sum + (rewardPolicyForLine(line).bonusEligible ? Math.max(0, Number(line.subtotal) || 0) : 0), 0);
  const maximumBonusSpend = Math.max(0, Math.min((walletBalance?.bonus_paise || 0) / 100, eligibleBonusSubtotal, Math.max(0, Number(displayTotals.total) - 1)));
  const enteredBonus = walletCheckoutEnabled ? Math.max(0, Number(walletBonus) || 0) : 0;
  const maximumCpSpend = Math.max(0, Math.min((walletBalance?.cp_redeemable_paise || 0) / 100, Math.max(0, Number(displayTotals.total) - 1 - enteredBonus)));
  const enteredCp = walletCheckoutEnabled ? Math.max(0, Number(walletCP) || 0) : 0;
  const paymentEstimate = Math.max(0, Number(displayTotals.total) - enteredBonus - enteredCp);
  const estimatedEarned = displayItems.reduce((sum, line) => {
    const estimate = estimatedRewards(rewardPolicyForLine(line), Number(line.price) || 0, Number(line.quantity) || 0);
    return { bonus: sum.bonus + estimate.bonusRupees, cp: sum.cp + estimate.cpPoints, cpValue: sum.cpValue + estimate.cpRedeemableRupees };
  }, { bonus: 0, cp: 0, cpValue: 0 });

  return (
    <>
      

      <main className="react-checkout-page">
        {pageError ? (
          <section
            className="checkout-alert"
            role="alert"
          >
            {pageError}

            {validationErrors.length ? (
              <ul>
                {validationErrors.map(
                  (error) => (
                    <li key={error}>
                      {error}
                    </li>
                  ),
                )}
              </ul>
            ) : null}
          </section>
        ) : null}

        <form
          onSubmit={(event) =>
            void handleSubmit(event)
          }
        >
          <div className="checkout-page-layout">
            <div className="checkout-page-main">
              <section className="checkout-page-card">
                <div className="checkout-step-title">
                  <span className="checkout-step-number">
                    1
                  </span>

                  <div className="checkout-step-copy">
                    <h2>
                      Delivery Address
                    </h2>

                    <p>
                      {needsQuickLocation
                        ? 'Quick Commerce needs an address with GPS coordinates to check your nearest stocked shop.'
                        : 'Select your delivery location with GPS, place search, or a map link. Accurate coordinates are needed to assign delivery riders.'}
                    </p>
                  </div>

                  <Link
                    className="checkout-manage-link"
                    to="/addresses"
                  >
                    Manage Addresses
                  </Link>
                </div>

                {checkout.addresses.length ? (
                  <>
                    <label className="checkout-mode-option">
                      <input
                        type="radio"
                        name="address_mode"
                        value="existing"
                        checked={
                          addressMode ===
                          "existing"
                        }
                        onChange={() =>
                          setAddressMode(
                            "existing",
                          )
                        }
                      />

                      Use a saved address
                    </label>

                    {addressMode === "existing" && needsQuickLocation && (
                      <label className="checkout-field" style={{ marginBottom: 14 }}>
                        Choose saved address for Quick Delivery
                        <select value={selectedAddressId} disabled={quickAddressPending} onChange={event => {
                          const chosen = checkout.addresses.find(address => address.id === event.target.value);
                          if (chosen) void chooseCheckoutSavedAddress(chosen);
                        }}>
                          {checkout.addresses.map(address => (
                            <option key={address.id} value={address.id} disabled={!hasCoordinates(address)}>
                              {address.address_type || "Other"} · {address.address_line1}, {address.city} {address.postal_code} {address.is_default ? "(Default)" : ""}
                              {!hasCoordinates(address) ? " (GPS required)" : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                    {addressMode ===
                    "existing" ? (
                      <div className="checkout-saved-grid">
                        {checkout.addresses.map(
                          (address) => {
                            const selected =
                              selectedAddressId ===
                              address.id;

                            return (
                              <label
                                className={[
                                  "checkout-saved-address",
                                  selected
                                    ? "selected"
                                    : "",
                                ]
                                  .filter(
                                    Boolean,
                                  )
                                  .join(" ")}
                                key={
                                  address.id
                                }
                              >
                                <input
                                  type="radio"
                                  name="address_id"
                                  value={
                                    address.id
                                  }
                                  checked={
                                    selected
                                  }
                                  onChange={() => void chooseCheckoutSavedAddress(address)}
                                />

                                <div className="checkout-saved-copy">
                                  <div className="checkout-address-top">
                                    <strong>
                                      {
                                        address.recipient_name
                                      }
                                    </strong>

                                    <span className="checkout-address-type">
                                      {
                                        address.address_type
                                      }
                                    </span>
                                  </div>

                                  <p>
                                    {
                                      address.address_line1
                                    }

                                    {address.address_line2
                                      ? `, ${address.address_line2}`
                                      : ""}
                                  </p>

                                  {address.landmark ? (
                                    <p>
                                      Landmark:{" "}
                                      {
                                        address.landmark
                                      }
                                    </p>
                                  ) : null}

                                  <p>
                                    {
                                      address.city
                                    }
                                    ,{" "}
                                    {
                                      address.state
                                    }{" "}
                                    —{" "}
                                    {
                                      address.postal_code
                                    }
                                  </p>

                                  <p>
                                    <strong>
                                      Phone:
                                    </strong>{" "}
                                    {
                                      address.phone
                                    }
                                  </p>

                                  {hasCoordinates(
                                    address,
                                  ) ? (
                                    <small className="checkout-gps-valid">
                                      GPS:{" "}
                                      {
                                        address.latitude
                                      }
                                      ,{" "}
                                      {
                                        address.longitude
                                      }
                                    </small>
                                  ) : (
                                    <small className="checkout-gps-missing">
                                      GPS missing — <Link to={`/addresses/${encodeURIComponent(address.id)}/edit`} onClick={event => event.stopPropagation()}>add a location pin</Link> before checkout.
                                    </small>
                                  )}
                                </div>
                              </label>
                            );
                          },
                        )}
                      </div>
                    ) : null}
                  </>
                ) : null}

                <label className="checkout-mode-option">
                  <input
                    type="radio"
                    name="address_mode"
                    value="new"
                    checked={
                      addressMode === "new"
                    }
                    onChange={() =>
                      setAddressMode("new")
                    }
                  />

                  Add a new delivery address
                </label>

                {addressMode === "new" ? (
                  <div className="checkout-new-address">
                    <section className="checkout-place-picker" aria-label="Choose delivery address coordinates">
                      <h3>📍 Choose your delivery location</h3>
                      <p>As in seller registration, search an area or landmark and select the matching location. You can also capture your GPS, look up the written address, or paste a map link. The selected latitude and longitude will be filled automatically.</p>
                      <div className="checkout-place-search-row">
                        <input
                          type="search"
                          value={placeQuery}
                          placeholder="Search Kapra, Hyderabad or paste Maps link / GPS coordinates"
                          aria-label="Search delivery location, maps link, or coordinates"
                          autoComplete="off"
                          onChange={event => {
                            setPlaceQuery(event.target.value);
                            setPlaceResultsOpen(true);
                            setSelectedPlaceName("");
                            setNewAddress(current => ({ ...current, latitude: "", longitude: "" }));
                          }}
                          onKeyDown={event => {
                            if (event.key === "Enter") event.preventDefault();
                          }}
                        />
                      </div>
                      {searchingPlaces ? <p role="status" className="checkout-place-hint">Searching nearby places…</p> : null}
                      {placeResultsOpen && placeSuggestions.length > 0 ? (
                        <div className="checkout-place-results" role="listbox" aria-label="Delivery location suggestions">
                          {placeSuggestions.slice(0, 7).map((place, index) => (
                            <button
                              key={`${place.latitude}-${place.longitude}-${index}`}
                              type="button"
                              onClick={() => chooseLocation(place)}
                            >
                              <strong>{place.name || place.display_name || "Select this place"}</strong>
                              {place.display_name ? <small>{place.display_name}</small> : null}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div className="checkout-place-actions">
                        <button className="checkout-button checkout-button-primary" type="button"
                          disabled={capturingLocation || placingOrder} onClick={() => void captureLocation()}>
                          {capturingLocation ? "Getting GPS…" : "Use My Location"}
                        </button>
                        <button className="checkout-button checkout-button-secondary" type="button"
                          disabled={placingOrder} onClick={findTypedAddress}>Find from Address</button>
                        <button className="checkout-button checkout-button-secondary" type="button"
                          disabled={placingOrder || parsingPlace} onClick={() => void parseMapLocation()}>
                          {parsingPlace ? "Reading Map Pin…" : "Use Maps Link / Coordinates"}
                        </button>
                        {needsQuickLocation && readQuickLocation() ? (
                          <button className="checkout-button checkout-button-secondary" type="button"
                            onClick={() => {
                              const place = readQuickLocation();
                              if (place) chooseLocation(place, "Quick Commerce selected area");
                            }}>Use Quick Commerce Location</button>
                        ) : null}
                      </div>
                      <div className={["checkout-location-status", locationStatusType].filter(Boolean).join(" ")} role="status">
                        {locationStatus}
                      </div>
                      {validDeliveryCoordinates(newAddress.latitude, newAddress.longitude) ? (
                        <div className="checkout-place-chosen">
                          <strong>✓ {selectedPlaceName || "Selected delivery pin"}</strong>
                          <small>Latitude {newAddress.latitude} · Longitude {newAddress.longitude}</small>
                          <a href={checkoutMapUrl(Number(newAddress.latitude), Number(newAddress.longitude))}
                            target="_blank" rel="noopener noreferrer">Verify pin on OpenStreetMap</a>
                        </div>
                      ) : (
                        <p className="checkout-place-hint">Delivery coordinates are required for every delivery type. Choose a place above or fill valid latitude and longitude below.</p>
                      )}
                    </section>

                    <div className="checkout-address-grid">
                      <label className="checkout-field">
                        Latitude (auto-filled or manual)
                        <input type="number" min="-90" max="90" step="any" name="latitude"
                          value={newAddress.latitude} required onChange={updateNewAddress}
                          placeholder="17.3850000" />
                      </label>
                      <label className="checkout-field">
                        Longitude (auto-filled or manual)
                        <input type="number" min="-180" max="180" step="any" name="longitude"
                          value={newAddress.longitude} required onChange={updateNewAddress}
                          placeholder="78.4867000" />
                      </label>

                      <label className="checkout-field">
                        Recipient full name

                        <input
                          type="text"
                          name="recipient_name"
                          value={
                            newAddress.recipient_name
                          }
                          required
                          autoComplete="name"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        Contact number

                        <input
                          type="tel"
                          name="phone"
                          value={
                            newAddress.phone
                          }
                          required
                          autoComplete="tel"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        Alternate contact
                        number

                        <input
                          type="tel"
                          name="alternate_phone"
                          value={
                            newAddress.alternate_phone
                          }
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        Address type

                        <select
                          name="address_type"
                          value={
                            newAddress.address_type
                          }
                          onChange={
                            updateNewAddress
                          }
                        >
                          <option value="home">
                            Home
                          </option>

                          <option value="work">
                            Work
                          </option>

                          <option value="other">
                            Other
                          </option>
                        </select>
                      </label>

                      <label className="checkout-field checkout-field-wide">
                        House / Flat /
                        Building / Street

                        <input
                          type="text"
                          name="address_line1"
                          value={
                            newAddress.address_line1
                          }
                          required
                          placeholder="Flat number, building, street"
                          autoComplete="address-line1"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field checkout-field-wide">
                        Area / Locality

                        <input
                          type="text"
                          name="address_line2"
                          value={
                            newAddress.address_line2
                          }
                          placeholder="Area, colony, locality"
                          autoComplete="address-line2"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        Landmark

                        <input
                          type="text"
                          name="landmark"
                          value={
                            newAddress.landmark
                          }
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        City

                        <input
                          type="text"
                          name="city"
                          value={
                            newAddress.city
                          }
                          required
                          autoComplete="address-level2"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        State

                        <input
                          type="text"
                          name="state"
                          value={
                            newAddress.state
                          }
                          required
                          autoComplete="address-level1"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        PIN / Postal code

                        <input
                          type="text"
                          name="postal_code"
                          inputMode="numeric"
                          value={
                            newAddress.postal_code
                          }
                          required
                          autoComplete="postal-code"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>

                      <label className="checkout-field">
                        Country

                        <input
                          type="text"
                          name="country"
                          value={
                            newAddress.country
                          }
                          required
                          autoComplete="country-name"
                          onChange={
                            updateNewAddress
                          }
                        />
                      </label>
                    </div>

                    <div className="checkout-checks">
                      <label>
                        <input
                          type="checkbox"
                          checked={
                            saveAddress
                          }
                          onChange={(event) =>
                            setSaveAddress(
                              event.target
                                .checked,
                            )
                          }
                        />

                        Save for future orders
                      </label>

                      <label>
                        <input
                          type="checkbox"
                          name="is_default"
                          checked={
                            newAddress.is_default
                          }
                          onChange={
                            updateNewAddress
                          }
                        />

                        Make default address
                      </label>
                    </div>
                  </div>
                ) : null}
              </section>

              <section className="checkout-page-card">
                <div className="checkout-step-title">
                  <span className="checkout-step-number">
                    2
                  </span>

                  <div className="checkout-step-copy">
                    <h2>
                      Payment Method
                    </h2>

                    <p>
                      Payment remains
                      attached to the master
                      customer order even if
                      fulfilment uses
                      multiple sellers.
                    </p>
                  </div>
                </div>

                <div style={{margin:'12px 0 20px',padding:16,border:'1px solid #f7c5cb',borderRadius:12}}>
                  <strong>Bonus wallet &amp; CP payment</strong>
                  <p style={{fontSize:13}}>Bonus wallet may only pay for items marked bonus-eligible. CP wallet may cover the rest; at least ₹1 must remain payable using the selected payment method.</p>
                  {walletCheckoutEnabled && walletBalance ? <div className="wallet-payment-selector">
                    <p className="reward-posting-note">Bonus eligible product value: {rupeesText(eligibleBonusSubtotal)}. Funds are validated again by the backend before payment.</p>
                    <div style={{display:'flex',gap:16,flexWrap:'wrap'}}>
                      <label>Bonus Wallet (available {rupeesText(walletBalance.bonus_paise/100)})<input type="number" min="0" step="0.01" max={maximumBonusSpend.toFixed(2)} value={walletBonus} onChange={e=>setWalletBonus(e.target.value)} /><button type="button" onClick={()=>setWalletBonus(maximumBonusSpend.toFixed(2))}>Use max bonus</button></label>
                      <label>CP Wallet (redeemable {rupeesText(walletBalance.cp_redeemable_paise/100)})<input type="number" min="0" step="0.01" max={maximumCpSpend.toFixed(2)} value={walletCP} onChange={e=>setWalletCP(e.target.value)} /><button type="button" onClick={()=>setWalletCP(maximumCpSpend.toFixed(2))}>Use max CP</button></label>
                    </div>
                    <p className="reward-posting-note">Estimated external payment after wallet contribution: <strong>{rupeesText(paymentEstimate)}</strong>. Final amount is calculated and validated by the server.</p>
                  </div> : <p><Link to="/wallet">View My Wallets</Link>. Wallet payment is currently unavailable; ordinary payment remains enabled. Rewards can still be earned on eligible completed orders.</p>}
                </div>
                <div className="checkout-payment-list">
                  {checkout.razorpay_payment_enabled ? (
                    <label
                      className={[
                        "checkout-payment-option",
                        paymentMethod ===
                        "razorpay"
                          ? "selected"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value="razorpay"
                        checked={
                          paymentMethod ===
                          "razorpay"
                        }
                        onChange={() =>
                          setPaymentMethod(
                            "razorpay",
                          )
                        }
                      />

                      <div>
                        <strong>
                          Pay Online with
                          Razorpay
                        </strong>

                        <p>
                          One secure payment
                          is created using an
                          assigned seller's
                          administrator-tested
                          Live Razorpay
                          gateway.
                        </p>
                      </div>
                    </label>
                  ) : null}

                  {hasSubscriptionItems ? (
                    <p className="checkout-subscription-payment-note">
                      <strong>
                        Subscription payment:
                      </strong>{" "}
                      Cash on Delivery is not
                      available for subscription
                      orders. Online payment is
                      required.
                    </p>
                  ) : null}

                  {!hasSubscriptionItems &&
                  checkout.cash_on_delivery_enabled ? (
                    <label
                      className={[
                        "checkout-payment-option",
                        paymentMethod ===
                        "cash_on_delivery"
                          ? "selected"
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <input
                        type="radio"
                        name="payment_method"
                        value="cash_on_delivery"
                        checked={
                          paymentMethod ===
                          "cash_on_delivery"
                        }
                        onChange={() =>
                          setPaymentMethod(
                            "cash_on_delivery",
                          )
                        }
                      />

                      <div>
                        <strong>
                          Cash on Delivery
                        </strong>

                        <p>
                          Pay when the
                          complete customer
                          order is delivered.
                        </p>
                      </div>
                    </label>
                  ) : null}
                </div>
              </section>
            </div>

            <aside className="checkout-page-card checkout-summary">
              <h2>Your Order</h2>

              <button type="button" className="fulfillment-button secondary" disabled={deliveryQuoteLoading || placingOrder} onClick={()=>setQuoteRevision(value=>value+1)}>Refresh prices and delivery quote</button>
              {displayItems.map(
                (item, index) => (
                  <div
                    className="checkout-summary-line"
                    key={`${item.item_id}-${index}`}
                  >
                    <span>
                      {item.name} ×{" "}
                      {item.quantity}
                      <DeliveryEstimate item={item} />
                      <RewardEarnings policy={rewardPolicyForLine(item)} unitPrice={Number(item.price) || 0} quantity={Number(item.quantity) || 1} showZeroCp />
                    </span>

                    <strong>
                      {money(
                        checkout.currency_symbol,
                        item.subtotal,
                      )}
                    </strong>
                  </div>
                ),
              )}

              {(estimatedEarned.bonus > 0 || estimatedEarned.cp > 0) && <section className="checkout-rewards-summary" aria-label="Rewards you may earn">
                <h3>🎁 Rewards from this order</h3>
                {estimatedEarned.bonus > 0 && <div className="reward-line"><span>Expected Bonus Wallet credit</span><strong>{rupeesText(estimatedEarned.bonus)}</strong></div>}
                {estimatedEarned.cp > 0 && <><div className="reward-line"><span>Expected CP points</span><strong>{estimatedEarned.cp.toLocaleString('en-IN')} CP</strong></div><div className="reward-line"><span>CP redeemable customer share (60%)</span><strong>{rupeesText(estimatedEarned.cpValue)}</strong></div></>}
                <p>Reward estimates only. Credits post after successful payment and confirmed delivery; the final amounts follow saved order reward rules. These credits do not reduce today’s payable total.</p>
                <Link to="/wallet">View My Wallets</Link>
              </section>}
              <section
                className="checkout-coupon"
                data-coupon-ui-version="4"
                aria-label="Apply coupon code"
              >
                <div className="checkout-coupon-heading">
                  <strong>Coupon Code</strong>
                  <span>Apply your coupon before payment</span>
                </div>

                {typeof checkout.active_coupon_count === "number" ? (
                  <p className="checkout-coupon-message success">
                    {checkout.active_coupon_count > 0
                      ? `${checkout.active_coupon_count} active coupon${
                          checkout.active_coupon_count === 1 ? "" : "s"
                        } available.`
                      : "Enter a valid coupon created by the administrator."}
                  </p>
                ) : null}

                <div className="checkout-coupon-row">
                  <input
                    className="checkout-coupon-input"
                    type="text"
                    value={couponCode}
                    maxLength={40}
                    placeholder="ENTER COUPON CODE"
                    disabled={applyingCoupon || placingOrder}
                    onChange={(event) => {
                      setCouponCode(
                        event.target.value.toUpperCase(),
                      );
                      setCouponMessage("");
                      setCouponMessageType("");
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        void handleCouponAction(false);
                      }
                    }}
                  />

                  <button
                    className={[
                      "checkout-button",
                      appliedCoupon
                        ? "checkout-button-secondary"
                        : "checkout-button-primary",
                    ].join(" ")}
                    type="button"
                    disabled={applyingCoupon || placingOrder}
                    onClick={() =>
                      void handleCouponAction(
                        Boolean(appliedCoupon),
                      )
                    }
                  >
                    {applyingCoupon
                      ? "Checking…"
                      : appliedCoupon
                        ? "Remove"
                        : "Apply"}
                  </button>
                </div>

                {couponMessage ? (
                  <p
                    className={[
                      "checkout-coupon-message",
                      couponMessageType,
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    role="status"
                  >
                    {couponMessage}
                  </p>
                ) : null}

                {appliedCoupon ? (
                  <div className="checkout-coupon-applied">
                    <span>
                      <strong>{appliedCoupon.code}</strong>
                      {appliedCoupon.description ||
                        "Coupon applied to this order."}
                    </span>
                    <strong>
                      -{money(
                        checkout.currency_symbol,
                        appliedCoupon.discount_amount,
                      )}
                    </strong>
                  </div>
                ) : null}
              </section>

              <div className="checkout-summary-line">
                <span>Subtotal</span>

                <strong>
                  {money(
                    checkout.currency_symbol,
                    displayTotals
                      .subtotal,
                  )}
                </strong>
              </div>

              <div className="checkout-summary-line">
                <span className="checkout-delivery-copy">
                  <span>Delivery</span>

                  <small
                    className={[
                      "checkout-delivery-note",
                      deliveryQuoteMessage
                        ? "error"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {deliveryQuoteLoading
                      ? "Calculating from the selected address…"
                      : deliveryQuoteMessage ||
                        (displayTotals.delivery_distance_km != null
                          ? `${Number(
                              displayTotals.delivery_distance_km,
                            ).toFixed(1)} km • ${
                              Number(
                                displayTotals.delivery_base_fee || 0,
                              ) > 0
                                ? `${money(
                                    checkout.currency_symbol,
                                    Number(
                                      displayTotals.delivery_base_fee || 0,
                                    ),
                                  )} small-order fee`
                                : "No base fee"
                            }${
                              Number(
                                displayTotals.delivery_distance_fee || 0,
                              ) > 0
                                ? ` + ${money(
                                    checkout.currency_symbol,
                                    Number(
                                      displayTotals.delivery_distance_fee || 0,
                                    ),
                                  )} distance fee`
                                : ""
                            }`
                          : "₹20 below ₹100 within 5 km; ₹5 per extra km beyond 5 km.")}
                  </small>
                </span>

                <strong>
                  {displayTotals
                    .delivery_fee > 0
                    ? money(
                        checkout.currency_symbol,
                        displayTotals
                          .delivery_fee,
                      )
                    : "Free"}
                </strong>
              </div>

              {Number(displayTotals.discount || 0) > 0 ? (
                <div className="checkout-summary-line checkout-summary-discount">
                  <span>
                    Coupon discount
                    {appliedCoupon?.code
                      ? ` (${appliedCoupon.code})`
                      : ""}
                  </span>

                  <strong>
                    -{money(
                      checkout.currency_symbol,
                      displayTotals.discount,
                    )}
                  </strong>
                </div>
              ) : null}

              <div className="checkout-summary-line checkout-summary-grand">
                <span>Total</span>

                <strong>
                  {money(
                    checkout.currency_symbol,
                    displayTotals.total,
                  )}
                </strong>
              </div>

              {walletCheckoutEnabled && (enteredBonus > 0 || enteredCp > 0) && <div className="checkout-rewards-summary" aria-label="Wallet contribution estimate">
                <h3>Wallet contribution</h3>
                {enteredBonus > 0 && <div className="reward-line"><span>Bonus Wallet deduction</span><strong>-{rupeesText(enteredBonus)}</strong></div>}
                {enteredCp > 0 && <div className="reward-line"><span>CP Wallet deduction</span><strong>-{rupeesText(enteredCp)}</strong></div>}
                <div className="reward-line"><span>Estimated remaining payable</span><strong>{rupeesText(paymentEstimate)}</strong></div>
                <p>Checkout will verify available balances and item eligibility before accepting the order.</p>
              </div>}

              <label className="checkout-terms">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  required
                  onChange={(event) =>
                    setAcceptedTerms(
                      event.target.checked,
                    )
                  }
                />

                <span>
                  I accept that stock will
                  be rechecked at checkout,
                  the seller covering the
                  most requested units will
                  be selected first,
                  distance will break
                  equal-coverage ties,
                  delivery charges are
                  recalculated from the
                  assigned seller distance,
                  and the order may be split
                  internally without
                  showing separate seller
                  orders to me.
                </span>
              </label>

              <button
                className="checkout-button checkout-button-primary checkout-button-full"
                type="submit"
                disabled={placingOrder}
              >
                {placingOrder
                  ? "Allocating Sellers…"
                  : "Allocate Sellers & Continue to Payment"}
              </button>
            </aside>
          </div>
        </form>
      </main>
    </>
  );
}

/** Common checkout route. Offline seller cart shares this same URL, UI shell and order history. */
export function CheckoutPage() {
  const location = useLocation();
  const selectedCart = new URLSearchParams(location.search).get("delivery");
  return selectedCart === "offline" ? <OfflineShopCartPage view="checkout" /> : <StandardCheckoutPage />;
}
