import "../styles/cart-page.css";

import { DeliveryEstimate } from "../components/DeliveryEstimate";
import { RewardEarnings } from "../components/RewardEarnings";
import { effectiveRewardPolicy } from "../lib/rewardEstimates";
import { fetchCatalog, findCatalogProduct, syncGuestCartIntoAccount } from "../lib/guestCart";
import type { CatalogCategory } from "../services/coreCommerceApi";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
  ApiRequestError,
  getCart,
  getCachedCartSnapshot,
  removeCartItem,
  updateCartItem,
} from "../lib/api";
import type { CartItem, CartPayload } from "../types/commerce";

const EMPTY_CART: CartPayload = {
  success: true,
  authenticated: true,
  items: [],
  count: 0,
  totals: {
    subtotal: 0,
    delivery_fee: 0,
    total: 0,
  },
  currency_symbol: "₹",
  currency_code: "INR",
  csrf_token: "",
};

interface SubscriptionCartItem extends CartItem {
  cart_line_id?: string;
  is_subscription?: boolean;
  item_type?: string;
  seller_id?: string;
  subscription_plan_code?: string;
  subscription_days?: number;
  subscription_start_date?: string;
  delivery_schedule_label?: string;
  delivery_dates?: string[];
  delivery_count?: number;
  subscription_combination_name?: string;
  included_catalog_items?: Array<{
    item_id?: string;
    name?: string;
    unit_label?: string;
    quantity?: number;
  }>;
  complimentary_items?: Array<{
    item_id?: string;
    name?: string;
    unit_label?: string;
    quantity?: number;
  }>;
  product_type?: string;
  delivery_time_slot?: "morning" | "evening" | "both" | string;
  available_delivery_time_slot?: "morning" | "evening" | "both" | string;
  available_delivery_time_slots?: DeliveryTimeSlot[];
  selected_delivery_time_slots?: DeliveryTimeSlot[];
  customer_selected_delivery_time_slots?: DeliveryTimeSlot[];
  delivery_type?: "instant_delivery" | "one_day_delivery" | string;
  promised_delivery_date?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_label?: string;
  selected_delivery_time_label?: string;
  delivery_schedule_timezone?: string;
}

interface DeliveryChargeBreakdown {
  delivery_distance_km?: number | null;
  delivery_base_fee?: number;
  delivery_distance_fee?: number;
  delivery_extra_distance_km?: number;
  delivery_charged_extra_km?: number;
  delivery_base_radius_km?: number;
  delivery_small_order_limit?: number;
  delivery_small_order_base_fee?: number;
  delivery_extra_per_km?: number;
  delivery_pricing_mode?: "standard" | "subscription_per_delivery" | "mixed_invalid" | string;
  subscription_delivery_count?: number;
  delivery_fee_per_delivery?: number;
}

type DeliveryTimeSlot = "morning" | "evening";


type ItemBusyAction =
  | "increase"
  | "decrease"
  | "update"
  | "remove"
  | "delivery_time";

interface BusyItem {
  itemId: string;
  action: ItemBusyAction;
}

function backendPageUrl(path: string): string {
  const baseUrl = String(
    import.meta.env.VITE_BACKEND_PAGE_BASE_URL ||
      import.meta.env.VITE_DEV_BACKEND_URL ||
      "",
  ).replace(/\/$/, "");

  return `${baseUrl}${path}`;
}

function imageUrl(value?: string): string {
  const cleanValue = String(value || "").trim();

  if (!cleanValue) return "";
  if (
    cleanValue.startsWith("http://") ||
    cleanValue.startsWith("https://") ||
    cleanValue.startsWith("data:") ||
    cleanValue.startsWith("//")
  ) {
    return cleanValue;
  }

  const path = cleanValue.startsWith("/") ? cleanValue : `/${cleanValue}`;
  return backendPageUrl(path);
}

function money(symbol: string, value: number): string {
  return `${symbol}${Number(value || 0).toFixed(2)}`;
}

