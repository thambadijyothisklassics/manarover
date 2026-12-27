import { BillInvoicePanel } from "../components/BillInvoicePanel";
import "../styles/perf-publicorder.css";
/// <reference types="vite/client" />

import {
  memo,
  startTransition,
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";

import { getJwtAuthIdentity } from "../lib/jwtAuth";
import HeroNew from "../components/HeroNew";
import { ShopDeliveryLanding } from "../components/ShopCategoryMenu";
import StartJourney from "../components/StartJourney";
import WhyChoose from "../components/WhyChoose";
import {
  reverseDeliveryLocation,
  suggestDeliveryLocations,
  type DeliveryLocation,
} from "../services/deliveryDispatchApi";
import DeliveryLocationsNew from "../components/DeliveryLocationsNew";
import DeliveryTimingsNew from "../components/DeliveryTimingsNew";
import FAQ from "../components/FAQ";
import HowItWorks from "../components/HowItWorks";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(
  /\/$/,
  "",
);
const API_PREFIX = "/react/api/public-order";
const LOGIN_PATH = "/react/login";
const AUTH_SESSION_PATH = "/react/api/auth/session";
const CART_PATH = "/cart";
const CATALOG_PAGE_SIZE = 5;
const SHOW_SUBSCRIPTIONS_ON_HOME = false;
const DEFAULT_LATITUDE = 17.385;
const DEFAULT_LONGITUDE = 78.4867;

const PUBLIC_CATALOG_CACHE_KEY = "mana-rover:public-order-catalog:v5";
const PUBLIC_CURRENT_LOCATION_CACHE_KEY =
  "mana-rover:public-order-current-location:v2";
const SHARED_HOME_LOCATION_CACHE_KEY = "mana-rover:home-location:v3";
const PUBLIC_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const PUBLIC_CATALOG_STALE_RENDER_MAX_MS = 30 * 60 * 1000;
const PUBLIC_CATALOG_BACKGROUND_REFRESH_MS = 60 * 1000;
const PUBLIC_CATALOG_RETRY_COOLDOWN_MS = 30 * 1000;
const LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
const LOCATION_LOOKUP_CACHE_TTL_MS = 5 * 60 * 1000;

type NoticeKind = "error" | "success" | "info";
type ProductKind = "juice" | "subscription";

interface AuthSessionPayload {
  success?: boolean;
  authenticated?: boolean;
  user?: unknown;
  current_user?: unknown;
  csrf_token?: string;
}

interface CommerceCartPayload {
  success?: boolean;
  message?: string;
  code?: string;
  csrf_token?: string;
  login_url?: string;
}

interface Notice {
  kind: NoticeKind;
  text: string;
}

interface JuiceItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  price: number;
  compare_price: number | null;
  sku: string;
  size: string;
  unit_label: string;
  is_featured: boolean;
}

interface JuiceCategory {
  id: string;
  serial_number?: number | string | null;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  items: JuiceItem[];
}

interface SubscriptionSubItem {
  id?: string;
  name: string;
  quantity: number;
  unit_label: string;
  catalog_price?: number | null;
}

interface ComplimentaryChoice {
  id: string;
  name: string;
  size: string;
  unit_label: string;
  catalog_price: number;
  image_url: string;
}

interface ComplimentaryConfig {
  max_items: number;
  budget: number;
}

interface SubscriptionCombination {
  id: string;
  name: string;
  description: string;
  catalog_item_ids: string[];
  sub_items: SubscriptionSubItem[];
}

interface SubscriptionScheduleEntry {
  id: string;
  scope: "weekday" | "date";
  weekday?: string;
  weekday_index?: number | null;
  schedule_date?: string;
  title: string;
  description?: string;
  image_url?: string;
  is_active: boolean;
}

interface SubscriptionItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  detailed_description?: string;
  image_url: string;
  sku: string;
  unit_label: string;
  base_price: number;
  plan_prices: Record<string, unknown>;
  allowed_plan_codes: string[];
  minimum_custom_days: number;
  delivery_frequency: string;
  delivery_interval_days: number;
  included_items: SubscriptionSubItem[];
  complimentary_config: ComplimentaryConfig;
  complimentary_choices: ComplimentaryChoice[];
  catalog_combinations: SubscriptionCombination[];
  content_schedule?: {
    weekday_entries?: SubscriptionScheduleEntry[];
    date_entries?: SubscriptionScheduleEntry[];
  };
  delivery_exclusions?: {
    excluded_weekdays?: string[];
    excluded_dates?: Array<{ date: string; reason?: string }>;
  };
}

interface SubscriptionCategory {
  id: string;
  serial_number?: number | string | null;
  name: string;
  slug: string;
  description: string;
  image_url: string;
  items: SubscriptionItem[];
}

interface PublicCoupon {
  id: string;
  code: string;
  description?: string;
  discount_type: "percentage" | "fixed";
  discount_value: number;
  discount_amount: number;
  minimum_order_amount?: number;
  maximum_discount_amount?: number;
  applicable_to?: string;
}

interface CatalogPayload {
  success: boolean;
  message?: string;
  code?: string;
  registration_otp_required: boolean;
  location_required_for_catalog: boolean;
  juice_categories: JuiceCategory[];
  subscription_categories: SubscriptionCategory[];
  currency_symbol: string;
  currency_code: string;
  nearby_radius_km: number;
  coupon_enabled?: boolean;
  coupon_api_url?: string;
  active_coupon_count?: number;
  csrf_token: string;
}

interface ApiErrorPayload {
  success?: boolean;
  message?: string;
  code?: string;
  errors?: string[];
  csrf_token?: string;
}

interface AvailabilityPayload extends ApiErrorPayload {
  success: boolean;
  delivery_available: boolean;
  payment_available: boolean;
  payment_message: string;
  availability: {
    assignment_count: number;
    nearest_distance_km: number | null;
    available_quantity: number;
    nearby_seller_count: number;
    unfulfilled_items: Array<Record<string, unknown>>;
  };
  items: Array<{
    name: string;
    quantity: number;
    price: number;
    subtotal: number;
    is_subscription?: boolean;
  }>;
  totals: {
    subtotal: number;
    discount: number;
    delivery_fee: number;
    total: number;
  };
  coupon?: PublicCoupon | null;
  coupon_message?: string;
  coupon_enabled?: boolean;
  currency_symbol: string;
  nearby_radius_km: number;
}

interface PublicOrder {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  customer_name: string;
  user_email: string;
  items: Array<{
    item_id: string;
    name: string;
    quantity: number;
    price: number;
    subtotal: number;
    is_subscription: boolean;
    subscription_plan_code: string;
    subscription_start_date: string;
  }>;
  item_count: number;
  subtotal: number;
  discount?: number;
  coupon_code?: string;
  coupon?: PublicCoupon | null;
  delivery_fee: number;
  total: number;
  currency: string;
  delivery_address: Record<string, unknown>;
  created_at?: string;
  paid_at?: string;
  confirmation_email_status?: string;
}

interface RazorpayConfiguration {
  key_id: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: {
    name: string;
    email: string;
    contact: string;
  };
}

interface CreateOrderPayload extends ApiErrorPayload {
  success: boolean;
  payment_required: boolean;
  order: PublicOrder;
  public_order_token: string;
  razorpay: RazorpayConfiguration;
}

interface VerifyPaymentPayload extends ApiErrorPayload {
  success: boolean;
  order: PublicOrder;
  confirmation_email_queued: boolean;
}

interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailureResponse {
  error?: {
    description?: string;
    reason?: string;
  };
}

interface LeafletMap {
  setView: (coordinates: [number, number], zoom: number) => LeafletMap;
  on: (
    event: "click",
    callback: (event: { latlng: { lat: number; lng: number } }) => void,
  ) => void;
  remove: () => void;
}

interface LeafletMarker {
  setLatLng: (coordinates: [number, number]) => LeafletMarker;
  addTo: (map: LeafletMap) => LeafletMarker;
}

interface LeafletNamespace {
  map: (element: HTMLElement) => LeafletMap;
  tileLayer: (
    url: string,
    options: Record<string, unknown>,
  ) => { addTo: (map: LeafletMap) => void };
  marker: (coordinates: [number, number]) => LeafletMarker;
}

declare global {
  interface Window {
    L?: LeafletNamespace;
  }
}

interface CustomerForm {
  full_name: string;
  email: string;
  phone: string;
}

interface AddressForm {
  recipient_name: string;
  phone: string;
  alternate_phone: string;
  address_line1: string;
  address_line2: string;
  landmark: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  address_type: "home" | "work" | "other";
  latitude: number | null;
  longitude: number | null;
}

interface DeliveryLocationAddress {
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  city_district?: string;
  city?: string;
  town?: string;
  village?: string;
  municipality?: string;
  county?: string;
  state_district?: string;
  state?: string;
  postcode?: string;
  country?: string;
}

type DeliveryLocationWithAddress = DeliveryLocation & {
  address?: DeliveryLocationAddress;
};

interface CheckoutSelection {
  kind: ProductKind;
  item_id: string;
  name: string;
  image_url: string;
  quantity: number;
  unit_label: string;
  price: number;
  plan_code: string;
  custom_days: number;
  start_date: string;
  combination_id: string;
  complimentary_item_ids: string[];
  subscription?: SubscriptionItem;
}

interface PendingPayment {
  order: PublicOrder;
  publicOrderToken: string;
  razorpay: RazorpayConfiguration;
}

const INITIAL_CUSTOMER: CustomerForm = {
  full_name: "",
  email: "",
  phone: "",
};

const INITIAL_ADDRESS: AddressForm = {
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
  latitude: null,
  longitude: null,
};

function addressPatchFromLocation(
  location: DeliveryLocation,
): Partial<AddressForm> {
  const enriched = location as DeliveryLocationWithAddress;
  const details = enriched.address || {};
  const displayName = (location.display_name || location.name || "").trim();
  const parts = displayName
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const postalFromDisplay = parts.find((part) =>
    /^[1-9][0-9]{5}$/.test(part.replace(/\s/g, "")),
  );
  const postalIndex = postalFromDisplay
    ? parts.indexOf(postalFromDisplay)
    : -1;
  const guessedCountry = parts[parts.length - 1] || "India";
  const guessedState =
    postalIndex > 0
      ? parts[postalIndex - 1]
      : parts.length >= 2
        ? parts[parts.length - 2]
        : "";
  const guessedCity =
    postalIndex > 1
      ? parts[postalIndex - 2]
      : parts.length >= 3
        ? parts[parts.length - 3]
        : "";

  const city =
    details.city ||
    details.town ||
    details.village ||
    details.municipality ||
    details.county ||
    guessedCity;
  const state = details.state || details.state_district || guessedState;
  const postalCode = details.postcode || postalFromDisplay || "";
  const country = details.country || guessedCountry || "India";
  const primaryLine = [details.house_number, details.road]
    .filter(Boolean)
    .join(" ");
  const areaLine = [
    details.neighbourhood,
    details.suburb,
    details.city_district,
  ]
    .filter(Boolean)
    .join(", ");

  return {
    address_line1: primaryLine || parts[0] || displayName,
    address_line2:
      areaLine ||
      parts
        .slice(1, Math.max(1, postalIndex > 1 ? postalIndex - 2 : parts.length - 3))
        .join(", "),
    city,
    state,
    postal_code: postalCode,
    country,
  };
}

// Juice card descriptions use the same safe Markdown renderer and compact
// four-line preview used by HomePage. Raw HTML is sanitized before rendering.
const PUBLIC_JUICE_INLINE_MARKDOWN_ELEMENTS = [
  "strong",
  "b",
  "em",
  "i",
  "u",
  "del",
  "s",
  "mark",
  "small",
  "sup",
  "sub",
  "code",
  "br",
  "span",
];

const PUBLIC_JUICE_REHYPE_PLUGINS = [rehypeRaw, rehypeSanitize];
const PUBLIC_JUICE_RICH_TEXT_PATTERN =
  /<\/?[a-z][^>]*>|(?:^|\n)\s*(?:[-+*]|\d+\.)\s+|\[[^\]]+\]\([^)]+\)|[*_~`#>]/i;

type PublicJuiceRichTextValue = string | number | null | undefined;

function publicJuiceRichTextSource(
  value: PublicJuiceRichTextValue,
  fallback = "",
): string {
  const source = String(value ?? "").trim();
  return source || fallback;
}

function publicJuiceNeedsRichTextParsing(source: string): boolean {
  return PUBLIC_JUICE_RICH_TEXT_PATTERN.test(source);
}

const PublicJuiceInlineRichText = memo(function PublicJuiceInlineRichText({
  value,
  fallback = "",
}: {
  value: PublicJuiceRichTextValue;
  fallback?: string;
}) {
  const source = publicJuiceRichTextSource(value, fallback);

  if (!source) return null;

  if (!publicJuiceNeedsRichTextParsing(source)) {
    return <>{source}</>;
  }

  return (
    <ReactMarkdown
      rehypePlugins={PUBLIC_JUICE_REHYPE_PLUGINS}
      allowedElements={PUBLIC_JUICE_INLINE_MARKDOWN_ELEMENTS}
      unwrapDisallowed
    >
      {source}
    </ReactMarkdown>
  );
});

type PublicJuiceMarkdownSegment =
  | {
      type: "markdown";
      content: string;
    }
  | {
      type: "table";
      headers: string[];
      rows: string[][];
    };

function splitPublicJuiceMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells: string[] = [];
  let current = "";
  let escaped = false;

  for (const character of trimmed) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }

    if (character === "\\") {
      escaped = true;
      current += character;
      continue;
    }

    if (character === "|") {
      cells.push(current.trim().replace(/\\\|/g, "|"));
      current = "";
      continue;
    }

    current += character;
  }

  cells.push(current.trim().replace(/\\\|/g, "|"));
  return cells;
}

function isPublicJuiceMarkdownTableSeparator(line: string): boolean {
  if (!line.includes("|")) return false;

  const cells = splitPublicJuiceMarkdownTableRow(line);
  return (
    cells.length > 1 &&
    cells.every((cell) => /^:?-{3,}:?$/.test(cell.replace(/\s+/g, "")))
  );
}

function parsePublicJuiceMarkdownSegments(
  source: string,
): PublicJuiceMarkdownSegment[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const segments: PublicJuiceMarkdownSegment[] = [];
  let markdownLines: string[] = [];

  const flushMarkdown = () => {
    const content = markdownLines.join("\n").trim();

    if (content) {
      segments.push({
        type: "markdown",
        content,
      });
    }

    markdownLines = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const headerLine = lines[index];
    const separatorLine = lines[index + 1];

    if (
      headerLine?.includes("|") &&
      separatorLine &&
      isPublicJuiceMarkdownTableSeparator(separatorLine)
    ) {
      const headers = splitPublicJuiceMarkdownTableRow(headerLine);
      const rows: string[][] = [];
      let rowIndex = index + 2;

      while (rowIndex < lines.length) {
        const candidate = lines[rowIndex];

        if (!candidate.trim() || !candidate.includes("|")) {
          break;
        }

        const cells = splitPublicJuiceMarkdownTableRow(candidate);

        if (cells.length < 2) {
          break;
        }

        rows.push(
          headers.map((_, cellIndex) => cells[cellIndex] ?? ""),
        );
        rowIndex += 1;
      }

      flushMarkdown();
      segments.push({
        type: "table",
        headers,
        rows,
      });

      index = rowIndex - 1;
      continue;
    }

    markdownLines.push(headerLine);
  }

  flushMarkdown();
  return segments;
}

const PublicJuiceBlockRichText = memo(function PublicJuiceBlockRichText({
  value,
  fallback = "",
}: {
  value: PublicJuiceRichTextValue;
  fallback?: string;
}) {
  const source = publicJuiceRichTextSource(value, fallback);

  if (!source) return null;

  const segments = parsePublicJuiceMarkdownSegments(source);
  const hasTable = segments.some((segment) => segment.type === "table");

  if (!hasTable && !publicJuiceNeedsRichTextParsing(source)) {
    return <p>{source}</p>;
  }

  if (!hasTable) {
    return (
      <ReactMarkdown rehypePlugins={PUBLIC_JUICE_REHYPE_PLUGINS}>
        {source}
      </ReactMarkdown>
    );
  }

  return (
    <>
      {segments.map((segment, segmentIndex) => {
        if (segment.type === "markdown") {
          return (
            <ReactMarkdown
              rehypePlugins={PUBLIC_JUICE_REHYPE_PLUGINS}
              key={`markdown-${segmentIndex}`}
            >
              {segment.content}
            </ReactMarkdown>
          );
        }

        return (
          <div
            className="public-order-juice-markdown-table-scroll"
            key={`table-${segmentIndex}`}
          >
            <table className="public-order-juice-markdown-table">
              <thead>
                <tr>
                  {segment.headers.map((header, headerIndex) => (
                    <th key={`header-${headerIndex}`}>
                      <PublicJuiceInlineRichText value={header} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {segment.rows.map((row, rowIndex) => (
                  <tr key={`row-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <td key={`cell-${rowIndex}-${cellIndex}`}>
                        <PublicJuiceInlineRichText value={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
});