function humanize(value: string): string {
  return String(value || "")
    .trim()
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function deliveryTimeLabel(value: string): string {
  if (value === "both") return "Morning & Evening";
  if (value === "morning") return "Morning";
  if (value === "evening") return "Evening";
  return humanize(value);
}

function deliveryTypeLabel(value: string): string {
  if (value === "instant_delivery") return "Quick Delivery";
  if (value === "one_day_delivery") return "General Delivery";
  return humanize(value);
}

function isInstantDelivery(item: CartItem): boolean {
  return String(
    (item as SubscriptionCartItem).delivery_type || "",
  ).toLowerCase() === "instant_delivery";
}

type FulfillmentGroup = "subscription" | "one_day_delivery" | "instant_delivery";

function isSubscriptionItem(item: CartItem): boolean {
  const subscription = item as SubscriptionCartItem;
  return Boolean(
    subscription.is_subscription || subscription.item_type === "subscription",
  );
}

function fulfillmentGroup(item: CartItem): FulfillmentGroup {
  if (isSubscriptionItem(item)) return "subscription";
  return isInstantDelivery(item) ? "instant_delivery" : "one_day_delivery";
}

function fulfillmentGroupLabel(group: FulfillmentGroup): string {
  if (group === "subscription") return "Subscription";
  if (group === "instant_delivery") return "Quick Delivery";
  return "General Delivery";
}

function indiaTodayDateKey(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${value.year}-${value.month}-${value.day}`;
}

function subscriptionDateKey(value: string | undefined): string {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const direct = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (direct) return `${direct[1]}-${direct[2]}-${direct[3]}`;

  const parsed = new Date(clean);
  if (Number.isNaN(parsed.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);
  const valueMap = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${valueMap.year}-${valueMap.month}-${valueMap.day}`;
}

function subscriptionScheduleIsStale(item: CartItem): boolean {
  if (!isSubscriptionItem(item)) return false;
  const subscription = item as SubscriptionCartItem;
  const today = indiaTodayDateKey();

  const scheduledDates = Array.isArray(subscription.delivery_dates)
    ? subscription.delivery_dates
        .map((value) => subscriptionDateKey(value))
        .filter(Boolean)
    : [];
  if (scheduledDates.some((date) => date < today)) return true;

  const startDate = subscriptionDateKey(subscription.subscription_start_date);
  return Boolean(startDate && startDate < today);
}

function subscriptionDeliveryDays(items: CartItem[]): number {
  const today = indiaTodayDateKey();
  const uniqueFutureDates = new Set<string>();
  let fallbackCount = 0;
  let hasSubscription = false;

  for (const item of items) {
    if (!isSubscriptionItem(item)) continue;
    hasSubscription = true;
    const subscription = item as SubscriptionCartItem;

    for (const rawDate of subscription.delivery_dates || []) {
      const date = subscriptionDateKey(rawDate);
      if (date && date >= today) uniqueFutureDates.add(date);
    }

    fallbackCount = Math.max(
      fallbackCount,
      Number(subscription.delivery_count || subscription.subscription_days || 0),
    );
  }

  if (uniqueFutureDates.size) return uniqueFutureDates.size;
  if (fallbackCount > 0) return fallbackCount;
  return hasSubscription ? 1 : 0;
}

function formatPromisedDeliveryWindow(item: CartItem): string {
  const deliveryItem = item as SubscriptionCartItem;

  if (deliveryItem.promised_delivery_label) {
    return deliveryItem.promised_delivery_label;
  }

  const start = String(deliveryItem.promised_delivery_start_at || "").trim();
  const end = String(deliveryItem.promised_delivery_end_at || "").trim();

  if (start && end) {
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (
      !Number.isNaN(startDate.getTime()) &&
      !Number.isNaN(endDate.getTime())
    ) {
      const formatter = new Intl.DateTimeFormat("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
        timeZone: "Asia/Kolkata",
      });
      return `${formatter.format(startDate)} - ${formatter.format(endDate)}`;
    }
  }

  return formatPromisedDeliveryDate(deliveryItem.promised_delivery_date);
}

function formatPromisedDeliveryDate(value: string | undefined): string {
  const clean = String(value || "").trim();
  if (!clean) return "";

  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = match
    ? new Date(
        Number(match[1]),
        Number(match[2]) - 1,
        Number(match[3]),
        12,
      )
    : new Date(clean);

  if (Number.isNaN(parsed.getTime())) return clean;

  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function availableDeliveryTimeSlots(item: CartItem): DeliveryTimeSlot[] {
  const deliveryItem = item as SubscriptionCartItem;
  const supplied = Array.isArray(deliveryItem.available_delivery_time_slots)
    ? deliveryItem.available_delivery_time_slots
    : [];
  const normalized = supplied.filter(
    (slot): slot is DeliveryTimeSlot =>
      slot === "morning" || slot === "evening",
  );
  if (normalized.length) return [...new Set(normalized)];

  const availability = String(
    deliveryItem.available_delivery_time_slot ||
      deliveryItem.delivery_time_slot ||
      "both",
  ).toLowerCase();
  if (availability === "morning") return ["morning"];
  if (availability === "evening") return ["evening"];
  return ["morning", "evening"];
}

function selectedDeliveryTimeSlots(item: CartItem): DeliveryTimeSlot[] {
  const deliveryItem = item as SubscriptionCartItem;
  const available = availableDeliveryTimeSlots(item);

  // A customer selection is the only authoritative saved choice. Keep the
  // selection exclusive: Morning OR Evening. An explicit empty array means the
  // user has not selected a delivery time yet.
  if (Array.isArray(deliveryItem.customer_selected_delivery_time_slots)) {
    const customerSelection =
      deliveryItem.customer_selected_delivery_time_slots.filter(
        (slot): slot is DeliveryTimeSlot =>
          (slot === "morning" || slot === "evening") &&
          available.includes(slot),
      );

    return customerSelection.length === 1 ? [customerSelection[0]] : [];
  }

  // Some older cart responses expose selected_delivery_time_slots. Honour a
  // single saved value, but never treat a legacy/default [morning, evening]
  // value as a user choice. That is what previously selected both by default.
  if (Array.isArray(deliveryItem.selected_delivery_time_slots)) {
    const savedSelection = deliveryItem.selected_delivery_time_slots.filter(
      (slot): slot is DeliveryTimeSlot =>
        (slot === "morning" || slot === "evening") &&
        available.includes(slot),
    );

    return savedSelection.length === 1 ? [savedSelection[0]] : [];
  }

  // A product-level `both` value describes availability, not customer intent.
  // Start with no selection and require the user to choose Morning or Evening.
  const current = String(deliveryItem.delivery_time_slot || "").toLowerCase();
  if (current === "morning" && available.includes("morning")) {
    return ["morning"];
  }
  if (current === "evening" && available.includes("evening")) {
    return ["evening"];
  }

  return [];
}

function itemFulfillmentDetails(item: CartItem) {
  const deliveryItem = item as SubscriptionCartItem;

  return [
    {
      label: "Product type",
      value: deliveryItem.product_type
        ? humanize(deliveryItem.product_type)
        : "",
    },
    {
      label: "Selected delivery time",
      value: isInstantDelivery(item)
        ? deliveryItem.selected_delivery_time_label || "10 min - 30 min"
        : selectedDeliveryTimeSlots(item).map(deliveryTimeLabel).join(" & ") ||
          "Not selected",
    },
    {
      label: "Delivery speed",
      value: deliveryItem.delivery_type
        ? deliveryTypeLabel(deliveryItem.delivery_type)
        : "",
    },
    {
      label: "Promised delivery",
      value: isInstantDelivery(item)
        ? formatPromisedDeliveryWindow(item)
        : formatPromisedDeliveryDate(deliveryItem.promised_delivery_date),
    },
  ].filter((detail) => detail.value);
}

function cartItemIdentifier(item: CartItem): string {
  const subscription = item as SubscriptionCartItem;
  return String(subscription.cart_line_id || item.item_id);
}

/**
 * During a delete, render an optimistic cart without claiming its delivery
 * charge is final. The next API response always replaces these estimates.
 */
function projectPendingCartRemovals(
  confirmed: CartPayload,
  pending: ReadonlySet<string>,
): CartPayload {
  if (!pending.size) return confirmed;
  const removed = confirmed.items.filter((item) =>
    pending.has(cartItemIdentifier(item)),
  );
  if (!removed.length) return confirmed;
  const items = confirmed.items.filter((item) =>
    !pending.has(cartItemIdentifier(item)),
  );
  const removedSubtotal = removed.reduce(
    (sum, item) => sum + Number(item.subtotal || item.price * item.quantity || 0),
    0,
  );
  const count = Math.max(
    0,
    Number(confirmed.count || 0) - removed.reduce(
      (sum, item) => sum + Number(item.quantity || 0), 0,
    ),
  );
  const subtotal = Math.max(0, Number(confirmed.totals.subtotal || 0) - removedSubtotal);
  const deliveryFee = items.length ? Number(confirmed.totals.delivery_fee || 0) : 0;
  return {
    ...confirmed,
    items,
    count,
    totals: {
      ...confirmed.totals,
      subtotal,
      delivery_fee: deliveryFee,
      total: Math.max(0, subtotal + deliveryFee),
    },
  };
}

function asSubscription(item: CartItem): SubscriptionCartItem {
  return item as SubscriptionCartItem;
}

function commonSavedDeliveryTime(items: CartItem[]): DeliveryTimeSlot | "" {
  const deliveryItems = items.filter((item) => !isInstantDelivery(item));
  if (!deliveryItems.length) return "";

  const firstSelection = selectedDeliveryTimeSlots(deliveryItems[0]);
  if (firstSelection.length !== 1) return "";

  const slot = firstSelection[0];
  const allMatch = deliveryItems.every((item) => {
    const saved = selectedDeliveryTimeSlots(item);
    return saved.length === 1 && saved[0] === slot;
  });

  return allMatch ? slot : "";
}

export function CartPage() {
  const [rewardCategories, setRewardCategories] = useState<CatalogCategory[]>([]);
  useEffect(() => { let live = true; void fetchCatalog().then(rows => { if (live) setRewardCategories(rows); }).catch(() => {}); return () => { live = false; }; }, []);
  const navigate = useNavigate();
  const location = useLocation();

  // The home page already fetches the cart. Reuse that snapshot instantly on
  // navigation; a background request verifies it with the backend.
  const [confirmedCart, setConfirmedCart] = useState<CartPayload>(
    () => getCachedCartSnapshot() || EMPTY_CART,
  );
  const [draftQuantities, setDraftQuantities] = useState<Record<string, number>>(
    () => Object.fromEntries((getCachedCartSnapshot()?.items || []).map((item) => [
      cartItemIdentifier(item),
      Math.max(1, Math.min(99, Number(item.quantity || 1))),
    ])),
  );
  const [globalDeliveryTimeDraft, setGlobalDeliveryTimeDraft] = useState<
    DeliveryTimeSlot | ""
  >(() => commonSavedDeliveryTime(getCachedCartSnapshot()?.items || []));
  const [loading, setLoading] = useState(() => !getCachedCartSnapshot());
  const [pageError, setPageError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [busyItem, setBusyItem] = useState<BusyItem | null>(null);
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(
    () => new Set<string>(),
  );

  const pendingRemovalsRef = useRef(new Set<string>());
  const removeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pageMutationRevisionRef = useRef(0);
  const csrfTokenRef = useRef(confirmedCart.csrf_token || "");

  // A row disappears on click without waiting for a slow response, while the
  // confirmed cart remains untouched for safe rollback/reconciliation.
  const cart = useMemo(
    () => projectPendingCartRemovals(confirmedCart, pendingRemovals),
    [confirmedCart, pendingRemovals],
  );
  const removingItems = pendingRemovals.size > 0;
  const rewardPolicyForCartLine = (line: CartItem) => {
    const catalog = findCatalogProduct(rewardCategories, line.item_id);
    const itemRewards = { ...catalog?.item };
    for (const key of ["bonus_eligible", "bonus_commission_percent", "bonus_fixed_rupees", "cp_points"] as const) {
      if (line[key] !== undefined && line[key] !== null) (itemRewards as Record<string, unknown>)[key] = line[key];
    }
    return effectiveRewardPolicy(catalog?.category, itemRewards);
  };

  const applyCart = useCallback((payload: CartPayload, announce = true) => {
    setConfirmedCart(payload);
    csrfTokenRef.current = payload.csrf_token || csrfTokenRef.current;
    setDraftQuantities(
      Object.fromEntries(payload.items.map((item) => [
        cartItemIdentifier(item),
        Math.max(1, Math.min(99, Number(item.quantity || 1))),
      ])),
    );
    setGlobalDeliveryTimeDraft(commonSavedDeliveryTime(payload.items));
    // Do not trigger another cart fetch via header listeners just because
    // the page has hydrated its initial GET response.
    if (announce) window.dispatchEvent(new Event("cart-updated"));
  }, []);

  const setRemovalPending = useCallback((itemId: string, pending: boolean) => {
    const next = new Set(pendingRemovalsRef.current);
    if (pending) next.add(itemId);
    else next.delete(itemId);
    pendingRemovalsRef.current = next;
    setPendingRemovals(next);
  }, []);

  const handleApiError = useCallback(
    (error: unknown) => {
      if (error instanceof ApiRequestError) {
        if (error.status === 401 || error.code === "AUTH_REQUIRED") {
          const next = encodeURIComponent(
            `${location.pathname}${location.search}`,
          );
          navigate(`${error.loginUrl || "/react/login"}?next=${next}`, {
            replace: true,
          });
          return;
        }

        if (error.csrfToken) {
          csrfTokenRef.current = error.csrfToken;
        }

        const validationDetails = error.errors.length
          ? ` ${error.errors.join(" ")}`
          : "";

        setPageError(`${error.message}${validationDetails}`);
        return;
      }

      setPageError(
        error instanceof Error ? error.message : "Unable to update your cart.",
      );
    },
    [location.pathname, location.search, navigate],
  );

  useEffect(() => {
    let cancelled = false;
    const startRevision = pageMutationRevisionRef.current;

    // Always revalidate when entering the cart, but never blank out a recent
    // cached snapshot while the real HTTP request is in flight.
    void syncGuestCartIntoAccount().then(() => getCart())
      .then((payload) => {
        if (!cancelled && pageMutationRevisionRef.current === startRevision) {
          applyCart(payload, false);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled && pageMutationRevisionRef.current === startRevision) {
          handleApiError(error);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [applyCart, handleApiError]);

  async function runMutation(
    operation: (csrfToken: string) => Promise<CartPayload>,
    successFallback: string,
  ): Promise<void> {
    if (pendingRemovalsRef.current.size) return;
    pageMutationRevisionRef.current += 1;
    setPageError("");
    setSuccessMessage("");

    try {
      let csrfToken = csrfTokenRef.current;

      if (!csrfToken) {
        const freshCart = await getCart();
        applyCart(freshCart, false);
        csrfToken = freshCart.csrf_token;
      }

      try {
        const payload = await operation(csrfToken);
        applyCart(payload);
        setSuccessMessage(payload.message || successFallback);
      } catch (error) {
        if (error instanceof ApiRequestError && error.code === "CSRF_FAILED") {
          const freshCart = await getCart();
          applyCart(freshCart);

          const payload = await operation(freshCart.csrf_token);
          applyCart(payload);
          setSuccessMessage(payload.message || successFallback);
          return;
        }

        throw error;
      }
    } catch (error) {
      handleApiError(error);
    }
  }

  function currentDraft(item: CartItem): number {
    return draftQuantities[cartItemIdentifier(item)] ?? item.quantity;
  }

  function changeDraft(itemId: string, quantity: number) {
    setDraftQuantities((current) => ({
      ...current,
      [itemId]: Math.max(1, Math.min(99, quantity || 1)),
    }));
  }

  async function handleQuantityAction(
    item: CartItem,
    action: "increase" | "decrease",
  ) {
    if (busyItem || pendingRemovalsRef.current.size) return;
    setBusyItem({
      itemId: cartItemIdentifier(item),
      action,
    });

    await runMutation(
      (csrfToken) =>
        updateCartItem(cartItemIdentifier(item), { action }, csrfToken),
      "Cart quantity updated.",
    );

    setBusyItem(null);
  }

  async function handleSetQuantity(
    event: FormEvent<HTMLFormElement>,
    item: CartItem,
  ) {
    event.preventDefault();
    if (busyItem || pendingRemovalsRef.current.size) return;

    setBusyItem({
      itemId: cartItemIdentifier(item),
      action: "update",
    });

    await runMutation(
      (csrfToken) =>
        updateCartItem(
          cartItemIdentifier(item),
          {
            action: "set",
            quantity: currentDraft(item),
          },
          csrfToken,
        ),
      "Cart quantity updated.",
    );

    setBusyItem(null);
  }

  function handleGlobalDeliveryTimeChange(slot: DeliveryTimeSlot) {
    setPageError("");
    setSuccessMessage("");
    setGlobalDeliveryTimeDraft(slot);
  }

  async function handleSaveGlobalDeliveryTime() {
    if (busyItem || pendingRemovalsRef.current.size) return;
    pageMutationRevisionRef.current += 1;
    const slot = globalDeliveryTimeDraft;
    const deliveryItems = cart.items.filter((item) => !isInstantDelivery(item));

    if (!slot) {
      setSuccessMessage("");
      setPageError("Select either Morning or Evening before saving.");
      return;
    }

    if (!deliveryItems.length) return;

    const unsupportedItems = deliveryItems.filter(
      (item) => !availableDeliveryTimeSlots(item).includes(slot),
    );

    if (unsupportedItems.length) {
      setSuccessMessage("");
      setPageError(
        `${deliveryTimeLabel(slot)} is not available for every item in this cart. Choose a delivery time that is available for all items.`,
      );
      return;
    }

    const globalBusyId = "__global_delivery_time__";
    setBusyItem({ itemId: globalBusyId, action: "delivery_time" });
    setPageError("");
    setSuccessMessage("");

    try {
      let csrfToken = csrfTokenRef.current;
      let latestCart = cart;

      if (!csrfToken) {
        latestCart = await getCart();
        csrfToken = latestCart.csrf_token;
      }

      for (const item of deliveryItems) {
        const saved = selectedDeliveryTimeSlots(item);
        if (saved.length === 1 && saved[0] === slot) continue;

        const itemId = cartItemIdentifier(item);

        try {
          latestCart = await updateCartItem(
            itemId,
            {
              action: "delivery_time",
              delivery_time_slots: [slot],
            } as any,
            csrfToken,
          );
        } catch (error) {
          if (error instanceof ApiRequestError && error.code === "CSRF_FAILED") {
            const freshCart = await getCart();
            csrfToken = freshCart.csrf_token;

            latestCart = await updateCartItem(
              itemId,
              {
                action: "delivery_time",
                delivery_time_slots: [slot],
              } as any,
              csrfToken,
            );
          } else {
            throw error;
          }
        }

        csrfToken = latestCart.csrf_token || csrfToken;
      }

      applyCart(latestCart);
      setGlobalDeliveryTimeDraft(slot);
      setSuccessMessage(
        `${deliveryTimeLabel(slot)} delivery selected for all applicable cart items.`,
      );
    } catch (error) {
      handleApiError(error);
    } finally {
      setBusyItem(null);
    }
  }

  function handleRemove(item: CartItem) {
    const itemId = cartItemIdentifier(item);
    if (!itemId || pendingRemovalsRef.current.has(itemId) || busyItem) return;

    pageMutationRevisionRef.current += 1;
    setPageError("");
    setSuccessMessage("");
    // Remove the row on this very click, not after the POST response.
    setRemovalPending(itemId, true);

    const removeOne = async (): Promise<void> => {
      try {
        let token = csrfTokenRef.current;
        if (!token) {
          const refreshed = await getCart();
          applyCart(refreshed, false);
          token = refreshed.csrf_token;
        }

        let result: CartPayload;
        try {
          result = await removeCartItem(itemId, token);
        } catch (error) {
          if (!(error instanceof ApiRequestError) || error.code !== "CSRF_FAILED") {
            throw error;
          }
          // Only retry a positively identified CSRF rejection; timeouts may
          // already have executed on the server and MUST NOT be replayed.
          const refreshed = await getCart();
          applyCart(refreshed, false);
          result = await removeCartItem(itemId, refreshed.csrf_token);
        }
        applyCart(result);
        setSuccessMessage(result.message || "Item removed from your cart.");
      } catch (error) {
        // The server may have completed an operation despite a network error.
        // Check the real cart before restoring a row to the screen.
        try {
          applyCart(await getCart(), false);
        } catch {
          // Retain the last confirmed cart if reconciliation is unavailable.
        }
        handleApiError(error);
      } finally {
        setRemovalPending(itemId, false);
      }
    };

    // Two fast taps on different items should be registered immediately,
    // but server writes execute in order so older whole-cart API responses
    // cannot resurrect an item deleted by a newer request.
    const next = removeQueueRef.current.then(removeOne, removeOne);
    removeQueueRef.current = next.catch(() => {});
  }

  function itemIsBusy(itemId: string): boolean {
    return busyItem?.itemId === itemId;
  }

  // One cart-wide Morning/Evening choice is used for every non-instant item.
  // Checkout remains disabled until that single choice is saved consistently
  // on all applicable cart lines, which keeps the existing backend contract intact.
  const deliveryTimeItems = cart.items.filter((item) => !isInstantDelivery(item));
  const globalAvailableDeliveryTimeSlots = (
    ["morning", "evening"] as DeliveryTimeSlot[]
  ).filter((slot) =>
    deliveryTimeItems.every((item) =>
      availableDeliveryTimeSlots(item).includes(slot),
    ),
  );
  const savedGlobalDeliveryTime = commonSavedDeliveryTime(cart.items);
  const globalDeliveryTimeChanged = Boolean(
    deliveryTimeItems.length &&
      globalDeliveryTimeDraft &&
      globalDeliveryTimeDraft !== savedGlobalDeliveryTime,
  );
  const hasMissingDeliveryTime = deliveryTimeItems.some(
    (item) => selectedDeliveryTimeSlots(item).length !== 1,
  );
  const hasInconsistentDeliveryTime = Boolean(
    deliveryTimeItems.length &&
      !hasMissingDeliveryTime &&
      !savedGlobalDeliveryTime,
  );
  const globalDeliveryBusy =
    busyItem?.itemId === "__global_delivery_time__" &&
    busyItem.action === "delivery_time";

  const fulfillmentGroups = Array.from(
    new Set(cart.items.map((item) => fulfillmentGroup(item))),
  );
  const mixedFulfillment = fulfillmentGroups.length > 1;
  const staleSubscriptionItems = cart.items.filter(subscriptionScheduleIsStale);
  const hasStaleSubscription = staleSubscriptionItems.length > 0;
  const activeFulfillmentGroup = fulfillmentGroups[0] as FulfillmentGroup | undefined;

  const checkoutBlocked =
    mixedFulfillment ||
    hasStaleSubscription ||
    hasMissingDeliveryTime ||
    hasInconsistentDeliveryTime ||
    globalDeliveryTimeChanged ||
    Boolean(busyItem) ||
    removingItems;

  const checkoutWarning = mixedFulfillment
    ? "Checkout one delivery type at a time. Keep only Subscription, General Delivery, or Quick Delivery items in the cart. Multiple items from the same type are allowed."
    : hasStaleSubscription
      ? "A subscription in your cart has a start or delivery date that has already passed. Remove it and add the subscription again to create a fresh schedule."
      : hasMissingDeliveryTime || hasInconsistentDeliveryTime
        ? "Choose one Morning or Evening delivery time for the cart and save it before checkout."
        : globalDeliveryTimeChanged
          ? "Save the changed cart delivery time before checkout."
          : "";

  const deliveryTotals = cart.totals as CartPayload["totals"] &
    DeliveryChargeBreakdown;
  const deliveryDistanceKm =
    deliveryTotals.delivery_distance_km === null ||
    deliveryTotals.delivery_distance_km === undefined
      ? null
      : Number(deliveryTotals.delivery_distance_km);
  const deliveryDistanceKnown =
    deliveryDistanceKm !== null && Number.isFinite(deliveryDistanceKm);
  const deliveryBaseFee = Number(deliveryTotals.delivery_base_fee || 0);
  const deliveryDistanceFee = Number(deliveryTotals.delivery_distance_fee || 0);
  const deliveryBaseRadiusKm = Number(
    deliveryTotals.delivery_base_radius_km || 5,
  );
  const deliverySmallOrderLimit = Number(
    deliveryTotals.delivery_small_order_limit || 100,
  );
  const deliverySmallOrderBaseFee = Number(
    deliveryTotals.delivery_small_order_base_fee || 20,
  );
  const deliveryExtraPerKm = Number(
    deliveryTotals.delivery_extra_per_km || 5,
  );
  const subscriptionCheckout = activeFulfillmentGroup === "subscription";
  const subscriptionDeliveryCount = Number(
    deliveryTotals.subscription_delivery_count || subscriptionDeliveryDays(cart.items),
  );
  const deliveryFeePerDelivery = Number(
    deliveryTotals.delivery_fee_per_delivery ||
      (subscriptionDeliveryCount > 0
        ? Number(cart.totals.delivery_fee || 0) / subscriptionDeliveryCount
        : 0),
  );

  return (
    <>

      <main className="react-cart-page">
        {pageError ? (
          <div className="cart-page-alert cart-page-alert-error" role="alert">
            {pageError}
          </div>
        ) : null}

        {successMessage ? (
          <div
            className="cart-page-alert cart-page-alert-success"
            role="status"
          >
            {successMessage}
          </div>
        ) : null}

        {removingItems ? (
          <div className="cart-page-alert cart-page-alert-success" role="status">
            Removing {pendingRemovals.size === 1 ? "item" : "items"}…
            Recalculating totals. Checkout will be available when saved.
          </div>
        ) : null}

        {loading ? (
          <section className="cart-page-loading">Loading your cart…</section>
        ) : cart.items.length ? (
          <div className="cart-page-layout">
            <section className="cart-page-card cart-page-list">
              {cart.items.map((item) => {
                const productImage = imageUrl(item.image_url);
                const itemIdentifier = cartItemIdentifier(item);
                const subscription = asSubscription(item);
                const isSubscription = isSubscriptionItem(item);
                const staleSubscriptionSchedule = subscriptionScheduleIsStale(item);
                const fulfillmentDetails = itemFulfillmentDetails(item);
                const busy = itemIsBusy(itemIdentifier);
                const quantity = currentDraft(item);

                return (
                  <article className="cart-page-row" key={itemIdentifier}>
                    <div className="cart-page-image">
                      {productImage ? (
                        <img
                          src={productImage}
                          alt={item.name}
                          loading="lazy"
                        />
                      ) : (
                        <span aria-hidden="true">🛍️</span>
                      )}
                    </div>

                    <div className="cart-page-product">
                      {isSubscription ? (
                        <span className="cart-subscription-badge">
                          Subscription
                        </span>
                      ) : null}
                      <small>{item.category_name}</small>
                      <h2>{item.name}</h2>
                      {!isSubscription && <DeliveryEstimate item={item} />}
                      <p>
                        {item.size || "Fresh serving"} ·{" "}
                        {item.unit_label || "item"}
                      </p>
                      <strong>{money(cart.currency_symbol, item.price)}</strong>
                      {!isSubscription && <RewardEarnings policy={rewardPolicyForCartLine(item)} unitPrice={Number(item.price) || 0} quantity={Number(item.quantity) || 1} showZeroCp />}

                      {fulfillmentDetails.length ? (
                        <dl
                          className="cart-fulfillment-details"
                          aria-label={`${item.name} product and delivery details`}
                        >
                          {fulfillmentDetails.map((detail) => (
                            <div key={detail.label}>
                              <dt>{detail.label}</dt>
                              <dd>{detail.value}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}

                      {isSubscription ? (
                        <div className="cart-subscription-details">
                          {staleSubscriptionSchedule ? (
                            <div className="cart-subscription-expired" role="alert">
                              This saved subscription schedule contains a past date.
                              Remove this item and add the subscription again before checkout.
                            </div>
                          ) : null}
                          <div className="cart-subscription-line">
                            <span>Plan</span>
                            <strong>
                              {String(
                                subscription.subscription_plan_code ||
                                  "subscription",
                              ).replace("_", " ")}
                            </strong>
                          </div>
                          <div className="cart-subscription-line">
                            <span>Deliveries</span>
                            <strong>
                              {subscription.delivery_count ||
                                subscription.delivery_dates?.length ||
                                subscription.subscription_days ||
                                0}
                            </strong>
                          </div>
                          <div className="cart-subscription-line">
                            <span>Starts</span>
                            <strong>
                              {subscription.subscription_start_date || "—"}
                            </strong>
                          </div>
                          {subscription.subscription_combination_name ? (
                            <div className="cart-subscription-line">
                              <span>Combination</span>
                              <strong>
                                {subscription.subscription_combination_name}
                              </strong>
                            </div>
                          ) : null}

                          {subscription.included_catalog_items?.length ? (
                            <div>
                              <span className="cart-subscription-line">
                                <span>Included items</span>
                              </span>
                              <div className="cart-subscription-items">
                                {subscription.included_catalog_items.map(
                                  (included, index) => (
                                    <span
                                      className="cart-subscription-chip"
                                      key={`${included.item_id || included.name}-${index}`}
                                    >
                                      {included.name}
                                      {included.unit_label
                                        ? ` · ${included.unit_label}`
                                        : ""}
                                      {Number(included.quantity || 1) > 1
                                        ? ` × ${included.quantity}`
                                        : ""}
                                    </span>
                                  ),
                                )}
                              </div>
                            </div>
                          ) : null}

                          {subscription.complimentary_items?.length ? (
                            <div>
                              <span className="cart-subscription-line">
                                <span>Complimentary items</span>
                              </span>
                              <div className="cart-subscription-items">
                                {subscription.complimentary_items.map(
                                  (complimentary, index) => (
                                    <span
                                      className="cart-subscription-chip"
                                      key={`${complimentary.item_id || complimentary.name}-${index}`}
                                    >
                                      {complimentary.name}
                                      {complimentary.unit_label
                                        ? ` · ${complimentary.unit_label}`
                                        : ""}
                                    </span>
                                  ),
                                )}
                              </div>
                            </div>
                          ) : null}

                          {subscription.delivery_dates?.length ? (
                            <details>
                              <summary>
                                View all {subscription.delivery_dates.length}{" "}
                                delivery dates
                              </summary>
                              <div className="cart-subscription-dates">
                                {subscription.delivery_dates.map(
                                  (date, index) => (
                                    <span
                                      className="cart-subscription-chip"
                                      key={`${date}-${index}`}
                                    >
                                      {index + 1}. {date}
                                    </span>
                                  ),
                                )}
                              </div>
                            </details>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <form
                      className="cart-page-quantity"
                      onSubmit={(event) => void handleSetQuantity(event, item)}
                    >
                      <label htmlFor={`quantity-${itemIdentifier}`}>
                        Quantity
                      </label>

                      <div className="cart-page-quantity-controls">
                        <button
                          type="button"
                          aria-label={`Decrease ${item.name} quantity`}
                          disabled={busy || Boolean(busyItem) || removingItems}
                          onClick={() =>
                            void handleQuantityAction(item, "decrease")
                          }
                        >
                          −
                        </button>

                        <input
                          id={`quantity-${itemIdentifier}`}
                          type="number"
                          min="1"
                          max="99"
                          value={quantity}
                          disabled={busy || Boolean(busyItem) || removingItems}
                          inputMode="numeric"
                          onChange={(event) =>
                            changeDraft(
                              itemIdentifier,
                              Number(event.target.value),
                            )
                          }
                        />

                        <button
                          type="button"
                          aria-label={`Increase ${item.name} quantity`}
                          disabled={busy || Boolean(busyItem) || removingItems}
                          onClick={() =>
                            void handleQuantityAction(item, "increase")
                          }
                        >
                          +
                        </button>
                      </div>

                      <button
                        className="cart-page-update-button"
                        type="submit"
                        disabled={busy || Boolean(busyItem) || removingItems || quantity === item.quantity}
                      >
                        {busyItem?.itemId === itemIdentifier &&
                        busyItem.action === "update"
                          ? "Updating…"
                          : "Update Quantity"}
                      </button>
                    </form>

                    <div className="cart-page-total">
                      <span>Subtotal</span>
                      <strong>
                        {money(cart.currency_symbol, item.subtotal)}
                      </strong>

                      <button
                        className="cart-page-remove"
                        type="button"
                        disabled={busy || Boolean(busyItem)}
                        onClick={() => handleRemove(item)}
                        aria-label={
                          busyItem?.itemId === itemIdentifier &&
                          busyItem.action === "remove"
                            ? `Removing ${item.name}`
                            : `Delete ${item.name} from cart`
                        }
                        title={
                          busyItem?.itemId === itemIdentifier &&
                          busyItem.action === "remove"
                            ? "Removing…"
                            : "Delete item"
                        }
                      >
                        {busyItem?.itemId === itemIdentifier &&
                        busyItem.action === "remove" ? (
                          <span aria-hidden="true">…</span>
                        ) : (
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d="M3 6h18" />
                            <path d="M8 6V4h8v2" />
                            <path d="M19 6l-1 14H6L5 6" />
                            <path d="M10 11v5" />
                            <path d="M14 11v5" />
                          </svg>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}

            </section>

            <aside className="cart-page-card cart-page-summary">
              <h2>Order Summary</h2>

              <div
                className={`cart-checkout-type-note${mixedFulfillment ? " invalid" : ""}`}
              >
                <strong>Checkout type</strong>
                <span>
                  {mixedFulfillment
                    ? fulfillmentGroups.map(fulfillmentGroupLabel).join(" + ")
                    : activeFulfillmentGroup
                      ? fulfillmentGroupLabel(activeFulfillmentGroup)
                      : "—"}
                </span>
                {mixedFulfillment ? (
                  <span>Remove the other delivery types to continue.</span>
                ) : null}
              </div>

              <div className="cart-page-summary-line">
                <span>Subtotal</span>
                <strong>
                  {money(cart.currency_symbol, cart.totals.subtotal)}
                </strong>
              </div>

              <div className="cart-page-summary-line">
                <span>Delivery</span>
                <strong>
                  {cart.totals.delivery_fee > 0
                    ? money(cart.currency_symbol, cart.totals.delivery_fee)
                    : subscriptionCheckout
                      ? "Free up to 5 km"
                      : "Free up to 5 km"}
                </strong>
              </div>

              <div
                className="cart-delivery-pricing-note"
                aria-label="Delivery charge policy"
              >
                <strong>Delivery charge policy</strong>

                <span>
                  {mixedFulfillment ? (
                    <>
                      Delivery pricing is shown only after the cart contains one
                      checkout type. Remove the other delivery types first.
                    </>
                  ) : subscriptionCheckout ? (
                    <>
                      Subscription delivery is free up to {deliveryBaseRadiusKm.toFixed(0)} km.
                      Beyond {deliveryBaseRadiusKm.toFixed(0)} km, {money(
                        cart.currency_symbol,
                        deliveryExtraPerKm,
                      )} is charged for each additional started km for every scheduled
                      delivery day. Current schedule: {subscriptionDeliveryCount} {
                        subscriptionDeliveryCount === 1 ? "delivery" : "deliveries"
                      }.
                    </>
                  ) : (
                    <>
                      Orders below {money(cart.currency_symbol, deliverySmallOrderLimit)}
                      {" "}have a {money(
                        cart.currency_symbol,
                        deliverySmallOrderBaseFee,
                      )} delivery fee up to {deliveryBaseRadiusKm.toFixed(0)} km.
                      Orders of {money(cart.currency_symbol, deliverySmallOrderLimit)}
                      {" "}or more are free up to {deliveryBaseRadiusKm.toFixed(0)} km.
                      Beyond {deliveryBaseRadiusKm.toFixed(0)} km,
                      {" "}{money(cart.currency_symbol, deliveryExtraPerKm)} is added
                      for each additional started km.
                    </>
                  )}
                </span>

                {deliveryDistanceKnown ? (
                  <div className="cart-delivery-pricing-breakdown">
                    <span>
                      <span>Delivery distance</span>
                      <b>{deliveryDistanceKm!.toFixed(2)} km</b>
                    </span>

                    {subscriptionCheckout ? (
                      <>
                        <span>
                          <span>Scheduled deliveries</span>
                          <b>{subscriptionDeliveryCount}</b>
                        </span>
                        {deliveryFeePerDelivery > 0 ? (
                          <span>
                            <span>Distance charge / delivery</span>
                            <b>{money(cart.currency_symbol, deliveryFeePerDelivery)}</b>
                          </span>
                        ) : null}
                      </>
                    ) : deliveryBaseFee > 0 ? (
                      <span>
                        <span>Base delivery fee</span>
                        <b>{money(cart.currency_symbol, deliveryBaseFee)}</b>
                      </span>
                    ) : null}

                    {deliveryDistanceFee > 0 ? (
                      <span>
                        <span>
                          {subscriptionCheckout
                            ? "Total subscription delivery charge"
                            : "Extra distance charge"}
                        </span>
                        <b>{money(cart.currency_symbol, deliveryDistanceFee)}</b>
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <span>
                    {subscriptionCheckout
                      ? `Subscription delivery is free through ${deliveryBaseRadiusKm.toFixed(0)} km. Any beyond-${deliveryBaseRadiusKm.toFixed(0)}-km charge is calculated for each scheduled delivery after you select the delivery address at checkout.`
                      : "The cart shows the base delivery fee now. The final distance charge is calculated after you select the delivery address at checkout."}
                  </span>
                )}
              </div>

              <div className="cart-page-summary-line cart-page-summary-line-grand">
                <span>{removingItems ? "Recalculating total…" : deliveryDistanceKnown ? "Total" : "Estimated total"}</span>
                <strong>
                  {money(cart.currency_symbol, cart.totals.total)}
                </strong>
              </div>

              {deliveryTimeItems.length ? (
                <fieldset
                  className="cart-delivery-time-checklist cart-global-delivery-time"
                  disabled={Boolean(busyItem) || removingItems}
                >
                  <legend>Delivery time for all items</legend>
                  <p className="cart-delivery-time-help">
                    Choose one delivery window for this cart. The same Morning or
                    Evening selection will be applied to every applicable item, so
                    you do not need to select and save delivery time item by item.
                  </p>

                  <div className="cart-delivery-time-options">
                    {(["morning", "evening"] as DeliveryTimeSlot[]).map(
                      (slot) => {
                        const isAvailable =
                          globalAvailableDeliveryTimeSlots.includes(slot);
                        const isSelected = globalDeliveryTimeDraft === slot;

                        return (
                          <label
                            className={`cart-delivery-time-option${
                              isSelected ? " selected" : ""
                            }${!isAvailable ? " unavailable" : ""}`}
                            key={slot}
                          >
                            <input
                              type="radio"
                              name="cart-global-delivery-time"
                              checked={isSelected}
                              disabled={Boolean(busyItem) || removingItems || !isAvailable}
                              onChange={() =>
                                handleGlobalDeliveryTimeChange(slot)
                              }
                            />
                            <span>{deliveryTimeLabel(slot)}</span>
                            {!isAvailable ? <small>Unavailable</small> : null}
                          </label>
                        );
                      },
                    )}
                  </div>

                  <div className="cart-delivery-time-save-row">
                    <button
                      className="cart-delivery-time-save"
                      type="button"
                      disabled={
                        Boolean(busyItem) ||
                        removingItems ||
                        !globalDeliveryTimeDraft ||
                        !globalAvailableDeliveryTimeSlots.includes(
                          globalDeliveryTimeDraft,
                        ) ||
                        !globalDeliveryTimeChanged
                      }
                      onClick={() => void handleSaveGlobalDeliveryTime()}
                    >
                      {globalDeliveryBusy
                        ? "Saving for all items…"
                        : savedGlobalDeliveryTime === globalDeliveryTimeDraft &&
                            Boolean(savedGlobalDeliveryTime)
                          ? "Saved for All Items"
                          : "Save for All Items"}
                    </button>

                    {globalDeliveryBusy ? (
                      <span className="cart-delivery-time-saving">
                        Applying {deliveryTimeLabel(globalDeliveryTimeDraft)} to
                        all items…
                      </span>
                    ) : savedGlobalDeliveryTime ? (
                      <span className="cart-delivery-time-saving">
                        Current cart delivery: {deliveryTimeLabel(savedGlobalDeliveryTime)}
                      </span>
                    ) : null}
                  </div>
                </fieldset>
              ) : null}

              <button
                className="cart-page-button cart-page-button-primary cart-page-button-full"
                type="button"
                disabled={checkoutBlocked}
                aria-describedby={checkoutWarning ? "cart-checkout-warning" : undefined}
                onClick={() => navigate("/checkout?mode=cart")}
              >
                Proceed to Checkout
              </button>

              {checkoutWarning ? (
                <p
                  className="cart-page-checkout-warning"
                  id="cart-checkout-warning"
                  role="status"
                >
                  {checkoutWarning}
                </p>
              ) : null}
            </aside>
          </div>
        ) : (
          <section className="cart-page-empty">
            <div aria-hidden="true">🛒</div>
            <h2>Your cart is empty</h2>
            <p>Add fruits, vegetables, dairy, juices, or other products.</p>

            <Link className="cart-page-button cart-page-button-primary" to="/">
              Browse Products
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