interface PublicJuiceDescriptionProps {
  value: PublicJuiceRichTextValue;
  fallback?: string;
  title: string;
  meta?: string;
  imageUrl?: string;
}

const PublicJuiceProductDescription = memo(
  function PublicJuiceProductDescription({
    value,
    fallback = "Freshly prepared for you.",
  }: PublicJuiceDescriptionProps) {
    const source = publicJuiceRichTextSource(value, fallback);

    return (
      <div className="public-order-juice-description-shell">
        <div className="public-order-product-description public-order-juice-description-preview">
          <PublicJuiceBlockRichText value={source} />
        </div>
      </div>
    );
  },
);



function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

function assetUrl(path: string): string {
  if (!path) return "";
  if (/^(https?:|data:|\/\/)/i.test(path)) return path;
  return `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

function title(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function numberValue(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function sortCatalogCategoriesBySerial<
  TCategory extends { serial_number?: unknown },
>(categories: TCategory[] | undefined): TCategory[] {
  return (categories || [])
    .map((category, originalIndex) => ({
      category,
      originalIndex,
      serialNumber: numberValue(category.serial_number, 0),
    }))
    .sort((left, right) => {
      const leftHasSerial = left.serialNumber > 0;
      const rightHasSerial = right.serialNumber > 0;

      if (leftHasSerial !== rightHasSerial) {
        return leftHasSerial ? -1 : 1;
      }

      if (leftHasSerial && left.serialNumber !== right.serialNumber) {
        return left.serialNumber - right.serialNumber;
      }

      // Keep backend order stable when serial numbers are equal or missing.
      return left.originalIndex - right.originalIndex;
    })
    .map(({ category }) => category);
}

function limitCatalogCategories<
  TItem,
  TCategory extends { items: TItem[] },
>(categories: TCategory[] | undefined, limit: number): TCategory[] {
  let remaining = Math.max(0, limit);

  return (categories || [])
    .map((category) => {
      const items = remaining > 0 ? category.items.slice(0, remaining) : [];
      remaining -= items.length;
      return { ...category, items } as TCategory;
    })
    .filter((category) => category.items.length > 0);
}

type PublicOfferCategoryCandidate = {
  name?: unknown;
  slug?: unknown;
  product_type?: unknown;
};

function isPublicOffersCategory(
  category: PublicOfferCategoryCandidate,
): boolean {
  const candidates = [category.name, category.slug, category.product_type];

  return candidates.some((value) => {
    const normalized = String(value || "")
      .trim()
      .toLowerCase()
      .replace(/[_-]+/g, " ");

    return normalized
      .split(/\s+/)
      .some((part) => part === "offer" || part === "offers");
  });
}

function prioritizePublicOfferCategories<
  TCategory extends PublicOfferCategoryCandidate,
>(categories: TCategory[]): TCategory[] {
  return categories
    .map((category, originalIndex) => ({ category, originalIndex }))
    .sort((left, right) => {
      const leftIsOffer = isPublicOffersCategory(left.category);
      const rightIsOffer = isPublicOffersCategory(right.category);

      if (leftIsOffer !== rightIsOffer) {
        return leftIsOffer ? -1 : 1;
      }

      return left.originalIndex - right.originalIndex;
    })
    .map(({ category }) => category);
}

function money(symbol: string, value: unknown): string {
  return `${symbol}${numberValue(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function errorMessage(payload: ApiErrorPayload, fallback: string): string {
  if (payload.errors?.length) return payload.errors.join(" ");
  return payload.message?.trim() || fallback;
}

type PublicCatalogCacheEntry = {
  fetchedAt: number;
  signature: string;
  payload: CatalogPayload;
};

type PublicCurrentLocationCacheEntry = {
  fetchedAt: number;
  location: DeliveryLocation;
};

type SharedHomeLocationCacheEntry = {
  fetchedAt: number;
  source: "current" | "saved";
  latitude: number;
  longitude: number;
  name: string;
  addressId?: string;
};

type DeliverySuggestionPayload = Awaited<
  ReturnType<typeof suggestDeliveryLocations>
>;

type ReverseDeliveryLocationPayload = Awaited<
  ReturnType<typeof reverseDeliveryLocation>
>;

let publicCatalogMemoryCache: PublicCatalogCacheEntry | null | undefined;
let publicCatalogRequest: Promise<CatalogPayload> | null = null;
let lastPublicCatalogRequestAt = 0;

const locationSuggestionCache = new Map<
  string,
  {
    fetchedAt: number;
    payload: DeliverySuggestionPayload;
  }
>();
const locationSuggestionRequests = new Map<
  string,
  Promise<DeliverySuggestionPayload>
>();

const reverseLocationCache = new Map<
  string,
  {
    fetchedAt: number;
    payload: ReverseDeliveryLocationPayload;
  }
>();
const reverseLocationRequests = new Map<
  string,
  Promise<ReverseDeliveryLocationPayload>
>();

function isTimestampFresh(timestamp: number, ttl: number): boolean {
  return Number.isFinite(timestamp) && Date.now() - timestamp < ttl;
}

function catalogSignature(payload: CatalogPayload): string {
  return JSON.stringify({
    registration_otp_required: payload.registration_otp_required,
    location_required_for_catalog: payload.location_required_for_catalog,
    juice_categories: payload.juice_categories || [],
    subscription_categories: payload.subscription_categories || [],
    currency_symbol: payload.currency_symbol,
    currency_code: payload.currency_code,
    nearby_radius_km: payload.nearby_radius_km,
    coupon_enabled: payload.coupon_enabled,
    coupon_api_url: payload.coupon_api_url,
    active_coupon_count: payload.active_coupon_count,
  });
}

function readPublicCatalogCache(
  freshOnly = false,
): PublicCatalogCacheEntry | null {
  if (publicCatalogMemoryCache === undefined) {
    publicCatalogMemoryCache = null;

    if (typeof window !== "undefined") {
      try {
        const storedValue = window.sessionStorage.getItem(
          PUBLIC_CATALOG_CACHE_KEY,
        );
        if (storedValue) {
          const parsed = JSON.parse(storedValue) as PublicCatalogCacheEntry;
          if (
            parsed &&
            Number.isFinite(parsed.fetchedAt) &&
            parsed.payload &&
            Array.isArray(parsed.payload.juice_categories) &&
            Array.isArray(parsed.payload.subscription_categories)
          ) {
            publicCatalogMemoryCache = {
              ...parsed,
              signature:
                parsed.signature || catalogSignature(parsed.payload),
            };
          }
        }
      } catch {
        publicCatalogMemoryCache = null;
      }
    }
  }

  const entry = publicCatalogMemoryCache;
  if (!entry) return null;

  const maximumAge = freshOnly
    ? PUBLIC_CATALOG_CACHE_TTL_MS
    : PUBLIC_CATALOG_STALE_RENDER_MAX_MS;

  return isTimestampFresh(entry.fetchedAt, maximumAge) ? entry : null;
}

function writePublicCatalogCache(
  payload: CatalogPayload,
  fetchedAt = Date.now(),
): PublicCatalogCacheEntry {
  const entry: PublicCatalogCacheEntry = {
    fetchedAt,
    signature: catalogSignature(payload),
    payload,
  };
  publicCatalogMemoryCache = entry;

  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(
        PUBLIC_CATALOG_CACHE_KEY,
        JSON.stringify(entry),
      );
    } catch {
      // In-memory caching still keeps SPA tab switching fast.
    }
  }

  return entry;
}

async function requestPublicCatalogOnce(): Promise<CatalogPayload> {
  if (publicCatalogRequest) return publicCatalogRequest;

  const request = (async () => {
    lastPublicCatalogRequestAt = Date.now();

    const response = await fetch(apiUrl(`${API_PREFIX}/catalog`), {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    const payload = (await response
      .json()
      .catch(() => ({}))) as CatalogPayload;

    if (!response.ok || !payload.success) {
      throw new Error(
        payload.message || "Unable to load products.",
      );
    }

    writePublicCatalogCache(payload);
    return payload;
  })();

  publicCatalogRequest = request;

  try {
    return await request;
  } finally {
    if (publicCatalogRequest === request) {
      publicCatalogRequest = null;
    }
  }
}

function readPublicCurrentLocationCache(): DeliveryLocation | null {
  if (typeof window === "undefined") return null;

  try {
    const storedValue = window.sessionStorage.getItem(
      PUBLIC_CURRENT_LOCATION_CACHE_KEY,
    );
    if (!storedValue) return null;

    const parsed = JSON.parse(
      storedValue,
    ) as PublicCurrentLocationCacheEntry;
    const latitude = Number(parsed?.location?.latitude);
    const longitude = Number(parsed?.location?.longitude);

    if (
      !parsed ||
      !isTimestampFresh(parsed.fetchedAt, LOCATION_CACHE_TTL_MS) ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude)
    ) {
      return null;
    }

    return parsed.location;
  } catch {
    return null;
  }
}

function writePublicCurrentLocationCache(location: DeliveryLocation): void {
  if (typeof window === "undefined") return;

  const entry: PublicCurrentLocationCacheEntry = {
    fetchedAt: Date.now(),
    location,
  };

  try {
    window.sessionStorage.setItem(
      PUBLIC_CURRENT_LOCATION_CACHE_KEY,
      JSON.stringify(entry),
    );
  } catch {
    // A storage restriction should never block selecting a location.
  }
}

function writeSharedCurrentLocationCache(location: DeliveryLocation): void {
  if (typeof window === "undefined") return;

  const latitude = Number(location.latitude);
  const longitude = Number(location.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

  const entry: SharedHomeLocationCacheEntry = {
    fetchedAt: Date.now(),
    source: "current",
    latitude,
    longitude,
    name:
      location.name ||
      location.display_name ||
      "Current location",
  };

  try {
    window.sessionStorage.setItem(
      SHARED_HOME_LOCATION_CACHE_KEY,
      JSON.stringify(entry),
    );
  } catch {
    // Other pages can still obtain location normally if storage is unavailable.
  }
}

async function getDeliverySuggestionsCached(
  query: string,
): Promise<DeliverySuggestionPayload> {
  const key = query.trim().toLowerCase();
  const cached = locationSuggestionCache.get(key);
  if (
    cached &&
    isTimestampFresh(cached.fetchedAt, LOCATION_LOOKUP_CACHE_TTL_MS)
  ) {
    return cached.payload;
  }

  const existingRequest = locationSuggestionRequests.get(key);
  if (existingRequest) return existingRequest;

  const request = suggestDeliveryLocations(query);
  locationSuggestionRequests.set(key, request);

  try {
    const payload = await request;
    locationSuggestionCache.set(key, {
      fetchedAt: Date.now(),
      payload,
    });
    return payload;
  } finally {
    if (locationSuggestionRequests.get(key) === request) {
      locationSuggestionRequests.delete(key);
    }
  }
}

async function getReverseDeliveryLocationCached(
  latitude: number,
  longitude: number,
): Promise<ReverseDeliveryLocationPayload> {
  const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  const cached = reverseLocationCache.get(key);
  if (
    cached &&
    isTimestampFresh(cached.fetchedAt, LOCATION_LOOKUP_CACHE_TTL_MS)
  ) {
    return cached.payload;
  }

  const existingRequest = reverseLocationRequests.get(key);
  if (existingRequest) return existingRequest;

  const request = reverseDeliveryLocation(latitude, longitude);
  reverseLocationRequests.set(key, request);

  try {
    const payload = await request;
    reverseLocationCache.set(key, {
      fetchedAt: Date.now(),
      payload,
    });
    return payload;
  } finally {
    if (reverseLocationRequests.get(key) === request) {
      reverseLocationRequests.delete(key);
    }
  }
}

function loadExternalScript(id: string, src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.getElementById(id) as HTMLScriptElement | null;
    if (existing) {
      if (existing.dataset.loaded === "true") {
        resolve();
        return;
      }
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error(`Unable to load ${src}`)),
        { once: true },
      );
      return;
    }
    const script = document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.addEventListener(
      "load",
      () => {
        script.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    script.addEventListener(
      "error",
      () => reject(new Error(`Unable to load ${src}`)),
      { once: true },
    );
    document.head.appendChild(script);
  });
}

function ensureLeafletStyles(): void {
  if (document.getElementById("public-order-leaflet-css")) return;
  const link = document.createElement("link");
  link.id = "public-order-leaflet-css";
  link.rel = "stylesheet";
  link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
  document.head.appendChild(link);
}

function planPrice(
  item: SubscriptionItem,
  planCode: string,
  customDays: number,
): number {
  const prices = item.plan_prices || {};
  if (planCode === "custom") {
    return (
      numberValue(prices.custom_per_day, item.base_price) *
      Math.max(item.minimum_custom_days || 1, customDays || 1)
    );
  }
  return numberValue(prices[planCode], item.base_price);
}

interface SubscriptionPriceEntry {
  key: string;
  label: string;
  value: number;
  suffix?: string;
}

/**
 * The backend already returns the exact plan codes enabled for a subscription
 * through `allowed_plan_codes`. Keep that list authoritative so a custom-only
 * package never renders Weekly / Monthly / 3 months as ₹0.00 placeholders.
 *
 * The price-key fallback is only for older cached/API payloads that do not yet
 * include allowed_plan_codes.
 */
function subscriptionAllowedPlanCodes(item: SubscriptionItem): string[] {
  const configuredCodes = Array.isArray(item.allowed_plan_codes)
    ? item.allowed_plan_codes
        .map((code) => String(code || "").trim().toLowerCase())
        .filter(Boolean)
    : [];

  if (configuredCodes.length) {
    return Array.from(new Set(configuredCodes));
  }

  const prices = item.plan_prices || {};
  const inferredCodes: string[] = [];

  if (Object.prototype.hasOwnProperty.call(prices, "weekly")) {
    inferredCodes.push("weekly");
  }
  if (Object.prototype.hasOwnProperty.call(prices, "monthly")) {
    inferredCodes.push("monthly");
  }
  if (Object.prototype.hasOwnProperty.call(prices, "three_months")) {
    inferredCodes.push("three_months");
  }
  if (Object.prototype.hasOwnProperty.call(prices, "custom_per_day")) {
    inferredCodes.push("custom");
  }

  // Preserve compatibility with old records that contain neither field.
  return inferredCodes.length
    ? inferredCodes
    : ["weekly", "monthly", "three_months"];
}

function subscriptionPriceEntries(
  item: SubscriptionItem,
): SubscriptionPriceEntry[] {
  const prices = item.plan_prices || {};
  const allowedCodes = new Set(subscriptionAllowedPlanCodes(item));

  const entries: SubscriptionPriceEntry[] = [
    {
      key: "weekly",
      label: "Weekly",
      value: numberValue(prices.weekly, item.base_price),
    },
    {
      key: "monthly",
      label: "Monthly",
      value: numberValue(prices.monthly, item.base_price),
    },
    {
      key: "three_months",
      label: "3 months",
      value: numberValue(prices.three_months, item.base_price),
    },
    {
      key: "custom",
      label: "Custom",
      value: numberValue(prices.custom_per_day, item.base_price),
      suffix: "/day",
    },
  ];

  return entries.filter((entry) => allowedCodes.has(entry.key));
}

function subscriptionScheduleSlides(
  item: SubscriptionItem,
): SubscriptionScheduleEntry[] {
  const schedule = item.content_schedule;
  const excludedWeekdays = new Set(
    (item.delivery_exclusions?.excluded_weekdays || ["sunday"]).map((value) =>
      String(value).toLowerCase(),
    ),
  );
  const excludedDates = new Set(
    (item.delivery_exclusions?.excluded_dates || []).map((row) => row.date),
  );
  const weekdays = (schedule?.weekday_entries || [])
    .filter(
      (entry) =>
        entry.is_active &&
        !excludedWeekdays.has(String(entry.weekday || "").toLowerCase()),
    )
    .sort(
      (left, right) =>
        Number(left.weekday_index ?? 99) - Number(right.weekday_index ?? 99),
    );
  const exactDates = (schedule?.date_entries || [])
    .filter(
      (entry) =>
        entry.is_active &&
        Boolean(entry.schedule_date) &&
        !excludedDates.has(String(entry.schedule_date)),
    )
    .sort((left, right) =>
      String(left.schedule_date).localeCompare(String(right.schedule_date)),
    );
  return [...weekdays, ...exactDates];
}

function subscriptionScheduleLabel(entry: SubscriptionScheduleEntry): string {
  if (entry.scope === "date" && entry.schedule_date) {
    const value = new Date(`${entry.schedule_date}T00:00:00`);
    return `Special · ${value.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  }
  const weekday = String(entry.weekday || "Weekly menu");
  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

function PublicSubscriptionReferenceCard({
  item,
  currencySymbol,
  selectedSubscription,
  eager,
  highPriority,
  onSubscribe,
  onViewSubscription,
  onChangeQuantity,
}: {
  item: SubscriptionItem;
  currencySymbol: string;
  selectedSubscription?: CheckoutSelection;
  eager: boolean;
  highPriority: boolean;
  onSubscribe: () => void;
  onViewSubscription: () => void;
  onChangeQuantity: (delta: number) => void;
}) {
  const scheduleSlides = useMemo(
    () => subscriptionScheduleSlides(item),
    [item],
  );

  const fallbackSlide = useMemo<SubscriptionScheduleEntry>(
    () => ({
      id: `${item.id}-subscription-image`,
      scope: "weekday",
      title: item.name,
      description: item.description,
      image_url: item.image_url,
      is_active: true,
    }),
    [item],
  );

  const slides = scheduleSlides.length ? scheduleSlides : [fallbackSlide];

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const [detailEntry, setDetailEntry] =
    useState<SubscriptionScheduleEntry | null>(null);
  const [detailAnchorTop, setDetailAnchorTop] = useState<number | null>(null);

  useEffect(() => {
    setActiveIndex(0);
    setIsPaused(false);
    setDetailsExpanded(false);
    setDetailEntry(null);
    setDetailAnchorTop(null);
  }, [item.id]);

  useEffect(() => {
    if (!detailEntry || typeof document === "undefined") return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDetailEntry(null);
        setDetailAnchorTop(null);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detailEntry]);

  const autoSlideIndexes = useMemo(() => {
    const weekdayIndexes = slides
      .map((slide, index) => (slide.scope === "weekday" ? index : -1))
      .filter((index) => index >= 0);

    return weekdayIndexes.length
      ? weekdayIndexes
      : slides.map((_, index) => index);
  }, [slides]);

  useEffect(() => {
    if (autoSlideIndexes.length < 2 || isPaused) return undefined;

    const intervalId = window.setInterval(() => {
      setActiveIndex((current) => {
        const currentPosition = autoSlideIndexes.indexOf(current);
        const nextPosition =
          currentPosition >= 0
            ? (currentPosition + 1) % autoSlideIndexes.length
            : 0;

        return autoSlideIndexes[nextPosition];
      });
    }, 3600);

    return () => window.clearInterval(intervalId);
  }, [autoSlideIndexes, isPaused, item.id]);

  const visibleIndex = Math.min(activeIndex, slides.length - 1);
  const active = slides[visibleIndex];
  const imageUrl = active.image_url || item.image_url;
  const priceEntries = subscriptionPriceEntries(item);
  const primaryPrice = priceEntries.find((entry) => entry.key === "monthly") || priceEntries[0];

  const openEntryDetails = (
    entry: SubscriptionScheduleEntry,
    index: number,
    trigger?: HTMLElement | null,
  ) => {
    setActiveIndex(index);

    if (typeof window !== "undefined" && trigger) {
      const rect = trigger.getBoundingClientRect();
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0;
      const desiredCenter = rect.top + rect.height / 2;
      const minimumCenter = 185;
      const maximumCenter = Math.max(minimumCenter, viewportHeight - 185);

      setDetailAnchorTop(
        Math.min(Math.max(desiredCenter, minimumCenter), maximumCenter),
      );
    } else {
      setDetailAnchorTop(null);
    }

    setDetailEntry(entry);
  };

  return (
    <article
      className={`public-order-subscription-card public-order-subscription-reference-card public-order-subscription-commerce-card ${detailsExpanded ? "public-order-subscription-expanded " : ""}${selectedSubscription ? "selected" : ""}`}
    >
      <div className="public-order-subscription-main">
        <div className="public-order-subscription-media">
          <div
            className="public-order-subscription-carousel"
            aria-label={`${item.name} schedule carousel`}
            aria-live={isPaused ? "polite" : "off"}
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onFocusCapture={() => setIsPaused(true)}
            onBlurCapture={(event) => {
              if (
                !event.currentTarget.contains(
                  event.relatedTarget as Node | null,
                )
              ) {
                setIsPaused(false);
              }
            }}
          >

            {imageUrl ? (
              <img
                key={active.id}
                className="public-order-subscription-carousel-image"
                src={assetUrl(imageUrl)}
                alt={active.title || item.name}
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                fetchPriority={highPriority ? "high" : "auto"}
              />
            ) : (
              <span
                className="public-order-subscription-carousel-placeholder"
                aria-hidden="true"
              >
                🥤
              </span>
            )}

            <span className="public-order-subscription-image-badge">
              {item.unit_label || "Subscription"}
            </span>

            <div className="public-order-subscription-carousel-caption">
              <span className="public-order-subscription-carousel-label">
                {subscriptionScheduleLabel(active)}
              </span>
              <span className="public-order-subscription-carousel-title">
                {active.title || item.name}
              </span>
            </div>

            {slides.length > 1 ? (
              <div
                className="public-order-subscription-carousel-dots"
                aria-label={`Choose an image for ${item.name}`}
              >
                {slides.map((slide, index) => (
                  <button
                    className={`public-order-subscription-carousel-dot ${
                      index === visibleIndex ? "active" : ""
                    }`}
                    type="button"
                    aria-label={`Show ${subscriptionScheduleLabel(slide)}`}
                    aria-current={
                      index === visibleIndex ? "true" : undefined
                    }
                    onClick={() => setActiveIndex(index)}
                    key={slide.id}
                  />
                ))}
              </div>
            ) : null}
          </div>
          <div className="public-order-subscription-media-action">
            {selectedSubscription ? (
              <div className="public-order-quantity-control" aria-label={`${item.name} quantity`}>
                <button type="button" aria-label={`Decrease ${item.name} quantity`} onClick={() => onChangeQuantity(-1)}>−</button>
                <span className="public-order-quantity-value">{selectedSubscription.quantity}</span>
                <button type="button" aria-label={`Increase ${item.name} quantity`} disabled={selectedSubscription.quantity >= 25} onClick={() => onChangeQuantity(1)}>+</button>
              </div>
            ) : (
              <button className="public-order-action" type="button" onClick={onSubscribe}>SUBSCRIBE</button>
            )}
          </div>
        </div>

        <div className="public-order-subscription-commerce-summary">
          <div className="public-order-subscription-commerce-price-row">
            <strong>{primaryPrice ? money(currencySymbol, primaryPrice.value) : money(currencySymbol, item.base_price)}</strong>
            <span>{primaryPrice?.label || "Subscription"}</span>
          </div>
          <div className="public-order-subscription-commerce-detail-row">
            <span>{scheduleSlides.length ? `${scheduleSlides.length} days` : "Flexible"}</span>
            <button type="button" onClick={onViewSubscription}>View More</button>
          </div>
          <h3>{item.name}</h3>
          <p>{item.unit_label || "Subscription"}</p>
          <span className="public-order-subscription-commerce-tag">{priceEntries.length} {priceEntries.length === 1 ? "plan" : "plans"}</span>
        </div>

        <div className="public-order-subscription-body">
          <h4>{item.name}</h4>

          <div className="public-order-subscription-day-menu">
            <h5 className="public-order-subscription-daily-heading">
              Daily menu
            </h5>

            <ul
              className="public-order-subscription-day-list"
              style={{
                gridTemplateRows: `repeat(${Math.max(
                  slides.length,
                  1,
                )}, minmax(0, 1fr))`,
              }}
            >
              {slides.map((slide, index) => {
                const menuText = (slide.title || item.name).trim();
                const dayLabel = subscriptionScheduleLabel(slide);
                const isActive = index === visibleIndex;

                return (
                  <li
                    className={`public-order-subscription-day-row${
                      isActive ? " active" : ""
                    }`}
                    key={`${slide.id}-menu`}
                    aria-current={isActive ? "true" : undefined}
                    onClick={() => {
                      setActiveIndex(index);
                      setIsPaused(true);
                    }}
                  >
                    <strong className="public-order-subscription-day-label">
                      {dayLabel}
                    </strong>

                    <button
                      className="public-order-subscription-day-view-button"
                      type="button"
                      aria-label={`View ${dayLabel} menu details`}
                      aria-haspopup="dialog"
                      onClick={(event) => {
                        event.stopPropagation();
                        setIsPaused(true);
                        openEntryDetails(slide, index, event.currentTarget);
                      }}
                      title={menuText}
                    >
                      View details
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>

      <div className="public-order-subscription-bottom">
        <div
          className={`public-order-subscription-prices${
            priceEntries.length === 1 ? " public-order-subscription-prices-single" : ""
          }`}
        >
          {priceEntries.map((entry) => (
            <div
              className={`public-order-subscription-price${
                entry.key === "custom" ? " public-order-subscription-price-custom" : ""
              }`}
              key={entry.key}
            >
              <span>{entry.label}</span>
              <strong>
                {money(currencySymbol, entry.value)}
                {entry.suffix ? (
                  <small className="public-order-subscription-price-suffix">
                    {entry.suffix}
                  </small>
                ) : null}
              </strong>
            </div>
          ))}

          <div className="public-order-subscription-actions">
            {selectedSubscription ? (
              <div
                className="public-order-quantity-control"
                aria-label={`${item.name} quantity`}
              >
                <button
                  type="button"
                  aria-label={`Decrease ${item.name} quantity`}
                  onClick={() => onChangeQuantity(-1)}
                >
                  −
                </button>

                <span
                  className="public-order-quantity-value"
                  aria-live="polite"
                >
                  {selectedSubscription.quantity}
                </span>

                <button
                  type="button"
                  aria-label={`Increase ${item.name} quantity`}
                  disabled={selectedSubscription.quantity >= 25}
                  onClick={() => onChangeQuantity(1)}
                >
                  +
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="public-order-action"
                onClick={onSubscribe}
              >
                Subscribe
              </button>
            )}
          </div>
        </div>
      </div>

      {detailEntry && typeof document !== "undefined"
        ? createPortal(
            <div
              className="public-order-subscription-detail-overlay"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setDetailEntry(null);
                  setDetailAnchorTop(null);
                }
              }}
            >
              <section
                className="public-order-subscription-detail-card"
                style={
                  detailAnchorTop !== null
                    ? { top: `${detailAnchorTop}px` }
                    : undefined
                }
                role="dialog"
                aria-modal="true"
                aria-label={`${subscriptionScheduleLabel(
                  detailEntry,
                )} menu details`}
              >
                <div className="public-order-subscription-detail-header">
                  <div>
                    <span>Daily menu</span>
                    <strong>{subscriptionScheduleLabel(detailEntry)}</strong>
                  </div>

                  <button
                    className="public-order-subscription-detail-close"
                    type="button"
                    aria-label="Close menu details"
                    onClick={() => {
                      setDetailEntry(null);
                      setDetailAnchorTop(null);
                    }}
                  >
                    ×
                  </button>
                </div>

                <div className="public-order-subscription-detail-layout">
                  <div className="public-order-subscription-detail-image-wrap">
                    {detailEntry.image_url || item.image_url ? (
                      <img
                        className="public-order-subscription-detail-image"
                        src={assetUrl(detailEntry.image_url || item.image_url)}
                        alt={`${subscriptionScheduleLabel(detailEntry)} - ${
                          detailEntry.title || item.name
                        }`}
                        loading="eager"
                        decoding="async"
                      />
                    ) : (
                      <div
                        className="public-order-subscription-detail-image-placeholder"
                        aria-hidden="true"
                      >
                        🥤
                      </div>
                    )}

                    <span className="public-order-subscription-detail-day-badge">
                      {subscriptionScheduleLabel(detailEntry)}
                    </span>
                  </div>

                  <div className="public-order-subscription-detail-content">
                    <span>
                      Included on {subscriptionScheduleLabel(detailEntry)}
                    </span>
                    <p>{(detailEntry.title || item.name).trim()}</p>
                    {detailEntry.description?.trim() ? (
                      <small>{detailEntry.description.trim()}</small>
                    ) : null}
                  </div>
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </article>
  );
}

function displayDate(value: string): string {
  if (!value) return "Not available";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function ProductImage({
  src,
  alt,
}: {
  src: string;
  alt: string;
}) {
  return src ? (
    <img
      src={assetUrl(src)}
      alt={alt}
      loading="lazy"
      decoding="async"
    />
  ) : (
    <span className="public-order-product-placeholder" aria-hidden="true">
      🥤
    </span>
  );
}

function LocationMap({
  latitude,
  longitude,
  onChange,
  onError,
}: {
  latitude: number | null;
  longitude: number | null;
  onChange: (latitude: number, longitude: number) => void;
  onError: (message: string) => void;
}) {
  const nodeRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<LeafletMarker | null>(null);
  const [ready, setReady] = useState(Boolean(window.L));

  useEffect(() => {
    if (window.L) {
      setReady(true);
      return;
    }
    ensureLeafletStyles();
    void loadExternalScript(
      "public-order-leaflet-js",
      "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js",
    )
      .then(() => setReady(true))
      .catch(() =>
        onError(
          "The map could not load. You can still use current location and enter the address.",
        ),
      );
  }, [onError]);

  useEffect(() => {
    if (!ready || !window.L || !nodeRef.current || mapRef.current) return;
    const map = window.L.map(nodeRef.current).setView(
      [latitude ?? DEFAULT_LATITUDE, longitude ?? DEFAULT_LONGITUDE],
      latitude !== null && longitude !== null ? 15 : 11,
    );
    window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }).addTo(map);
    map.on("click", (event) => {
      onChange(
        Number(event.latlng.lat.toFixed(6)),
        Number(event.latlng.lng.toFixed(6)),
      );
    });
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [ready, onChange]);

  useEffect(() => {
    if (
      !ready ||
      !window.L ||
      !mapRef.current ||
      latitude === null ||
      longitude === null
    ) {
      return;
    }
    const coordinates: [number, number] = [latitude, longitude];
    if (!markerRef.current) {
      markerRef.current = window.L.marker(coordinates).addTo(mapRef.current);
    } else {
      markerRef.current.setLatLng(coordinates);
    }
    mapRef.current.setView(coordinates, 16);
  }, [latitude, longitude, ready]);

  return (
    <div
      ref={nodeRef}
      className="public-order-map"
      role="application"
      aria-label="Select delivery point on map"
    />
  );
}

export function PublicOrderPage() {
  const navigate = useNavigate();
  const checkoutRef = useRef<HTMLElement>(null);
  const initialCatalogEntry = useMemo(
    () => readPublicCatalogCache(false),
    [],
  );
  const initialCatalog = initialCatalogEntry?.payload ?? null;

  const [catalog, setCatalog] = useState<CatalogPayload | null>(initialCatalog);
  const [activeJuiceDetails, setActiveJuiceDetails] = useState<{ category: JuiceCategory; item: JuiceItem } | null>(null);
  const [visibleJuiceCounts, setVisibleJuiceCounts] = useState<Record<string, number>>({});
  const [visibleSubscriptionCount, setVisibleSubscriptionCount] =
    useState(CATALOG_PAGE_SIZE);
  const [customer, setCustomer] = useState<CustomerForm>(INITIAL_CUSTOMER);
  const [address, setAddress] = useState<AddressForm>(INITIAL_ADDRESS);
  const [selections, setSelections] = useState<CheckoutSelection[]>([]);
  const [availability, setAvailability] = useState<AvailabilityPayload | null>(
    null,
  );
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(!initialCatalog);
  const [checking, setChecking] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [addingCartItemId, setAddingCartItemId] = useState("");
  const [locating, setLocating] = useState(false);
  const [resolvingLocation, setResolvingLocation] = useState(false);
  const [locationQuery, setLocationQuery] = useState("");
  const [locationSuggestions, setLocationSuggestions] = useState<
    DeliveryLocation[]
  >([]);
  const [loadingLocationSuggestions, setLoadingLocationSuggestions] =
    useState(false);
  const locationSearchTimer = useRef<number | null>(null);
  const skipNextLocationSearch = useRef(false);
  const locationResolveRequest = useRef(0);
  const locationSuggestionRequestRef = useRef(0);
  const catalogRequestIdRef = useRef(0);
  const backgroundCatalogRefreshRef = useRef(false);
  const catalogSignatureRef = useRef(
    initialCatalogEntry?.signature ||
      (initialCatalog ? catalogSignature(initialCatalog) : ""),
  );
  const csrfTokenRef = useRef(initialCatalog?.csrf_token || "");
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<PublicCoupon | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [pendingPayment, setPendingPayment] = useState<PendingPayment | null>(
    null,
  );
  const [confirmedOrderToken, setConfirmedOrderToken] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState<PublicOrder | null>(
    null,
  );

  const currencySymbol = catalog?.currency_symbol || "₹";

  const selectedItemsByKey = useMemo(() => {
    const lookup = new Map<string, CheckoutSelection>();
    selections.forEach((selection) => {
      lookup.set(`${selection.kind}:${selection.item_id}`, selection);
    });
    return lookup;
  }, [selections]);

  const catalogMetrics = useMemo(() => {
    const juiceCategories = catalog?.juice_categories || [];
    const subscriptionCategories = catalog?.subscription_categories || [];

    const juiceCount = juiceCategories.reduce(
      (total, category) => total + category.items.length,
      0,
    );
    const subscriptionCount = subscriptionCategories.reduce(
      (total, category) => total + category.items.length,
      0,
    );

    return {
      hasJuices: juiceCount > 0,
      hasSubscriptions: subscriptionCount > 0,
      juiceCount,
      subscriptionCount,
    };
  }, [catalog]);

  const visibleJuiceCategories = useMemo(
    () =>
      prioritizePublicOfferCategories(
        sortCatalogCategoriesBySerial(catalog?.juice_categories),
      ).map((category) => ({
        ...category,
        totalItemCount: category.items.length,
        items: category.items.slice(
          0,
          visibleJuiceCounts[String(category.id)] || CATALOG_PAGE_SIZE,
        ),
      })),
    [catalog?.juice_categories, visibleJuiceCounts],
  );

  const visibleSubscriptionCategories = useMemo(
    () =>
      limitCatalogCategories(
        prioritizePublicOfferCategories(
          sortCatalogCategoriesBySerial(catalog?.subscription_categories),
        ),
        visibleSubscriptionCount,
      ),
    [catalog?.subscription_categories, visibleSubscriptionCount],
  );

  const selectedUnitCount = useMemo(
    () =>
      selections.reduce(
        (total, item) => total + item.quantity,
        0,
      ),
    [selections],
  );

  const estimatedSubtotal = useMemo(
    () =>
      selections.reduce((total, item) => {
        const unitPrice =
          item.kind === "subscription" && item.subscription
            ? planPrice(
                item.subscription,
                item.plan_code,
                item.custom_days,
              )
            : item.price;
        return total + unitPrice * item.quantity;
      }, 0),
    [selections],
  );

  const applyCatalogResult = useCallback(
    (payload: CatalogPayload, silent = false) => {
      if (payload.csrf_token) {
        csrfTokenRef.current = payload.csrf_token;
      }

      const signature = catalogSignature(payload);
      if (catalogSignatureRef.current === signature) {
        return false;
      }

      catalogSignatureRef.current = signature;

      if (silent) {
        startTransition(() => setCatalog(payload));
      } else {
        setCatalog(payload);
      }

      return true;
    },
    [],
  );

  const loadCatalog = useCallback(
    async ({
      forceRefresh = false,
      silent = false,
    }: {
      forceRefresh?: boolean;
      silent?: boolean;
    } = {}) => {
      const requestId = ++catalogRequestIdRef.current;

      if (!forceRefresh) {
        const cached = readPublicCatalogCache(true);
        if (cached) {
          applyCatalogResult(cached.payload, silent);
          setLoading(false);
          return cached.payload;
        }
      }

      if (!silent && !catalogSignatureRef.current) {
        setLoading(true);
      }

      try {
        const payload = await requestPublicCatalogOnce();
        if (requestId !== catalogRequestIdRef.current) return null;

        applyCatalogResult(payload, silent);
        return payload;
      } catch (error) {
        if (
          requestId === catalogRequestIdRef.current &&
          !catalogSignatureRef.current
        ) {
          setNotice({
            kind: "error",
            text:
              error instanceof Error
                ? error.message
                : "Unable to load the catalogue.",
          });
        }
        return null;
      } finally {
        if (requestId === catalogRequestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [applyCatalogResult],
  );

  useEffect(() => {
    if (initialCatalogEntry) {
      if (
        Date.now() - lastPublicCatalogRequestAt >=
        PUBLIC_CATALOG_RETRY_COOLDOWN_MS
      ) {
        void loadCatalog({
          forceRefresh: true,
          silent: true,
        });
      }
    } else {
      void loadCatalog();
    }

    return () => {
      catalogRequestIdRef.current += 1;
    };
  }, [initialCatalogEntry, loadCatalog]);

  useEffect(() => {
    const refreshVisibleCatalog = async () => {
      if (
        document.visibilityState !== "visible" ||
        backgroundCatalogRefreshRef.current ||
        Date.now() - lastPublicCatalogRequestAt <
          PUBLIC_CATALOG_RETRY_COOLDOWN_MS
      ) {
        return;
      }

      backgroundCatalogRefreshRef.current = true;
      try {
        await loadCatalog({
          forceRefresh: true,
          silent: true,
        });
      } finally {
        backgroundCatalogRefreshRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void refreshVisibleCatalog();
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== PUBLIC_CATALOG_CACHE_KEY || !event.newValue) return;

      publicCatalogMemoryCache = undefined;
      const cached = readPublicCatalogCache(false);
      if (cached) {
        applyCatalogResult(cached.payload, true);
      }
    };

    const intervalId = window.setInterval(
      () => void refreshVisibleCatalog(),
      PUBLIC_CATALOG_BACKGROUND_REFRESH_MS,
    );

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", refreshVisibleCatalog);
    window.addEventListener("storage", handleStorage);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", refreshVisibleCatalog);
      window.removeEventListener("storage", handleStorage);
    };
  }, [applyCatalogResult, loadCatalog]);

  useEffect(() => {
    const requestId = ++locationSuggestionRequestRef.current;

    if (locationSearchTimer.current !== null) {
      window.clearTimeout(locationSearchTimer.current);
    }

    if (skipNextLocationSearch.current) {
      skipNextLocationSearch.current = false;
      setLoadingLocationSuggestions(false);
      return;
    }

    const query = locationQuery.trim();
    if (query.length < 2) {
      setLocationSuggestions([]);
      setLoadingLocationSuggestions(false);
      return;
    }

    locationSearchTimer.current = window.setTimeout(() => {
      setLoadingLocationSuggestions(true);

      getDeliverySuggestionsCached(query)
        .then((response) => {
          if (requestId !== locationSuggestionRequestRef.current) return;
          setLocationSuggestions(response.suggestions || []);
        })
        .catch(() => {
          if (requestId === locationSuggestionRequestRef.current) {
            setLocationSuggestions([]);
          }
        })
        .finally(() => {
          if (requestId === locationSuggestionRequestRef.current) {
            setLoadingLocationSuggestions(false);
          }
        });
    }, 300);

    return () => {
      if (locationSearchTimer.current !== null) {
        window.clearTimeout(locationSearchTimer.current);
      }
    };
  }, [locationQuery]);

  function setCustomerField<K extends keyof CustomerForm>(
    key: K,
    value: CustomerForm[K],
  ) {
    setCustomer((current) => ({ ...current, [key]: value }));
    if (key === "full_name") {
      setAddress((current) => ({
        ...current,
        recipient_name:
          current.recipient_name === "" ||
          current.recipient_name === customer.full_name
            ? value
            : current.recipient_name,
      }));
    }
    if (key === "email") {
      setAvailability(null);
      setAppliedCoupon(null);
      setPendingPayment(null);
    }
    if (key === "phone") {
      setAddress((current) => ({
        ...current,
        phone:
          current.phone === "" || current.phone === customer.phone
            ? value
            : current.phone,
      }));
    }
  }

  function setAddressField<K extends keyof AddressForm>(
    key: K,
    value: AddressForm[K],
  ) {
    setAddress((current) => ({ ...current, [key]: value }));
  }

  const applyDeliveryLocation = useCallback(
    (location: DeliveryLocation, source: "current_location" | "map_pin" | "place_search") => {
      const latitude = Number(Number(location.latitude).toFixed(6));
      const longitude = Number(Number(location.longitude).toFixed(6));
      const addressPatch = addressPatchFromLocation(location);
      const displayName =
        location.display_name ||
        location.name ||
        `${latitude}, ${longitude}`;

      setAddress((current) => ({
        ...current,
        ...addressPatch,
        latitude,
        longitude,
      }));
      skipNextLocationSearch.current = true;
      setLocationQuery(displayName);
      setLocationSuggestions([]);
      setAvailability(null);
      setAppliedCoupon(null);
      setPendingPayment(null);
      if (source === "current_location") {
        writePublicCurrentLocationCache(location);
        writeSharedCurrentLocationCache(location);
      }

      setNotice({
        kind: "info",
        text:
          source === "current_location"
            ? "Current location found and the delivery address was filled automatically. Please verify the address before payment."
            : source === "place_search"
              ? "Selected place and delivery address were filled automatically. You can fine-tune the pin on the map."
              : "Map pin updated and the delivery address was refreshed automatically. Please verify the address.",
      });
    },
    [],
  );

  const resolveCoordinates = useCallback(
    async (
      latitude: number,
      longitude: number,
      source: "current_location" | "map_pin" | "place_search",
    ) => {
      const requestId = ++locationResolveRequest.current;
      const normalizedLatitude = Number(latitude.toFixed(6));
      const normalizedLongitude = Number(longitude.toFixed(6));

      setAddress((current) => ({
        ...current,
        latitude: normalizedLatitude,
        longitude: normalizedLongitude,
      }));
      setAvailability(null);
      setAppliedCoupon(null);
      setPendingPayment(null);
      setResolvingLocation(true);

      try {
        const response = await getReverseDeliveryLocationCached(
          normalizedLatitude,
          normalizedLongitude,
        );
        if (requestId !== locationResolveRequest.current) return;
        if (response.location) {
          applyDeliveryLocation(response.location, source);
        } else {
          skipNextLocationSearch.current = true;
          setLocationQuery(`${normalizedLatitude}, ${normalizedLongitude}`);
          setLocationSuggestions([]);
          setNotice({
            kind: "info",
            text: "The delivery pin was saved, but the address could not be fetched automatically. Please enter the address below.",
          });
        }
      } catch {
        if (requestId !== locationResolveRequest.current) return;
        skipNextLocationSearch.current = true;
        setLocationQuery(`${normalizedLatitude}, ${normalizedLongitude}`);
        setLocationSuggestions([]);
        setNotice({
          kind: "info",
          text: "The delivery pin was saved, but the address could not be fetched automatically. Please enter the address below.",
        });
      } finally {
        if (requestId === locationResolveRequest.current) {
          setResolvingLocation(false);
        }
      }
    },
    [applyDeliveryLocation],
  );

  function selectLocationSuggestion(location: DeliveryLocation) {
    skipNextLocationSearch.current = true;
    setLocationQuery(
      location.display_name ||
        location.name ||
        `${location.latitude}, ${location.longitude}`,
    );
    setLocationSuggestions([]);

    void resolveCoordinates(
      location.latitude,
      location.longitude,
      "place_search",
    );
  }

  const handleMapError = useCallback((message: string) => {
    setNotice({ kind: "error", text: message });
  }, []);

  function invalidateSelectionAvailability() {
    setAvailability(null);
    setAppliedCoupon(null);
    setPendingPayment(null);
  }

  async function getAuthenticatedSession(): Promise<AuthSessionPayload | null> {
    try {
      const response = await fetch(apiUrl(AUTH_SESSION_PATH), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = (await response
        .json()
        .catch(() => ({}))) as AuthSessionPayload;

      if (!response.ok || !payload.success) return null;
      const identity = await getJwtAuthIdentity();
      if (!identity.authenticated) return null;

      const sessionCsrfToken = String(payload.csrf_token || "").trim();
      if (sessionCsrfToken) csrfTokenRef.current = sessionCsrfToken;
      return payload;
    } catch {
      return null;
    }
  }

  async function navigateToProtectedCatalogue(destination: string) {
    const session = await getAuthenticatedSession();
    navigate(session ? destination : LOGIN_PATH);
  }

  function requireAuthentication(): boolean {
    // The embedded public checkout remains unchanged. Catalogue navigation
    // buttons use navigateToProtectedCatalogue() for the requested login gate.
    return true;
  }

  function selectedItem(kind: ProductKind, itemId: string) {
    return selectedItemsByKey.get(`${kind}:${itemId}`);
  }


  function updateSelectedItem(
    kind: ProductKind,
    itemId: string,
    update: (current: CheckoutSelection) => CheckoutSelection,
  ) {
    if (!requireAuthentication()) return;
    setSelections((current) =>
      current.map((item) =>
        item.kind === kind && item.item_id === itemId ? update(item) : item,
      ),
    );
    invalidateSelectionAvailability();
  }

  function toggleComplimentaryItem(itemId: string, choiceId: string) {
    if (!requireAuthentication()) return;
    const selected = selections.find(
      (item) => item.kind === "subscription" && item.item_id === itemId,
    );
    const subscription = selected?.subscription;
    if (!selected || !subscription) return;

    const currentIds = selected.complimentary_item_ids || [];
    if (currentIds.includes(choiceId)) {
      updateSelectedItem("subscription", itemId, (current) => ({
        ...current,
        complimentary_item_ids: current.complimentary_item_ids.filter(
          (id) => id !== choiceId,
        ),
      }));
      return;
    }

    const choices = subscription.complimentary_choices || [];
    const maximum =
      Number(subscription.complimentary_config?.max_items || 0) > 0
        ? Number(subscription.complimentary_config.max_items)
        : choices.length;
    if (maximum > 0 && currentIds.length >= maximum) {
      setNotice({
        kind: "error",
        text: `Select no more than ${maximum} complimentary item(s) for ${subscription.name}.`,
      });
      return;
    }

    const budget = numberValue(subscription.complimentary_config?.budget, 0);
    const selectedValue = currentIds.reduce((total, id) => {
      const choice = choices.find((row) => row.id === id);
      return total + numberValue(choice?.catalog_price, 0);
    }, 0);
    const nextChoice = choices.find((row) => row.id === choiceId);
    if (
      budget > 0 &&
      selectedValue + numberValue(nextChoice?.catalog_price, 0) > budget
    ) {
      setNotice({
        kind: "error",
        text: `Complimentary choices for ${subscription.name} cannot exceed ${money(
          currencySymbol,
          budget,
        )}.`,
      });
      return;
    }

    updateSelectedItem("subscription", itemId, (current) => ({
      ...current,
      complimentary_item_ids: [...current.complimentary_item_ids, choiceId],
    }));
  }

  function changeSelectionQuantity(
    kind: ProductKind,
    itemId: string,
    delta: number,
  ) {
    if (!requireAuthentication()) return;
    setSelections((current) =>
      current
        .map((item) => {
          if (item.kind !== kind || item.item_id !== itemId) return item;
          const maximum = item.kind === "subscription" ? 25 : 99;
          return {
            ...item,
            quantity: Math.max(0, Math.min(maximum, item.quantity + delta)),
          };
        })
        .filter((item) => item.quantity > 0),
    );
    invalidateSelectionAvailability();
  }

  async function chooseJuice(item: JuiceItem) {
    if (addingCartItemId) return;

    const session = await getAuthenticatedSession();
    if (!session) {
      navigate(LOGIN_PATH);
      return;
    }

    setAddingCartItemId(item.id);

    const readPayload = async (response: Response): Promise<CommerceCartPayload> =>
      (await response.json().catch(() => ({}))) as CommerceCartPayload;

    const fetchCartToken = async (): Promise<string> => {
      const response = await fetch(apiUrl("/react/api/commerce/cart"), {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const payload = await readPayload(response);

      if (response.status === 401) {
        navigate(payload.login_url || LOGIN_PATH);
        throw new Error("AUTH_REQUIRED");
      }
      if (!response.ok || payload.success === false) {
        throw new Error(payload.message || "Unable to load the cart.");
      }

      const token = String(payload.csrf_token || "").trim();
      if (!token) throw new Error("Cart security token is unavailable.");
      csrfTokenRef.current = token;
      return token;
    };

    const addItem = async (csrfToken: string) => {
      const body = new URLSearchParams({
        csrf_token: csrfToken,
        quantity: "1",
      });
      const response = await fetch(
        apiUrl(
          `/react/api/commerce/cart/items/${encodeURIComponent(item.id)}`,
        ),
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
      return { response, payload: await readPayload(response) };
    };

    try {
      let csrfToken =
        String(session.csrf_token || csrfTokenRef.current || "").trim() ||
        (await fetchCartToken());

      let result = await addItem(csrfToken);

      if (result.response.status === 401) {
        navigate(result.payload.login_url || LOGIN_PATH);
        return;
      }

      if (
        (!result.response.ok || result.payload.success === false) &&
        result.payload.code === "CSRF_FAILED"
      ) {
        csrfToken = await fetchCartToken();
        result = await addItem(csrfToken);
      }

      if (!result.response.ok || result.payload.success === false) {
        throw new Error(result.payload.message || "Unable to add this item to the cart.");
      }

      const refreshedToken = String(result.payload.csrf_token || "").trim();
      if (refreshedToken) csrfTokenRef.current = refreshedToken;

      window.dispatchEvent(new Event("cart-updated"));
      navigate(CART_PATH);
    } catch (error) {
      if (error instanceof Error && error.message === "AUTH_REQUIRED") return;

      // If direct cart insertion is unavailable in this deployment, send the
      // customer to the normal juice catalogue where the existing cart flow is used.
      navigate("/juice");
    } finally {
      setAddingCartItemId("");
    }
  }

  function viewJuiceItem(category: JuiceCategory, item: JuiceItem) {
    setActiveJuiceDetails({ category, item });
  }

  useEffect(() => {
    if (!activeJuiceDetails) return;
    const prior = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveJuiceDetails(null);
    };
    window.addEventListener("keydown", onEscape);
    return () => {
      document.body.style.overflow = prior;
      window.removeEventListener("keydown", onEscape);
    };
  }, [activeJuiceDetails]);

  async function chooseSubscription(item: SubscriptionItem) {
    await navigateToProtectedCatalogue(
      `/subscriptions/item/${encodeURIComponent(item.id)}`,
    );
  }

  function useCurrentLocation() {
    const cachedLocation = readPublicCurrentLocationCache();
    if (cachedLocation) {
      applyDeliveryLocation(cachedLocation, "current_location");
      return;
    }

    if (!navigator.geolocation) {
      setNotice({
        kind: "error",
        text: "Current-location access is not supported by this browser.",
      });
      return;
    }

    setLocating(true);
    setNotice({
      kind: "info",
      text: "Detecting your current delivery location…",
    });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        void resolveCoordinates(
          position.coords.latitude,
          position.coords.longitude,
          "current_location",
        ).finally(() => setLocating(false));
      },
      (error) => {
        setLocating(false);
        setNotice({
          kind: "error",
          text:
            error.message ||
            "Unable to detect the current location. Point on the map instead.",
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: LOCATION_CACHE_TTL_MS,
      },
    );
  }

  function selectionsBody(): Array<Record<string, unknown>> {
    return selections.map((selection) => ({
      kind: selection.kind,
      item_id: selection.item_id,
      quantity: selection.quantity,
      plan_code: selection.plan_code,
      custom_days: selection.custom_days,
      start_date: selection.start_date,
      combination_id: selection.combination_id,
      complimentary_item_ids: selection.complimentary_item_ids,
    }));
  }

  async function postJson<T extends ApiErrorPayload>(
    path: string,
    body: Record<string, unknown>,
    publicOrderToken?: string,
  ): Promise<T> {
    const sendRequest = async (token: string) => {
      const response = await fetch(apiUrl(path), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": token,
          ...(publicOrderToken
            ? { "X-Public-Order-Token": publicOrderToken }
            : {}),
        },
        body: JSON.stringify(body),
      });

      const payload = (await response.json().catch(() => ({}))) as T;
      if (payload.csrf_token) {
        csrfTokenRef.current = payload.csrf_token;
      }

      return { response, payload };
    };

    let result = await sendRequest(csrfTokenRef.current);

    if (
      (!result.response.ok || result.payload.success === false) &&
      result.payload.code === "CSRF_FAILED"
    ) {
      const freshCatalog = await requestPublicCatalogOnce();
      applyCatalogResult(freshCatalog, true);
      csrfTokenRef.current = freshCatalog.csrf_token || csrfTokenRef.current;
      result = await sendRequest(csrfTokenRef.current);
    }

    if (!result.response.ok || result.payload.success === false) {
      throw new Error(
        errorMessage(result.payload, "Unable to complete the request."),
      );
    }

    return result.payload;
  }

  function validateAvailabilityRequest(): string | null {
    if (!selections.length) {
      return "Add at least one product first.";
    }
    if (address.latitude === null || address.longitude === null) {
      return "Use current location or point to the delivery location on the map.";
    }
    const subscriptionWithoutPlan = selections.find(
      (item) => item.kind === "subscription" && !item.plan_code,
    );
    if (subscriptionWithoutPlan) {
      return "Select a subscription plan.";
    }
    const subscriptionWithoutCombination = selections.find(
      (item) =>
        item.kind === "subscription" &&
        (item.subscription?.catalog_combinations.length || 0) > 0 &&
        !item.combination_id,
    );
    if (subscriptionWithoutCombination) {
      return "Select a subscription combination.";
    }
    return null;
  }

  async function requestAvailability(
    couponCode: string,
  ): Promise<AvailabilityPayload> {
    return postJson<AvailabilityPayload>(
      `${API_PREFIX}/availability`,
      {
        selections: selectionsBody(),
        latitude: address.latitude,
        longitude: address.longitude,
        coupon_code: couponCode,
        customer: {
          email: customer.email.trim().toLowerCase(),
        },
      },
    );
  }

  async function checkAvailability() {
    if (!requireAuthentication()) return;
    setNotice(null);
    const validationError = validateAvailabilityRequest();
    if (validationError) {
      setNotice({ kind: "error", text: validationError });
      return;
    }

    setChecking(true);
    try {
      const payload = await requestAvailability(
        appliedCoupon?.code || "",
      );
      setAvailability(payload);
      setAppliedCoupon(payload.coupon || null);
      setNotice({
        kind: payload.delivery_available ? "success" : "error",
        text: `${payload.message} ${payload.payment_message || ""}`.trim(),
      });
    } catch (error) {
      setAvailability(null);
      setAppliedCoupon(null);
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to check delivery availability.",
      });
    } finally {
      setChecking(false);
    }
  }

  async function applyCoupon() {
    if (!requireAuthentication()) return;
    setNotice(null);
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setNotice({ kind: "error", text: "Enter a coupon code." });
      return;
    }

    const validationError = validateAvailabilityRequest();
    if (validationError) {
      setNotice({ kind: "error", text: validationError });
      return;
    }

    setApplyingCoupon(true);
    try {
      const couponApiUrl =
        catalog?.coupon_api_url ||
        `${API_PREFIX}/coupon`;

      const payload = await postJson<AvailabilityPayload>(
        couponApiUrl,
        {
          selections: selectionsBody(),
          latitude: address.latitude,
          longitude: address.longitude,
          coupon_code: code,
          customer: {
            email: customer.email.trim().toLowerCase(),
          },
        },
      );
      setAvailability(payload);
      setAppliedCoupon(payload.coupon || null);
      setCouponInput(payload.coupon?.code || code);
      setNotice({
        kind: payload.coupon ? "success" : "info",
        text:
          payload.coupon_message ||
          (payload.coupon
            ? `Coupon ${payload.coupon.code} applied successfully.`
            : "Coupon removed."),
      });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to apply the coupon.",
      });
    } finally {
      setApplyingCoupon(false);
    }
  }

  async function removeCoupon() {
    setApplyingCoupon(true);
    setNotice(null);
    try {
      const validationError = validateAvailabilityRequest();
      if (validationError) {
        setAppliedCoupon(null);
        setCouponInput("");
        setNotice({ kind: "info", text: "Coupon removed." });
        return;
      }
      const couponApiUrl =
        catalog?.coupon_api_url ||
        `${API_PREFIX}/coupon`;

      const payload = await postJson<AvailabilityPayload>(
        couponApiUrl,
        {
          selections: selectionsBody(),
          latitude: address.latitude,
          longitude: address.longitude,
          coupon_code: "",
          customer: {
            email: customer.email.trim().toLowerCase(),
          },
        },
      );
      setAvailability(payload);
      setAppliedCoupon(null);
      setCouponInput("");
      setNotice({ kind: "info", text: "Coupon removed." });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to remove the coupon.",
      });
    } finally {
      setApplyingCoupon(false);
    }
  }

  function validateOrder(): string | null {
    if (!selections.length) return "Add at least one product.";
    if (customer.full_name.trim().length < 2) return "Enter your full name.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(customer.email.trim())) {
      return "Enter a valid email address.";
    }
    if (customer.phone.replace(/\D/g, "").length < 8) {
      return "Enter a valid phone number.";
    }
    if (address.recipient_name.trim().length < 2) {
      return "Enter the recipient name.";
    }
    if (address.phone.replace(/\D/g, "").length < 8) {
      return "Enter the delivery contact number.";
    }
    if (!address.address_line1.trim()) {
      return "Enter house, flat, building, or street.";
    }
    if (!address.city.trim()) return "Enter the city.";
    if (!address.state.trim()) return "Enter the state.";
    if (address.postal_code.trim().length < 4) {
      return "Enter a valid postal code.";
    }
    if (address.latitude === null || address.longitude === null) {
      return "Point to the delivery location on the map.";
    }
    if (!availability?.delivery_available) {
      return "Check delivery availability for the selected items and location.";
    }
    if (!availability.payment_available) {
      return availability.payment_message || "Online payment is unavailable.";
    }
    if (!acceptTerms) {
      return "Accept the delivery, allocation, and payment terms.";
    }
    return null;
  }

  async function ensureRazorpay(): Promise<void> {
    if (window.Razorpay) return;
    await loadExternalScript(
      "public-order-razorpay-js",
      "https://checkout.razorpay.com/v1/checkout.js",
    );
    if (!window.Razorpay) {
      throw new Error("Razorpay Checkout could not be loaded.");
    }
  }

  async function reportPaymentFailure(payment: PendingPayment, reason: string) {
    try {
      await postJson<ApiErrorPayload>(
        `${API_PREFIX}/orders/${payment.order.id}/razorpay/failed`,
        { reason },
        payment.publicOrderToken,
      );
    } catch {
      // The user-facing failure is already shown; reporting is best effort.
    }
  }

  async function verifyPayment(
    payment: PendingPayment,
    response: RazorpaySuccessResponse,
  ) {
    setPlacing(true);
    setNotice({
      kind: "info",
      text: "Verifying the captured payment securely…",
    });
    try {
      const payload = await postJson<VerifyPaymentPayload>(
        `${API_PREFIX}/orders/${payment.order.id}/razorpay/verify`,
        {
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        },
        payment.publicOrderToken,
      );
      setConfirmedOrderToken(payment.publicOrderToken);
      setConfirmedOrder(payload.order);
      setPendingPayment(null);
      setNotice({
        kind: "success",
        text:
          payload.message ||
          "Payment verified and order confirmed successfully.",
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Payment verification failed.",
      });
    } finally {
      setPlacing(false);
    }
  }

  function openRazorpay(payment: PendingPayment) {
    if (!window.Razorpay) {
      setNotice({
        kind: "error",
        text: "Razorpay Checkout is unavailable. Check the browser connection.",
      });
      return;
    }
    const instance = new window.Razorpay({
      key: payment.razorpay.key_id,
      amount: payment.razorpay.amount,
      currency: payment.razorpay.currency,
      name: payment.razorpay.name,
      description: payment.razorpay.description,
      order_id: payment.razorpay.order_id,
      prefill: payment.razorpay.prefill,
      theme: { color: "#cf293d" },
      retry: { enabled: true, max_count: 2 },
      modal: {
        ondismiss: () => {
          setPlacing(false);
          setNotice({
            kind: "info",
            text: "Payment window closed. Your unpaid order is ready to retry.",
          });
        },
      },
      handler: (response: RazorpaySuccessResponse) => {
        void verifyPayment(payment, response);
      },
    }) as {
      open: () => void;
      on?: (
        event: "payment.failed",
        callback: (response: RazorpayFailureResponse) => void,
      ) => void;
    };
    instance.on?.("payment.failed", (response: RazorpayFailureResponse) => {
      const reason =
        response.error?.description ||
        response.error?.reason ||
        "Razorpay payment attempt failed.";
      setPlacing(false);
      setNotice({ kind: "error", text: reason });
      void reportPaymentFailure(payment, reason);
    });
    instance.open();
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!requireAuthentication()) return;
    setNotice(null);
    const validationError = validateOrder();
    if (validationError) {
      setNotice({ kind: "error", text: validationError });
      return;
    }
    setPlacing(true);
    try {
      await ensureRazorpay();
      const payload = await postJson<CreateOrderPayload>(
        `${API_PREFIX}/orders`,
        {
          customer: {
            full_name: customer.full_name.trim(),
            email: customer.email.trim().toLowerCase(),
            phone: customer.phone.trim(),
          },
          address: {
            ...address,
            recipient_name:
              address.recipient_name.trim() || customer.full_name.trim(),
            phone: address.phone.trim() || customer.phone.trim(),
          },
          selections: selectionsBody(),
          coupon_code: appliedCoupon?.code || "",
          expected_total: availability?.totals?.total,
          accept_terms: acceptTerms,
        },
      );
      const expectedAmount = Math.round(
        numberValue(payload.order.total) * 100,
      );
      if (numberValue(payload.razorpay.amount) !== expectedAmount) {
        throw new Error(
          "The Razorpay amount does not match the discounted order total. Refresh and try again.",
        );
      }

      const payment: PendingPayment = {
        order: payload.order,
        publicOrderToken: payload.public_order_token,
        razorpay: payload.razorpay,
      };
      setPendingPayment(payment);
      setNotice({
        kind: "info",
        text: "Order created. Complete payment in the secure Razorpay window.",
      });
      openRazorpay(payment);
    } catch (error) {
      setNotice({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to create the order.",
      });
    } finally {
      setPlacing(false);
    }
  }

  if (confirmedOrder) {
    return (
      <main className="public-order-page">
        
        <div className="public-order-shell">
          <section className="public-order-section public-order-success">
            <div className="public-order-success-icon" aria-hidden="true">
              ✓
            </div>
            <span className="public-order-eyebrow">Payment verified</span>
            <h2>Your order is confirmed</h2>
            <p>
              Thank you, {confirmedOrder.customer_name}. A confirmation message
              is being sent to {confirmedOrder.user_email}. Your delivery will
              use the address selected on this page.
            </p>
            <span className="public-order-success-number">
              {confirmedOrder.order_number}
            </span>
            <div
              className="public-order-summary"
              style={{ maxWidth: 470, margin: "22px auto 0" }}
            >
              <div className="public-order-summary-row">
                <span>Subtotal</span>
                <strong>
                  {money(currencySymbol, confirmedOrder.subtotal)}
                </strong>
              </div>
              {numberValue(confirmedOrder.discount) > 0 ? (
                <div className="public-order-summary-row">
                  <span>
                    Coupon discount
                    {confirmedOrder.coupon_code
                      ? ` (${confirmedOrder.coupon_code})`
                      : ""}
                  </span>
                  <strong>
                    -{money(currencySymbol, confirmedOrder.discount)}
                  </strong>
                </div>
              ) : null}
              <div className="public-order-summary-row">
                <span>Delivery</span>
                <strong>
                  {money(currencySymbol, confirmedOrder.delivery_fee)}
                </strong>
              </div>
              <div className="public-order-summary-row total">
                <span>Total paid</span>
                <strong>{money(currencySymbol, confirmedOrder.total)}</strong>
              </div>
            </div>
            <BillInvoicePanel audience="public" id={confirmedOrder.id} token={confirmedOrderToken} />
            <button
              type="button"
              className="public-order-action secondary"
              style={{ width: "auto", marginTop: 20, paddingInline: 24 }}
              onClick={() => window.location.reload()}
            >
              Place another order
            </button>
          </section>
        </div>
      </main>
    );
  }

  const {
    hasJuices,
    hasSubscriptions,
    juiceCount,
    subscriptionCount,
  } = catalogMetrics;

  return (
    <main className="public-order-page">
      

      <HeroNew />
      <ShopDeliveryLanding />

      <div className="public-order-shell">
        <section className="public-order-section" id="catalogue">
          {loading ? (
            <div className="public-order-loading">
              Loading products…
            </div>
          ) : (
          <>
          <div className="public-order-catalog-block" id="juices">
            <div className="public-order-catalog-block-head">
              <div>
                {/* <h3>Fresh juices</h3>
                <p>Choose a juice and click Buy now to continue below.</p> */}
              </div>
              <span className="public-order-catalog-count">
                {juiceCount} item(s)
              </span>
            </div>
            {hasJuices ? (
              <>
                {visibleJuiceCategories.map((category) => {
                  return (
                  <section
                    className="public-order-category"
                    key={category.id}
                  >
                  <div className="public-order-category-head">
                    <div>
                      <h3 className={isPublicOffersCategory(category) ? "public-order-offers-title-highlight" : undefined}>{category.name}</h3>
                      <p>{category.description}</p>
                    </div>
                    <small>{category.items.length} item(s)</small>
                  </div>
                  <div className="public-order-product-grid public-order-juice-grid">
                    {category.items.map((item) => (
                      <article
                        className={`public-order-product public-order-juice-card ${selectedItem("juice", item.id) ? "selected" : ""}`}
                        key={item.id}
                      >
                        <span
                          className="public-order-juice-favourite"
                          aria-hidden="true"
                        >
                          ♡
                        </span>
                        <div className="public-order-product-image public-order-juice-image">
                          <ProductImage src={item.image_url} alt={item.name} />
                          <span
                            className="public-order-juice-image-size"
                            aria-label={`Size: ${
                              [item.size, item.unit_label]
                                .filter(Boolean)
                                .join(" ") || "Fresh item"
                            }`}
                          >
                            {[item.size, item.unit_label]
                              .filter(Boolean)
                              .join(" ") || "Fresh item"}
                          </span>
                          {item.is_featured ? (
                            <span className="public-order-product-badge">
                              Featured
                            </span>
                          ) : null}
                        </div>

                        <div className="public-order-product-body public-order-juice-body">
                          <h4 className="public-order-juice-name">
                            {item.name}
                          </h4>
                          <div className="public-order-product-meta public-order-juice-size">
                            {[item.size, item.unit_label]
                              .filter(Boolean)
                              .join("-") || "Fresh item"}
                          </div>
                          <PublicJuiceProductDescription
                            value={item.description}
                            fallback="Freshly prepared for you."
                            title={item.name}
                            imageUrl={item.image_url}
                            meta={
                              [item.size, item.unit_label]
                                .filter(Boolean)
                                .join(" ") || "Fresh item"
                            }
                          />
                          <div className="public-order-price-row">
                            {item.compare_price &&
                            item.compare_price > item.price ? (
                              <span className="public-order-compare">
                                {money(currencySymbol, item.compare_price)}
                              </span>
                            ) : null}
                            <span className="public-order-price">
                              {money(currencySymbol, item.price)}
                            </span>
                          </div>

                          {item.compare_price != null && item.compare_price > item.price ? (
                            <span className="public-juice-discount">
                              {money(currencySymbol, item.compare_price - item.price)} OFF
                            </span>
                          ) : null}
                          <span className="public-juice-category-tag">{category.name}</span>
                          <div className="public-order-juice-actions">
                            <button
                              type="button"
                              className="public-order-juice-view"
                              onClick={() => void viewJuiceItem(category, item)}
                            >
                              View Item
                            </button>

                            {selectedItem("juice", item.id) ? (
                              <div
                                className="public-order-quantity-control public-order-juice-quantity"
                                aria-label={`${item.name} quantity`}
                              >
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.name} quantity`}
                                  onClick={() =>
                                    changeSelectionQuantity(
                                      "juice",
                                      item.id,
                                      -1,
                                    )
                                  }
                                >
                                  −
                                </button>
                                <span
                                  className="public-order-quantity-value"
                                  aria-live="polite"
                                >
                                  {selectedItem("juice", item.id)?.quantity}
                                </span>
                                <button
                                  type="button"
                                  aria-label={`Increase ${item.name} quantity`}
                                  disabled={
                                    (selectedItem("juice", item.id)?.quantity ||
                                      0) >= 99
                                  }
                                  onClick={() =>
                                    changeSelectionQuantity(
                                      "juice",
                                      item.id,
                                      1,
                                    )
                                  }
                                >
                                  +
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="public-order-action public-order-juice-action"
                                onClick={() => void chooseJuice(item)}
                                disabled={Boolean(addingCartItemId)}
                              >
                                {addingCartItemId === item.id ? "Adding…" : "Add to Cart"}
                              </button>
                            )}
                          </div>
                        </div>

                        <div
                          className={`public-order-juice-mobile-actions${
                            selectedItem("juice", item.id) ? " has-quantity" : ""
                          }`}
                        >
                          <button
                            type="button"
                            className="public-order-juice-view"
                            onClick={() => void viewJuiceItem(category, item)}
                          >
                            View Item
                          </button>

                          {selectedItem("juice", item.id) ? (
                            <div
                              className="public-order-quantity-control public-order-juice-quantity"
                              aria-label={`${item.name} quantity`}
                            >
                              <button
                                type="button"
                                aria-label={`Decrease ${item.name} quantity`}
                                onClick={() =>
                                  changeSelectionQuantity("juice", item.id, -1)
                                }
                              >
                                −
                              </button>
                              <span
                                className="public-order-quantity-value"
                                aria-live="polite"
                              >
                                {selectedItem("juice", item.id)?.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${item.name} quantity`}
                                disabled={
                                  (selectedItem("juice", item.id)?.quantity || 0) >=
                                  99
                                }
                                onClick={() =>
                                  changeSelectionQuantity("juice", item.id, 1)
                                }
                              >
                                +
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="public-order-action public-order-juice-action"
                              onClick={() => void chooseJuice(item)}
                              disabled={Boolean(addingCartItemId)}
                            >
                              {addingCartItemId === item.id ? "Adding…" : "Add to Cart"}
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="public-order-load-more-row">
                    <span className="public-order-load-more-status">
                      Showing {category.items.length} of {category.totalItemCount} items
                    </span>
                    {category.items.length < category.totalItemCount ? (
                      <button
                        type="button"
                        className="public-order-load-more"
                        onClick={() =>
                          setVisibleJuiceCounts((current) => ({
                            ...current,
                            [String(category.id)]: Math.min(
                              (current[String(category.id)] || CATALOG_PAGE_SIZE) + CATALOG_PAGE_SIZE,
                              category.totalItemCount,
                            ),
                          }))
                        }
                      >
                        Load More
                      </button>
                    ) : null}
                  </div>
                  </section>
                  );
                })}
              </>
            ) : (
              <div className="public-order-empty">
                No active products are available right now.
              </div>
            )}
          </div>

          {SHOW_SUBSCRIPTIONS_ON_HOME && (
          <div className="public-order-catalog-block" id="subscriptions">
            <div className="public-order-catalog-block-head">
              <div>
                <h3>Subscriptions</h3>
                <p>Choose a plan and click Subscribe to continue below.</p>
              </div>
              <span className="public-order-catalog-count">
                {subscriptionCount} plan(s)
              </span>
            </div>
            {hasSubscriptions ? (
              <>
                <div className="public-order-subscription-categories-layout">
                {visibleSubscriptionCategories.map((category, categoryIndex) => {
                  return (
                  <section
                    className={`public-order-category ${
                      category.items.length === 1
                        ? "public-order-subscription-category-single"
                        : "public-order-subscription-category-multi"
                    }`}
                    key={category.id}
                  >
                    <div className="public-order-category-head">
                      <div>
                        <h3 className={isPublicOffersCategory(category) ? "public-order-offers-title-highlight" : undefined}>{category.name}</h3>
                        <p>{category.description}</p>
                      </div>
                    </div>
                    <div className="public-order-product-grid public-order-subscription-grid">
                      {category.items.map((item, itemIndex) => {
                        const selectedSubscription = selectedItem(
                          "subscription",
                          item.id,
                        );

                        return (
                          <PublicSubscriptionReferenceCard
                            key={item.id}
                            item={item}
                            currencySymbol={currencySymbol}
                            selectedSubscription={selectedSubscription}
                            eager={categoryIndex === 0 && itemIndex < 3}
                            highPriority={categoryIndex === 0 && itemIndex === 0}
                            onSubscribe={() => void chooseSubscription(item)}
                            onViewSubscription={() => void navigateToProtectedCatalogue("/subscriptions")}
                            onChangeQuantity={(delta) =>
                              changeSelectionQuantity(
                                "subscription",
                                item.id,
                                delta,
                              )
                            }
                          />
                        );
                      })}
                    </div>
                  </section>
                  );
                })}
                </div>

                {visibleSubscriptionCount < subscriptionCount ? (
                  <div className="public-order-load-more-row">
                    <button
                      type="button"
                      className="public-order-load-more"
                      onClick={() =>
                        setVisibleSubscriptionCount((current) =>
                          Math.min(
                            current + CATALOG_PAGE_SIZE,
                            subscriptionCount,
                          ),
                        )
                      }
                    >
                      Load More
                    </button>
                    <span className="public-order-load-more-status">
                      Showing{" "}
                      {Math.min(
                        visibleSubscriptionCount,
                        subscriptionCount,
                      )}{" "}
                      of {subscriptionCount} plans
                    </span>
                  </div>
                ) : null}
              </>
            ) : (
              <div className="public-order-empty">
                No active subscriptions are available right now.
              </div>
            )}
          </div>
          )}
          </>
          )}
        </section>

        {selections.length ? (
          <section
            className="public-order-section"
            id="delivery-checkout"
            ref={checkoutRef}
          >
            <div className="public-order-section-head">
              <div>
                <h2>Customer, delivery address and payment</h2>
                <p>
                  Enter your customer and address details together, point to the
                  exact location, check nearby delivery, and pay securely.
                </p>
              </div>
              <span className="public-order-number">02</span>
            </div>

            <form onSubmit={placeOrder}>
              <div className="public-order-checkout-grid">
                <aside className="public-order-panel">
                  <h3>Selected items ({selectedUnitCount})</h3>
                  <div className="public-order-selected-list">
                    {selections.map((selected) => {
                      const subscription = selected.subscription;
                      const unitPrice =
                        selected.kind === "subscription" && subscription
                          ? planPrice(
                              subscription,
                              selected.plan_code,
                              selected.custom_days,
                            )
                          : selected.price;
                      const fieldId = `${selected.kind}-${selected.item_id}`;
                      const complimentaryChoices =
                        subscription?.complimentary_choices || [];
                      const complimentaryMaximum =
                        Number(
                          subscription?.complimentary_config?.max_items || 0,
                        ) > 0
                          ? Number(
                              subscription?.complimentary_config?.max_items,
                            )
                          : complimentaryChoices.length;
                      const complimentaryBudget = numberValue(
                        subscription?.complimentary_config?.budget,
                        0,
                      );
                      const selectedComplimentaryValue = (
                        selected.complimentary_item_ids || []
                      ).reduce((total, id) => {
                        const choice = complimentaryChoices.find(
                          (row) => row.id === id,
                        );
                        return total + numberValue(choice?.catalog_price, 0);
                      }, 0);
                      return (
                        <div
                          className="public-order-selected-card"
                          key={fieldId}
                        >
                          <div className="public-order-selected">
                            {selected.image_url ? (
                              <img
                                src={assetUrl(selected.image_url)}
                                alt={selected.name}
                              />
                            ) : (
                              <span className="public-order-selected-placeholder">
                                {selected.kind === "subscription" ? "📦" : "🥤"}
                              </span>
                            )}
                            <div>
                              <strong>{selected.name}</strong>
                              <small>
                                {selected.kind === "subscription"
                                  ? "Subscription plan"
                                  : selected.unit_label || "Product"}
                              </small>
                              <small>
                                {money(currencySymbol, unitPrice)} each ·{" "}
                                {money(
                                  currencySymbol,
                                  unitPrice * selected.quantity,
                                )}
                              </small>
                            </div>
                          </div>

                          <div className="public-order-selected-actions">
                            <div
                              className="public-order-quantity-control"
                              aria-label={`${selected.name} quantity`}
                            >
                              <button
                                type="button"
                                aria-label={`Decrease ${selected.name} quantity`}
                                onClick={() =>
                                  changeSelectionQuantity(
                                    selected.kind,
                                    selected.item_id,
                                    -1,
                                  )
                                }
                              >
                                −
                              </button>
                              <span className="public-order-quantity-value">
                                {selected.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${selected.name} quantity`}
                                disabled={
                                  selected.quantity >=
                                  (selected.kind === "subscription" ? 25 : 99)
                                }
                                onClick={() =>
                                  changeSelectionQuantity(
                                    selected.kind,
                                    selected.item_id,
                                    1,
                                  )
                                }
                              >
                                +
                              </button>
                            </div>
                            <button
                              type="button"
                              className="public-order-remove"
                              onClick={() =>
                                changeSelectionQuantity(
                                  selected.kind,
                                  selected.item_id,
                                  -selected.quantity,
                                )
                              }
                            >
                              Remove
                            </button>
                          </div>

                          {selected.kind === "subscription" && subscription ? (
                            <div className="public-order-subscription-options">
                              <div className="public-order-field">
                                <label htmlFor={`${fieldId}-plan`}>
                                  Subscription plan
                                </label>
                                <select
                                  id={`${fieldId}-plan`}
                                  value={selected.plan_code}
                                  onChange={(event) =>
                                    updateSelectedItem(
                                      selected.kind,
                                      selected.item_id,
                                      (current) => ({
                                        ...current,
                                        plan_code: event.target.value,
                                      }),
                                    )
                                  }
                                >
                                  {subscriptionAllowedPlanCodes(subscription).map(
                                    (planCode) => (
                                      <option key={planCode} value={planCode}>
                                        {title(planCode)} —{" "}
                                        {money(
                                          currencySymbol,
                                          planPrice(
                                            subscription,
                                            planCode,
                                            selected.custom_days,
                                          ),
                                        )}
                                      </option>
                                    ),
                                  )}
                                </select>
                              </div>

                              {selected.plan_code === "custom" ? (
                                <div className="public-order-field">
                                  <label htmlFor={`${fieldId}-custom-days`}>
                                    Number of delivery days
                                  </label>
                                  <input
                                    id={`${fieldId}-custom-days`}
                                    type="number"
                                    min={subscription.minimum_custom_days || 1}
                                    max={365}
                                    value={selected.custom_days}
                                    onChange={(event) =>
                                      updateSelectedItem(
                                        selected.kind,
                                        selected.item_id,
                                        (current) => ({
                                          ...current,
                                          custom_days: Math.max(
                                            subscription.minimum_custom_days ||
                                              1,
                                            Math.min(
                                              365,
                                              Number(event.target.value) || 1,
                                            ),
                                          ),
                                        }),
                                      )
                                    }
                                  />
                                </div>
                              ) : null}

                              <div className="public-order-field">
                                <label>Starting date</label>
                                <div
                                  className="public-order-readonly-value"
                                  aria-label={`Starting date ${displayDate(
                                    selected.start_date,
                                  )}`}
                                >
                                  {displayDate(selected.start_date)}
                                </div>
                              </div>

                              {subscription.catalog_combinations.length > 0 ? (
                                <div className="public-order-field">
                                  <label htmlFor={`${fieldId}-combination`}>
                                    Product options
                                  </label>
                                  <select
                                    id={`${fieldId}-combination`}
                                    value={selected.combination_id}
                                    onChange={(event) =>
                                      updateSelectedItem(
                                        selected.kind,
                                        selected.item_id,
                                        (current) => ({
                                          ...current,
                                          combination_id: event.target.value,
                                        }),
                                      )
                                    }
                                  >
                                    <option value="">Select combination</option>
                                    {subscription.catalog_combinations.map(
                                      (combination) => (
                                        <option
                                          key={combination.id}
                                          value={combination.id}
                                        >
                                          {combination.name}
                                        </option>
                                      ),
                                    )}
                                  </select>
                                </div>
                              ) : null}

                              {complimentaryChoices.length > 0 ? (
                                <div className="public-order-complimentary-selector">
                                  <strong>
                                    Select complimentary items
                                    {complimentaryMaximum > 0
                                      ? ` (${selected.complimentary_item_ids.length}/${complimentaryMaximum})`
                                      : ""}
                                    {complimentaryBudget > 0
                                      ? ` · ${money(
                                          currencySymbol,
                                          selectedComplimentaryValue,
                                        )} of ${money(
                                          currencySymbol,
                                          complimentaryBudget,
                                        )}`
                                      : ""}
                                  </strong>
                                  {complimentaryChoices.map((choice) => {
                                    const checked =
                                      selected.complimentary_item_ids.includes(
                                        choice.id,
                                      );
                                    const limitReached =
                                      !checked &&
                                      complimentaryMaximum > 0 &&
                                      selected.complimentary_item_ids.length >=
                                        complimentaryMaximum;
                                    const exceedsBudget =
                                      !checked &&
                                      complimentaryBudget > 0 &&
                                      selectedComplimentaryValue +
                                        numberValue(choice.catalog_price, 0) >
                                        complimentaryBudget;
                                    const disabled =
                                      limitReached || exceedsBudget;
                                    return (
                                      <label
                                        className={`public-order-complimentary-option ${
                                          disabled ? "disabled" : ""
                                        }`}
                                        key={choice.id}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          disabled={disabled}
                                          onChange={() =>
                                            toggleComplimentaryItem(
                                              selected.item_id,
                                              choice.id,
                                            )
                                          }
                                        />
                                        <span>
                                          {choice.name}
                                          {choice.size
                                            ? ` · ${choice.size}`
                                            : choice.unit_label
                                              ? ` · ${choice.unit_label}`
                                              : ""}
                                        </span>
                                        <small>
                                          {numberValue(
                                            choice.catalog_price,
                                            0,
                                          ) > 0
                                            ? money(
                                                currencySymbol,
                                                choice.catalog_price,
                                              )
                                            : "Complimentary"}
                                        </small>
                                      </label>
                                    );
                                  })}
                                </div>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  <div className="public-order-selection-total">
                    <span>Estimated subtotal</span>
                    <span>{money(currencySymbol, estimatedSubtotal)}</span>
                  </div>

                  <button
                    type="button"
                    className="public-order-action secondary"
                    style={{ marginTop: 14 }}
                    onClick={() =>
                      document
                        .getElementById("catalogue")
                        ?.scrollIntoView({ behavior: "smooth" })
                    }
                  >
                    Add more items
                  </button>
                </aside>

                <div className="public-order-panel">
                  <div className="public-order-location-search">
                    <label htmlFor="public-delivery-location-search">
                      Search delivery location
                    </label>
                    <div className="public-order-location-search-row">
                      <input
                        id="public-delivery-location-search"
                        value={locationQuery}
                        onChange={(event) => {
                          skipNextLocationSearch.current = false;
                          setLocationQuery(event.target.value);
                        }}
                        placeholder="Start typing an area, street, landmark, or place"
                        autoComplete="off"
                        aria-autocomplete="list"
                        aria-expanded={locationSuggestions.length > 0}
                      />
                      <button
                        type="button"
                        className="public-order-location-button"
                        onClick={useCurrentLocation}
                        disabled={locating || resolvingLocation}
                      >
                        {locating ? "Locating…" : "Use current location"}
                      </button>
                    </div>
                    {loadingLocationSuggestions ? (
                      <p className="public-order-location-status">
                        Finding matching places…
                      </p>
                    ) : null}
                    {locationSuggestions.length > 0 ? (
                      <div
                        className="public-order-location-suggestions"
                        role="listbox"
                        aria-label="Suggested delivery locations"
                      >
                        {locationSuggestions.map((suggestion, index) => (
                          <button
                            type="button"
                            className="public-order-location-suggestion"
                            key={`${suggestion.latitude}-${suggestion.longitude}-${index}`}
                            onClick={() => selectLocationSuggestion(suggestion)}
                            role="option"
                            aria-selected="false"
                          >
                            <strong>
                              {suggestion.name || suggestion.display_name}
                            </strong>
                            {suggestion.display_name &&
                            suggestion.display_name !== suggestion.name ? (
                              <span>{suggestion.display_name}</span>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="public-order-map-toolbar">
                    <p>
                      Tap or click the map to move the delivery pin. The address
                      fields below will update automatically.
                    </p>
                  </div>
                  <LocationMap
                    latitude={address.latitude}
                    longitude={address.longitude}
                    onChange={(latitude, longitude) => {
                      void resolveCoordinates(latitude, longitude, "map_pin");
                    }}
                    onError={handleMapError}
                  />
                  {resolvingLocation ? (
                    <p className="public-order-location-status" style={{ marginTop: 9 }}>
                      Fetching address for the selected point…
                    </p>
                  ) : null}
                  <div className="public-order-coordinates">
                    <span className="public-order-coordinate">
                      Latitude:{" "}
                      {address.latitude === null
                        ? "Not selected"
                        : address.latitude.toFixed(6)}
                    </span>
                    <span className="public-order-coordinate">
                      Longitude:{" "}
                      {address.longitude === null
                        ? "Not selected"
                        : address.longitude.toFixed(6)}
                    </span>
                    <span className="public-order-coordinate">
                      Radius: {catalog?.nearby_radius_km || 0} km
                    </span>
                  </div>

                  <div className="public-order-form-heading">
                    <h3>Customer and registration details</h3>
                    <p>
                      Keep using this same form even if you are already
                      registered. After successful payment, your email matches
                      the paid order to the existing account or creates a new
                      customer account. No registration OTP is required.
                    </p>
                  </div>
                  <div className="public-order-embedded-customer">
                    <div className="public-order-field">
                      <label htmlFor="public-full-name">Full name</label>
                      <input
                        id="public-full-name"
                        value={customer.full_name}
                        onChange={(event) =>
                          setCustomerField("full_name", event.target.value)
                        }
                        autoComplete="name"
                        placeholder="Enter your full name"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="public-email">Email address</label>
                      <input
                        id="public-email"
                        type="email"
                        value={customer.email}
                        onChange={(event) =>
                          setCustomerField("email", event.target.value)
                        }
                        autoComplete="email"
                        placeholder="you@example.com"
                      />
                      <span className="public-order-helper">
                        Used to find your account and send confirmation.
                      </span>
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="public-phone">Phone number</label>
                      <input
                        id="public-phone"
                        type="tel"
                        value={customer.phone}
                        onChange={(event) =>
                          setCustomerField("phone", event.target.value)
                        }
                        autoComplete="tel"
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>

                  <div className="public-order-form-heading">
                    <h3>Delivery address</h3>
                    <p>
                      Enter the recipient and complete address for this order.
                    </p>
                  </div>

                  <div className="public-order-address-grid">
                    <div className="public-order-field">
                      <label htmlFor="delivery-recipient">Recipient name</label>
                      <input
                        id="delivery-recipient"
                        value={address.recipient_name}
                        onChange={(event) =>
                          setAddressField("recipient_name", event.target.value)
                        }
                        autoComplete="name"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-phone">Delivery phone</label>
                      <input
                        id="delivery-phone"
                        type="tel"
                        value={address.phone}
                        onChange={(event) =>
                          setAddressField("phone", event.target.value)
                        }
                        autoComplete="tel"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-alt-phone">
                        Alternate phone
                      </label>
                      <input
                        id="delivery-alt-phone"
                        type="tel"
                        value={address.alternate_phone}
                        onChange={(event) =>
                          setAddressField("alternate_phone", event.target.value)
                        }
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-type">Address type</label>
                      <select
                        id="delivery-type"
                        value={address.address_type}
                        onChange={(event) =>
                          setAddressField(
                            "address_type",
                            event.target.value as AddressForm["address_type"],
                          )
                        }
                      >
                        <option value="home">Home</option>
                        <option value="work">Work</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div
                      className="public-order-field"
                      style={{ gridColumn: "1 / -1" }}
                    >
                      <label htmlFor="delivery-line1">
                        House / flat / building / street
                      </label>
                      <input
                        id="delivery-line1"
                        value={address.address_line1}
                        onChange={(event) =>
                          setAddressField("address_line1", event.target.value)
                        }
                        autoComplete="address-line1"
                      />
                    </div>
                    <div
                      className="public-order-field"
                      style={{ gridColumn: "1 / -1" }}
                    >
                      <label htmlFor="delivery-line2">
                        Area / colony / address line 2
                      </label>
                      <input
                        id="delivery-line2"
                        value={address.address_line2}
                        onChange={(event) =>
                          setAddressField("address_line2", event.target.value)
                        }
                        autoComplete="address-line2"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-landmark">Landmark</label>
                      <input
                        id="delivery-landmark"
                        value={address.landmark}
                        onChange={(event) =>
                          setAddressField("landmark", event.target.value)
                        }
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-city">City</label>
                      <input
                        id="delivery-city"
                        value={address.city}
                        onChange={(event) =>
                          setAddressField("city", event.target.value)
                        }
                        autoComplete="address-level2"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-state">State</label>
                      <input
                        id="delivery-state"
                        value={address.state}
                        onChange={(event) =>
                          setAddressField("state", event.target.value)
                        }
                        autoComplete="address-level1"
                      />
                    </div>
                    <div className="public-order-field">
                      <label htmlFor="delivery-postal">Postal code</label>
                      <input
                        id="delivery-postal"
                        value={address.postal_code}
                        onChange={(event) =>
                          setAddressField("postal_code", event.target.value)
                        }
                        autoComplete="postal-code"
                      />
                    </div>
                    <div
                      className="public-order-field"
                      style={{ gridColumn: "1 / -1" }}
                    >
                      <label htmlFor="delivery-country">Country</label>
                      <input
                        id="delivery-country"
                        value={address.country}
                        onChange={(event) =>
                          setAddressField("country", event.target.value)
                        }
                        autoComplete="country-name"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    className="public-order-action secondary"
                    style={{ marginTop: 15 }}
                    onClick={() => void checkAvailability()}
                    disabled={checking}
                  >
                    {checking
                      ? "Checking nearby delivery…"
                      : "Check delivery availability"}
                  </button>

                  {availability ? (
                    <div
                      className={`public-order-availability ${
                        availability.delivery_available
                          ? "available"
                          : "unavailable"
                      }`}
                    >
                      <strong>
                        {availability.delivery_available
                          ? "Delivery available"
                          : "Delivery unavailable"}
                      </strong>
                      <p>{availability.message}</p>
                      {availability.availability.nearest_distance_km !==
                      null ? (
                        <p>
                          Nearest assigned seller:{" "}
                          {availability.availability.nearest_distance_km} km
                        </p>
                      ) : null}
                      <p>{availability.payment_message}</p>
                    </div>
                  ) : null}

                  <div className="public-order-coupon">
                      <div className="public-order-coupon-head">
                        <strong>Coupon Code</strong>
                        <small>
                          {catalog?.active_coupon_count
                            ? `${catalog.active_coupon_count} active coupon${
                                catalog.active_coupon_count === 1 ? "" : "s"
                              }`
                            : "Apply before payment"}
                        </small>
                      </div>

                      <div className="public-order-coupon-form">
                        <input
                          type="text"
                          value={couponInput}
                          placeholder="Enter coupon code"
                          maxLength={40}
                          disabled={applyingCoupon || Boolean(pendingPayment)}
                          onChange={(event) =>
                            setCouponInput(event.target.value.toUpperCase())
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void applyCoupon();
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="public-order-coupon-button"
                          disabled={
                            applyingCoupon ||
                            Boolean(pendingPayment) ||
                            !couponInput.trim()
                          }
                          onClick={() => void applyCoupon()}
                        >
                          {applyingCoupon ? "Applying…" : "Apply"}
                        </button>
                      </div>

                      {appliedCoupon ? (
                        <div className="public-order-coupon-applied">
                          <div>
                            <strong>{appliedCoupon.code} applied</strong>
                            <small>
                              {appliedCoupon.description ||
                                `${appliedCoupon.discount_value}${
                                  appliedCoupon.discount_type === "percentage"
                                    ? "%"
                                    : ` ${currencySymbol}`
                                } discount`}
                            </small>
                          </div>
                          <button
                            type="button"
                            className="public-order-coupon-button secondary"
                            disabled={
                              applyingCoupon || Boolean(pendingPayment)
                            }
                            onClick={() => void removeCoupon()}
                          >
                            Remove
                          </button>
                        </div>
                      ) : null}
                      {!availability ? (
                        <p className="public-order-coupon-help">
                          Select products and a delivery point, then apply the
                          coupon. Applying it will also check delivery
                          availability and calculate the final Razorpay amount.
                        </p>
                      ) : null}
                    </div>

                  {availability?.delivery_available ? (
                    <div className="public-order-summary">
                      <div className="public-order-summary-row">
                        <span>Item subtotal</span>
                        <strong>
                          {money(currencySymbol, availability.totals.subtotal)}
                        </strong>
                      </div>
                      {numberValue(availability.totals.discount) > 0 ? (
                        <div className="public-order-summary-row">
                          <span>
                            Coupon discount
                            {appliedCoupon?.code
                              ? ` (${appliedCoupon.code})`
                              : ""}
                          </span>
                          <strong>
                            -{money(
                              currencySymbol,
                              availability.totals.discount,
                            )}
                          </strong>
                        </div>
                      ) : null}
                      <div className="public-order-summary-row">
                        <span>Delivery fee</span>
                        <strong>
                          {money(
                            currencySymbol,
                            availability.totals.delivery_fee,
                          )}
                        </strong>
                      </div>
                      <div className="public-order-summary-row total">
                        <span>Total</span>
                        <strong>
                          {money(currencySymbol, availability.totals.total)}
                        </strong>
                      </div>
                    </div>
                  ) : null}

                  <label className="public-order-terms">
                    <input
                      type="checkbox"
                      checked={acceptTerms}
                      onChange={(event) => setAcceptTerms(event.target.checked)}
                    />
                    <span>
                      I accept the nearby seller allocation, delivery
                      availability, address, and Razorpay payment terms. Stock
                      is rechecked when the order is created.
                    </span>
                  </label>

                  <button
                    type="submit"
                    className="public-order-action public-order-pay"
                    disabled={
                      placing ||
                      applyingCoupon ||
                      Boolean(pendingPayment) ||
                      !availability?.delivery_available ||
                      !availability.payment_available
                    }
                  >
                    {pendingPayment
                      ? "Payment order ready — use Retry payment below"
                      : placing
                        ? "Preparing secure payment…"
                        : availability?.delivery_available
                          ? `Pay ${money(
                              currencySymbol,
                              availability.totals.total,
                            )} with Razorpay`
                          : "Check delivery before payment"}
                  </button>

                  {pendingPayment ? (
                    <button
                      type="button"
                      className="public-order-action secondary"
                      style={{ marginTop: 10 }}
                      onClick={() => openRazorpay(pendingPayment)}
                      disabled={placing}
                    >
                      Retry payment for {pendingPayment.order.order_number}
                    </button>
                  ) : null}
                </div>
              </div>
            </form>

            {notice ? (
              <div
                className={`public-order-notice ${notice.kind}`}
                role={notice.kind === "error" ? "alert" : "status"}
              >
                {notice.text}
              </div>
            ) : null}
          </section>
        ) : null}

        <div className="public-order-homepage-sections">
          <WhyChoose />
          {/* <DeliveryLocations /> */}
          {/* <DeliveryTimings /> */}
          <HowItWorks />
          <DeliveryLocationsNew />
          <DeliveryTimingsNew />
          <StartJourney />
          <FAQ />
        </div>
      </div>
        {activeJuiceDetails && typeof document !== "undefined"
          ? createPortal(
              <div
                className="public-order-juice-description-modal-backdrop"
                role="presentation"
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) setActiveJuiceDetails(null);
                }}
              >
                <section
                  className="public-order-juice-description-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-label={`${activeJuiceDetails.item.name} product details`}
                >
                  <header className="public-order-juice-description-modal-header">
                    <div className="public-order-juice-description-modal-title">
                      <small>{activeJuiceDetails.category.name}</small>
                      <h3>{activeJuiceDetails.item.name}</h3>
                    </div>
                    <button className="public-order-juice-description-modal-close" type="button" aria-label="Close product details" onClick={() => setActiveJuiceDetails(null)}>×</button>
                  </header>
                  <div className="public-order-juice-description-modal-layout">
                    <div className="public-order-juice-description-modal-media">
                      <ProductImage src={activeJuiceDetails.item.image_url} alt={activeJuiceDetails.item.name} />
                      <span className="public-order-juice-description-modal-size">
                        {[activeJuiceDetails.item.size, activeJuiceDetails.item.unit_label].filter(Boolean).join(" ")}
                      </span>
                    </div>
                    <div className="public-order-juice-description-modal-content">
                      <div className="public-details-price-line">
                        <strong>{money(currencySymbol, activeJuiceDetails.item.price)}</strong>
                        {activeJuiceDetails.item.compare_price != null && activeJuiceDetails.item.compare_price > activeJuiceDetails.item.price ? (
                          <><del>{money(currencySymbol, activeJuiceDetails.item.compare_price)}</del><span>{money(currencySymbol, activeJuiceDetails.item.compare_price - activeJuiceDetails.item.price)} OFF</span></>
                        ) : null}
                      </div>
                      <PublicJuiceBlockRichText value={activeJuiceDetails.item.description} fallback="Freshly prepared for you." />
                      <button type="button" className="public-details-add" disabled={Boolean(addingCartItemId)} onClick={() => { if (activeJuiceDetails) void chooseJuice(activeJuiceDetails.item); }}>
                        {addingCartItemId === activeJuiceDetails.item.id ? "Adding…" : "Add to Cart"}
                      </button>
                    </div>
                  </div>
                </section>
              </div>,
              document.body,
            )
          : null}
    </main>
  );
}

export default PublicOrderPage;
