import "../styles/perf-subscriptions.css";
import {
  memo,
  startTransition,
  type ChangeEvent,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";


import { rememberCatalogLocation, setCurrentLocation } from "../lib/api";
import { getJwtAuthIdentity, notifyJwtAuthChanged } from "../lib/jwtAuth";
import {
  getBrowserCoordinates,
  getDeliveryLocationState,
  LocationApiError,
  setSavedDeliveryLocation,
} from "../lib/locationApi";
import {
  getSubscriptionCatalog,
  subscriptionAssetUrl,
  SubscriptionApiError,
  type SubscriptionCatalogPayload,
  type SubscriptionItem,
} from "../lib/subscriptionApi";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  MapPin,
  Search,
} from "lucide-react";

// Self-contained page styles. No separate SubscriptionsPage.css file is needed.
// Declared once at module scope, so React reuses the same style text on re-renders.


const PUBLIC_ORDER_CATALOG_URL = `${(
  import.meta.env.VITE_API_BASE_URL || ""
).replace(/\/$/, "")}/react/api/public-order/catalog`;

const MOBILE_HEADER_API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || ""
).replace(/\/$/, "");
const MOBILE_HEADER_AUTH_SESSION_API =
  `${MOBILE_HEADER_API_BASE_URL}/react/api/auth/session`;
const MOBILE_HEADER_CART_COUNT_API =
  `${MOBILE_HEADER_API_BASE_URL}/react/api/commerce/cart/count`;
const MOBILE_HEADER_LOGOUT_API =
  `${MOBILE_HEADER_API_BASE_URL}/react/api/auth/logout`;

// Reuse the same Offers artwork convention as the Home page when offer.png
// already exists in src/assets or src/assets/images. The category still works
// without the image because the CSS has an olive fallback.
const SUBSCRIPTION_OFFER_BACKGROUND_IMAGE_MODULES = import.meta.glob(
  [
    "../assets/offer.{png,PNG,jpg,JPG,jpeg,JPEG,webp,WEBP}",
    "../assets/images/offer.{png,PNG,jpg,JPG,jpeg,JPEG,webp,WEBP}",
  ],
  {
    eager: true,
    import: "default",
  },
) as Record<string, string>;

const SUBSCRIPTION_OFFER_BACKGROUND_IMAGE =
  Object.values(SUBSCRIPTION_OFFER_BACKGROUND_IMAGE_MODULES)[0] || "";

type MobileHeaderUser = {
  id: string;
  full_name?: string;
  email: string;
  role: string;
};

type MobileHeaderSessionPayload = {
  success?: boolean;
  authenticated?: boolean;
  user?: MobileHeaderUser | null;
  current_user?: MobileHeaderUser | null;
  csrf_token?: string;
  cart_count?: number;
  storefront_enabled?: boolean;
  commerce_checkout_enabled?: boolean;
};

let latestLocationRevision = 0;

function nextLocationRevision(): number {
  const timeRevision = Date.now() * 1000;
  latestLocationRevision = Math.max(timeRevision, latestLocationRevision + 1);
  return latestLocationRevision;
}

function broadcastLocationUpdate(detail: Record<string, unknown>): void {
  window.dispatchEvent(
    new CustomEvent("delivery-location-updated", { detail }),
  );
}

type SubscriptionScheduleEntry = {
  id: string;
  scope: "weekday" | "date";
  weekday?: string;
  weekday_index?: number | null;
  schedule_date?: string;
  title: string;
  description?: string;
  image_url?: string;
  is_active: boolean;
};

type SubscriptionItemWithSchedule = SubscriptionItem & {
  detailed_description?: string;
  content_schedule?: {
    weekday_entries?: SubscriptionScheduleEntry[];
    date_entries?: SubscriptionScheduleEntry[];
  };
  delivery_exclusions?: {
    excluded_weekdays?: string[];
    excluded_dates?: Array<{ date: string; reason?: string }>;
  };
};

type SubscriptionOfferCategoryCandidate = {
  name?: unknown;
  slug?: unknown;
  product_type?: unknown;
};

function isSubscriptionOffersCategory(
  category: SubscriptionOfferCategoryCandidate,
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

function subscriptionScheduleSlides(
  item: SubscriptionItemWithSchedule,
): SubscriptionScheduleEntry[] {
  const schedule = item.content_schedule;
  const excludedWeekdays = new Set(
    item.delivery_exclusions?.excluded_weekdays || ["sunday"],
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
        entry.schedule_date &&
        !excludedDates.has(entry.schedule_date),
    )
    .sort((left, right) =>
      String(left.schedule_date).localeCompare(String(right.schedule_date)),
    );
  return [...weekdays, ...exactDates];
}

function subscriptionScheduleLabel(entry: SubscriptionScheduleEntry): string {
  if (entry.scope === "date" && entry.schedule_date) {
    const value = new Date(`${entry.schedule_date}T00:00:00`);
    return `Special · ${value.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  }
  const weekday = String(entry.weekday || "Weekly menu");
  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

const SUBSCRIPTION_CAROUSEL_WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const SUBSCRIPTION_SCHEDULE_SELECT_EVENT = "subscription-schedule-select";
const SUBSCRIPTION_SCHEDULE_ACTIVE_EVENT = "subscription-schedule-active";

type SubscriptionScheduleEventDetail = {
  itemId: string;
  entryId: string;
};

function SubscriptionDayMenu({
  item,
  scheduleEntries,
}: {
  item: SubscriptionItemWithSchedule;
  scheduleEntries: SubscriptionScheduleEntry[];
}) {
  const firstEntryId = scheduleEntries[0]?.id || "";
  const [activeEntryId, setActiveEntryId] = useState(firstEntryId);
  const [detailEntry, setDetailEntry] =
    useState<SubscriptionScheduleEntry | null>(null);
  const [detailAnchorTop, setDetailAnchorTop] = useState<number | null>(null);

  useEffect(() => {
    setActiveEntryId(firstEntryId);
    setDetailEntry(null);
    setDetailAnchorTop(null);
  }, [firstEntryId, item.id]);

  useEffect(() => {
    const handleActiveSchedule = (event: Event) => {
      const detail = (event as CustomEvent<SubscriptionScheduleEventDetail>).detail;
      if (!detail || String(detail.itemId) !== String(item.id)) return;
      setActiveEntryId(detail.entryId);
    };

    window.addEventListener(
      SUBSCRIPTION_SCHEDULE_ACTIVE_EVENT,
      handleActiveSchedule,
    );
    return () =>
      window.removeEventListener(
        SUBSCRIPTION_SCHEDULE_ACTIVE_EVENT,
        handleActiveSchedule,
      );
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

  const selectEntry = (entry: SubscriptionScheduleEntry) => {
    setActiveEntryId(entry.id);
    window.dispatchEvent(
      new CustomEvent<SubscriptionScheduleEventDetail>(
        SUBSCRIPTION_SCHEDULE_SELECT_EVENT,
        {
          detail: {
            itemId: String(item.id),
            entryId: entry.id,
          },
        },
      ),
    );
  };

  const openEntryDetails = (
    entry: SubscriptionScheduleEntry,
    trigger?: HTMLElement | null,
  ) => {
    selectEntry(entry);

    if (typeof window !== "undefined" && trigger) {
      const rect = trigger.getBoundingClientRect();
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0;
      const desiredCenter = rect.top + rect.height / 2;

      // Keep the floating card close to the tapped day while ensuring the
      // whole card stays comfortably inside the mobile viewport.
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
    <>
      <div className="subscription-card-day-menu">
        <h4 className="subscription-card-content-heading">Daily menu</h4>
        <ul
          className="subscription-card-day-list"
          style={{
            gridTemplateRows: `repeat(${Math.max(
              scheduleEntries.length,
              1,
            )}, minmax(0, 1fr))`,
          }}
        >
          {scheduleEntries.map((entry) => {
            const menuText = (entry.title || item.name).trim();
            const dayLabel = subscriptionScheduleLabel(entry);
            const isActive = entry.id === activeEntryId;

            return (
              <li
                className={`subscription-card-day-row${isActive ? " active" : ""}`}
                key={`schedule-${entry.id}`}
                aria-current={isActive ? "true" : undefined}
              >
                <button
                  className="subscription-card-day-label-button"
                  type="button"
                  aria-label={`Show ${dayLabel} image in carousel`}
                  aria-pressed={isActive}
                  onClick={() => selectEntry(entry)}
                >
                  {dayLabel}
                </button>

                <button
                  className="subscription-card-day-view-button"
                  type="button"
                  aria-label={`View ${dayLabel} menu details`}
                  aria-haspopup="dialog"
                  onClick={(event) =>
                    openEntryDetails(entry, event.currentTarget)
                  }
                  title={menuText}
                >
                  View details
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {detailEntry && typeof document !== "undefined"
        ? createPortal(
            <div
              className="subscription-schedule-detail-overlay"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setDetailEntry(null);
                  setDetailAnchorTop(null);
                }
              }}
            >
              <section
                className="subscription-schedule-detail-card"
                style={
                  detailAnchorTop !== null
                    ? { top: `${detailAnchorTop}px` }
                    : undefined
                }
                role="dialog"
                aria-modal="true"
                aria-label={`${subscriptionScheduleLabel(detailEntry)} menu details`}
              >
                <div className="subscription-schedule-detail-header">
                  <div>
                    <span>Daily menu</span>
                    <strong>{subscriptionScheduleLabel(detailEntry)}</strong>
                  </div>

                  <button
                    className="subscription-schedule-detail-close"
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

                <div className="subscription-schedule-detail-body">
                  <div className="subscription-schedule-detail-media">
                    {detailEntry.image_url || item.image_url ? (
                      <img
                        className="subscription-schedule-detail-image"
                        src={subscriptionAssetUrl(
                          detailEntry.image_url || item.image_url || "",
                        )}
                        alt={`${subscriptionScheduleLabel(detailEntry)} - ${
                          detailEntry.title || item.name
                        }`}
                        loading="eager"
                        decoding="async"
                      />
                    ) : (
                      <span
                        className="subscription-schedule-detail-image-placeholder"
                        aria-hidden="true"
                      >
                        🛍️
                      </span>
                    )}
                    <span className="subscription-schedule-detail-media-label">
                      {subscriptionScheduleLabel(detailEntry)}
                    </span>
                  </div>

                  <div className="subscription-schedule-detail-content">
                    <span>Included on {subscriptionScheduleLabel(detailEntry)}</span>
                    <p>{(detailEntry.title || item.name).trim()}</p>
                    {detailEntry.description ? (
                      <p className="subscription-schedule-detail-description">
                        {detailEntry.description}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function SubscriptionCardCarousel({
  item,
  eager,
  highPriority,
  onOpenSchedule,
}: {
  item: SubscriptionItemWithSchedule;
  eager: boolean;
  highPriority: boolean;
  onOpenSchedule?: (entry: SubscriptionScheduleEntry) => void;
}) {
  const scheduleSlides = useMemo(() => subscriptionScheduleSlides(item), [item]);
  const fallbackSlide = useMemo<SubscriptionScheduleEntry>(() => ({
    id: `${item.id}-subscription-image`,
    scope: "weekday",
    title: item.name,
    description: item.description,
    image_url: item.image_url,
    is_active: true,
  }), [item.id, item.name, item.description, item.image_url]);
  const slides = useMemo(
    () => scheduleSlides.length ? scheduleSlides : [fallbackSlide],
    [scheduleSlides, fallbackSlide],
  );
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);

  useEffect(() => {
    const node = carouselRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => setIsNearViewport(Boolean(entries[0]?.isIntersecting)),
      { rootMargin: "200px 0px", threshold: 0 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setActiveIndex(0);
    setIsPaused(false);
  }, [item.id]);

  const autoSlideIndexes = useMemo(() => {
    const weekdayIndexes = slides
      .map((slide, index) => (slide.scope === "weekday" ? index : -1))
      .filter((index) => index >= 0);
    return weekdayIndexes.length
      ? weekdayIndexes
      : slides.map((_, index) => index);
  }, [slides]);

  useEffect(() => {
    // Off-screen cards must not wake up every 3.6 seconds or fetch new slides.
    if (autoSlideIndexes.length < 2 || isPaused || !isNearViewport) return undefined;
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setActiveIndex((current) => {
        const currentPosition = autoSlideIndexes.indexOf(current);
        const nextPosition =
          currentPosition >= 0
            ? (currentPosition + 1) % autoSlideIndexes.length
            : 0;
        return autoSlideIndexes[nextPosition];
      });
    }, 3_600);
    return () => window.clearInterval(intervalId);
  }, [autoSlideIndexes, isPaused, isNearViewport, item.id]);

  useEffect(() => {
    const handleScheduleSelect = (event: Event) => {
      const detail = (event as CustomEvent<SubscriptionScheduleEventDetail>).detail;
      if (!detail || String(detail.itemId) !== String(item.id)) return;
      const nextIndex = slides.findIndex((slide) => slide.id === detail.entryId);
      if (nextIndex >= 0) {
        setActiveIndex(nextIndex);
      }
    };

    window.addEventListener(
      SUBSCRIPTION_SCHEDULE_SELECT_EVENT,
      handleScheduleSelect,
    );
    return () =>
      window.removeEventListener(
        SUBSCRIPTION_SCHEDULE_SELECT_EVENT,
        handleScheduleSelect,
      );
  }, [item.id, slides]);

  const visibleIndex = Math.min(activeIndex, slides.length - 1);
  const active = slides[visibleIndex];
  const imageUrl = active.image_url || item.image_url;

  const carouselWeekdays = useMemo(
    () =>
      SUBSCRIPTION_CAROUSEL_WEEKDAYS.map((weekday) => {
        const slideIndex = slides.findIndex(
          (slide) =>
            slide.scope === "weekday" &&
            String(slide.weekday || "").trim().toLowerCase() === weekday,
        );

        return {
          weekday,
          label: weekday.charAt(0).toUpperCase() + weekday.slice(1),
          slideIndex,
          slide: slideIndex >= 0 ? slides[slideIndex] : null,
        };
      }),
    [slides],
  );

  const activeWeekdayRailIndex = Math.max(
    0,
    carouselWeekdays.findIndex(
      ({ slideIndex }) => slideIndex === visibleIndex,
    ),
  );

  useEffect(() => {
    if (!active?.id) return;
    window.dispatchEvent(
      new CustomEvent<SubscriptionScheduleEventDetail>(
        SUBSCRIPTION_SCHEDULE_ACTIVE_EVENT,
        {
          detail: {
            itemId: String(item.id),
            entryId: active.id,
          },
        },
      ),
    );
  }, [active?.id, item.id]);

  return (
    <div
      ref={carouselRef}
      className="subscription-card-carousel"
      aria-label={`${item.name} schedule carousel`}
      aria-live={isPaused ? "polite" : "off"}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
    >
      {imageUrl ? (
        <img
          key={active.id}
          className="subscription-card-carousel-image"
          src={subscriptionAssetUrl(imageUrl)}
          alt={active.title || item.name}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={highPriority ? "high" : "auto"}
        />
      ) : (
        <span className="subscription-card-carousel-placeholder" aria-hidden="true">
          🛍️
        </span>
      )}
      <span className="subscription-card-media-unit">
        {item.unit_label || "Subscription"}
      </span>

      {scheduleSlides.length ? (
        <div
          className="subscription-card-carousel-day-rail"
          aria-label={`${item.name} Monday to Saturday schedule`}
          onClick={(event) => event.stopPropagation()}
        >
          <span
            className="subscription-card-carousel-day-indicator"
            aria-hidden="true"
            style={{
              top: `${((activeWeekdayRailIndex + 0.5) / carouselWeekdays.length) * 100}%`,
            }}
          />

          <div className="subscription-card-carousel-day-list">
            {carouselWeekdays.map(
              ({ weekday, label, slideIndex, slide }) => {
                const isActive = slideIndex === visibleIndex;
                const available = Boolean(slide && slideIndex >= 0);

                return (
                  <button
                    key={weekday}
                    type="button"
                    className={`subscription-card-carousel-day-option ${
                      isActive ? "active" : ""
                    }`}
                    aria-current={isActive ? "true" : undefined}
                    aria-label={
                      available
                        ? `Open ${label} schedule for ${item.name}`
                        : `${label} schedule unavailable`
                    }
                    disabled={!available}
                    onClick={() => {
                      if (!slide || slideIndex < 0) return;

                      setActiveIndex(slideIndex);
                      setIsPaused(true);
                      onOpenSchedule?.(slide);
                    }}
                  >
                    <span>{label}</span>
                  </button>
                );
              },
            )}
          </div>
        </div>
      ) : null}

      <div className="subscription-card-carousel-caption">
        <span className="subscription-card-carousel-label">
          {subscriptionScheduleLabel(active)}
        </span>
        <span className="subscription-card-carousel-title">
          {active.title || item.name}
        </span>
      </div>
      {slides.length > 1 ? (
        <>
          <div
            className="subscription-card-carousel-dots"
            aria-label={`Choose an image for ${item.name}`}
          >
            {slides.map((slide, index) => (
              <button
                className={`subscription-card-carousel-dot ${index === visibleIndex ? "active" : ""}`}
                type="button"
                aria-label={`Show ${subscriptionScheduleLabel(slide)}`}
                aria-current={index === visibleIndex ? "true" : undefined}
                onClick={() => setActiveIndex(index)}
                key={slide.id}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

function amount(symbol: string, value: unknown): string {
  const number = Number(value || 0);
  return `${symbol}${Number.isFinite(number) ? number.toFixed(2) : "0.00"}`;
}

function combinationItems(combination: {
  included_catalog_items?: Array<{
    name: string;
    unit_label?: string;
    quantity?: number;
  }>;
  sub_items?: Array<{
    name: string;
    unit_label?: string;
    quantity?: number;
  }>;
  item_details?: Array<{
    name: string;
    unit_label?: string;
    quantity?: number;
  }>;
}) {
  return (
    combination.included_catalog_items ||
    combination.sub_items ||
    combination.item_details ||
    []
  );
}

type DisplayComplimentaryChoice = {
  id?: string | number;
  item_id?: string | number;
  name: string;
  unit_label?: string;
  catalog_price?: unknown;
};

type PublicSubscriptionItem = {
  id?: unknown;
  slug?: unknown;
  sku?: unknown;
  name?: unknown;
  complimentary_choices?: unknown;
  complimentary_config?: unknown;
};

type PublicOrderCatalogResponse = {
  success?: boolean;
  subscription_categories?: Array<{
    items?: PublicSubscriptionItem[];
  }>;
};

const CATALOG_CACHE_KEY = "mana-rover:subscriptions-catalog:v3";
const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const CATALOG_PREVIEW_CACHE_TTL_MS = 20 * 60 * 1000;
const CATALOG_RETRY_COOLDOWN_MS = 30 * 1000;
// Keep rendering from the 5-minute cache, but silently check for newly added
// subscription items once per minute while this page/tab is active.
const CATALOG_BACKGROUND_REVALIDATE_MS = 60 * 1000;
const PUBLIC_ITEMS_CACHE_TTL_MS = 10 * 60 * 1000;

type CatalogCacheEntry = {
  fetchedAt: number;
  payload: SubscriptionCatalogPayload;
};

type CatalogRequestState = {
  generation: number;
  promise: Promise<SubscriptionCatalogPayload>;
};

let catalogMemoryCache: CatalogCacheEntry | null | undefined;
let catalogGeneration = 0;
let catalogRequest: CatalogRequestState | null = null;
let catalogAppInitialized = false;
let lastCatalogRequestAt = 0;
let publicItemsCache: {
  fetchedAt: number;
  items: Map<string, PublicSubscriptionItem>;
} | null = null;
let publicItemsRequest: Promise<Map<string, PublicSubscriptionItem>> | null =
  null;

function isFresh(timestamp: number, ttl: number): boolean {
  return Number.isFinite(timestamp) && Date.now() - timestamp < ttl;
}

function readCatalogCache(): CatalogCacheEntry | null {
  if (catalogMemoryCache !== undefined) return catalogMemoryCache;
  if (typeof window === "undefined") {
    catalogMemoryCache = null;
    return null;
  }

  try {
    const storedValue = window.sessionStorage.getItem(CATALOG_CACHE_KEY);
    if (!storedValue) {
      catalogMemoryCache = null;
      return null;
    }

    const parsed = JSON.parse(storedValue) as CatalogCacheEntry;
    catalogMemoryCache =
      parsed &&
      Number.isFinite(parsed.fetchedAt) &&
      parsed.payload &&
      Array.isArray(parsed.payload.categories)
        ? parsed
        : null;
  } catch {
    catalogMemoryCache = null;
  }

  return catalogMemoryCache;
}

function writeCatalogCache(
  payload: SubscriptionCatalogPayload,
  fetchedAt = Date.now(),
): void {
  const entry: CatalogCacheEntry = { fetchedAt, payload };
  catalogMemoryCache = entry;

  if (typeof window === "undefined") return;

  try {
    const browserEntry: CatalogCacheEntry = {
      fetchedAt,
      payload: {
        ...payload,
        saved_addresses: [],
        selected_saved_address_id: "",
        csrf_token: "",
        subscription_csrf_token: "",
      },
    };
    window.sessionStorage.setItem(
      CATALOG_CACHE_KEY,
      JSON.stringify(browserEntry),
    );
  } catch {
    // In-memory caching still works if browser storage is restricted or full.
  }
}

function invalidateCatalogCache(): void {
  catalogGeneration += 1;
  catalogMemoryCache = null;

  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(CATALOG_CACHE_KEY);
  } catch {
    // The next network result will replace the in-memory cache.
  }
}

function getFreshCatalogCache(): CatalogCacheEntry | null {
  const cached = readCatalogCache();
  return cached && isFresh(cached.fetchedAt, CATALOG_CACHE_TTL_MS)
    ? cached
    : null;
}

function getPreviewCatalogCache(): CatalogCacheEntry | null {
  const cached = readCatalogCache();
  return cached && isFresh(cached.fetchedAt, CATALOG_PREVIEW_CACHE_TTL_MS)
    ? cached
    : null;
}

function catalogRenderSignature(payload: SubscriptionCatalogPayload): string {
  // Background checks should not re-render every card when the server returned
  // the same catalog. Complimentary choices are excluded because they can be
  // enriched separately from PUBLIC_ORDER_CATALOG_URL.
  const categories = (payload.categories || []).map((category) => ({
    ...category,
    items: (category.items || []).map((item) => {
      const itemRecord = {
        ...(item as unknown as Record<string, unknown>),
      };
      delete itemRecord.complimentary_choices;
      delete itemRecord.complimentary_items;
      delete itemRecord.complementary_choices;
      delete itemRecord.complementary_items;
      delete itemRecord.available_complimentary_items;
      delete itemRecord.available_complementary_items;
      return itemRecord;
    }),
  }));

  return JSON.stringify({
    categories,
    location_required: payload.location_required,
    nearby_radius_km: payload.nearby_radius_km,
    nearby_seller_count: payload.nearby_seller_count,
    currency_symbol: payload.currency_symbol,
  });
}

async function getCatalogOnce(): Promise<SubscriptionCatalogPayload> {
  const generation = catalogGeneration;

  if (catalogRequest?.generation === generation) {
    return catalogRequest.promise;
  }

  const promise = getSubscriptionCatalog();
  lastCatalogRequestAt = Date.now();
  const request: CatalogRequestState = { generation, promise };
  catalogRequest = request;

  try {
    const result = await promise;
    if (generation === catalogGeneration) writeCatalogCache(result);
    return result;
  } finally {
    if (catalogRequest === request) catalogRequest = null;
  }
}

function lookupText(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value).trim().toLowerCase()
    : "";
}

function subscriptionLookupKeys(value: unknown): string[] {
  if (!value || typeof value !== "object") return [];
  const record = value as Record<string, unknown>;
  const fields: Array<[string, unknown]> = [
    ["id", record.id],
    ["slug", record.slug],
    ["sku", record.sku],
    ["name", record.name],
  ];
  return fields.flatMap(([field, rawValue]) => {
    const normalized = lookupText(rawValue);
    return normalized ? [`${field}:${normalized}`] : [];
  });
}

async function loadPublicSubscriptionItems(): Promise<
  Map<string, PublicSubscriptionItem>
> {
  if (
    publicItemsCache &&
    isFresh(publicItemsCache.fetchedAt, PUBLIC_ITEMS_CACHE_TTL_MS)
  ) {
    return publicItemsCache.items;
  }

  if (publicItemsRequest) return publicItemsRequest;

  const request = (async () => {
  try {
    const response = await fetch(PUBLIC_ORDER_CATALOG_URL, {
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      const emptyItems = new Map<string, PublicSubscriptionItem>();
      publicItemsCache = { fetchedAt: Date.now(), items: emptyItems };
      return emptyItems;
    }

    const payload = (await response.json()) as PublicOrderCatalogResponse;
    const lookup = new Map<string, PublicSubscriptionItem>();
    const categories = Array.isArray(payload.subscription_categories)
      ? payload.subscription_categories
      : [];

    categories.forEach((category) => {
      const items = Array.isArray(category.items) ? category.items : [];
      items.forEach((item) => {
        subscriptionLookupKeys(item).forEach((key) => {
          if (!lookup.has(key)) lookup.set(key, item);
        });
      });
    });

    publicItemsCache = { fetchedAt: Date.now(), items: lookup };
    return lookup;
  } catch {
    // The subscription catalog remains usable if the public catalog is
    // temporarily unavailable; only complimentary choices use this fallback.
    const emptyItems = new Map<string, PublicSubscriptionItem>();
    publicItemsCache = { fetchedAt: Date.now(), items: emptyItems };
    return emptyItems;
  }
  })();

  publicItemsRequest = request;

  try {
    return await request;
  } finally {
    if (publicItemsRequest === request) publicItemsRequest = null;
  }
}

function mergePublicComplimentaryItems(
  catalog: SubscriptionCatalogPayload,
  publicItems: Map<string, PublicSubscriptionItem>,
): SubscriptionCatalogPayload {
  if (!publicItems.size) return catalog;

  let catalogChanged = false;
  const categories = (catalog.categories || []).map((category) => {
    let categoryChanged = false;
    const items = (category.items || []).map((item) => {
      const publicItem = subscriptionLookupKeys(item)
        .map((key) => publicItems.get(key))
        .find((entry): entry is PublicSubscriptionItem => Boolean(entry));

      if (!publicItem) return item;

      const publicChoices = complimentaryChoices(
        publicItem.complimentary_choices,
      );
      if (!publicChoices.length) return item;

      categoryChanged = true;
      catalogChanged = true;
      return {
        ...item,
        complimentary_choices: publicChoices,
        complimentary_config:
          publicItem.complimentary_config ?? item.complimentary_config,
      } as typeof item;
    });

    return categoryChanged ? { ...category, items } : category;
  });

  return catalogChanged ? { ...catalog, categories } : catalog;
}

function normalizeComplimentaryChoice(
  value: unknown,
): DisplayComplimentaryChoice | null {
  if (typeof value === "string") {
    const name = value.trim();
    return name ? { name } : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return { id: value, name: String(value) };
  }
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const nestedValue =
    record.item ||
    record.product ||
    record.catalog_item ||
    record.choice ||
    record.details;
  const nested =
    nestedValue && typeof nestedValue === "object"
      ? (nestedValue as Record<string, unknown>)
      : {};
  const rawName =
    record.name ||
    record.item_name ||
    record.product_name ||
    record.display_name ||
    record.label ||
    record.title ||
    nested.name ||
    nested.item_name ||
    nested.product_name ||
    nested.display_name ||
    nested.label ||
    nested.title;

  if (typeof rawName !== "string" || !rawName.trim()) return null;

  const rawUnit =
    record.unit_label ||
    record.unit ||
    record.size ||
    nested.unit_label ||
    nested.unit ||
    nested.size;

  return {
    id: (record.id || record.choice_id || nested.id) as
      | string
      | number
      | undefined,
    item_id: (record.item_id || record.product_id || nested.item_id) as
      | string
      | number
      | undefined,
    name: rawName.trim(),
    unit_label: typeof rawUnit === "string" ? rawUnit : undefined,
    catalog_price:
      record.catalog_price ??
      record.price ??
      nested.catalog_price ??
      nested.price,
  };
}

const COMPLIMENTARY_NESTED_KEYS = [
  "choices",
  "items",
  "options",
  "complimentary_choices",
  "complimentary_items",
  "complementary_choices",
  "complementary_items",
  "allowed_items",
  "available_items",
  "available_choices",
  "eligible_items",
  "selected_items",
  "catalog_items",
  "complimentary_item_ids",
  "complementary_item_ids",
];

function extractComplimentaryChoices(
  source: unknown,
  depth = 0,
  seen = new Set<object>(),
): DisplayComplimentaryChoice[] {
  if (source == null || depth > 5) return [];

  if (typeof source === "string") {
    const trimmed = source.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
      try {
        return extractComplimentaryChoices(
          JSON.parse(trimmed) as unknown,
          depth + 1,
          seen,
        );
      } catch {
        // Treat non-JSON text as a complimentary item name.
      }
    }
    return [{ name: trimmed }];
  }

  if (typeof source === "number") {
    const choice = normalizeComplimentaryChoice(source);
    return choice ? [choice] : [];
  }

  if (Array.isArray(source)) {
    return source.flatMap((entry) =>
      extractComplimentaryChoices(entry, depth + 1, seen),
    );
  }

  if (typeof source !== "object") return [];
  if (seen.has(source)) return [];
  seen.add(source);

  const record = source as Record<string, unknown>;
  const nestedChoices = COMPLIMENTARY_NESTED_KEYS.flatMap((key) =>
    key in record
      ? extractComplimentaryChoices(record[key], depth + 1, seen)
      : [],
  );
  if (nestedChoices.length) return nestedChoices;

  const singleChoice = normalizeComplimentaryChoice(record);
  if (singleChoice) return [singleChoice];

  const metadataKeys = new Set([
    "max_items",
    "budget",
    "max_value",
    "enabled",
    "mode",
    "type",
  ]);
  const mapValues = Object.entries(record)
    .filter(
      ([key, value]) =>
        !metadataKeys.has(key) &&
        value != null &&
        (typeof value === "object" ||
          typeof value === "string" ||
          typeof value === "number"),
    )
    .map(([, value]) => value);
  return mapValues.flatMap((value) =>
    extractComplimentaryChoices(value, depth + 1, seen),
  );
}

function complimentaryChoices(
  ...sources: unknown[]
): DisplayComplimentaryChoice[] {
  try {
    const uniqueChoices = new Map<string, DisplayComplimentaryChoice>();
    sources
      .flatMap((source) => extractComplimentaryChoices(source))
      .forEach((choice, index) => {
        const key = String(
          choice.id ||
          choice.item_id ||
          `${choice.name.toLowerCase()}-${choice.unit_label || ""}-${index}`,
        );
        if (!uniqueChoices.has(key)) uniqueChoices.set(key, choice);
      });
    return Array.from(uniqueChoices.values());
  } catch {
    return [];
  }
}

const EMPTY_COMPLIMENTARY_CHOICES: DisplayComplimentaryChoice[] = [];

interface SubscriptionProductCardProps {
  item: SubscriptionItem;
  itemIndex: number;
  categoryIndex: number;
  isOffer: boolean;
  mobileExpanded: boolean;
  symbol: string;
  choices: DisplayComplimentaryChoice[];
  onToggle: (item: SubscriptionItem) => void;
}

// Memoizing each product stops unrelated header/search/location state changes
// from repainting every image carousel and the expanded daily-menu DOM.
const SubscriptionProductCard = memo(function SubscriptionProductCard({
  item, itemIndex, categoryIndex, isOffer, mobileExpanded,
  symbol, choices, onToggle,
}: SubscriptionProductCardProps) {
                  const planConfig = item as unknown as {
                    allowed_plan_codes?: string[];
                    plan_prices?: Record<string, unknown>;
                  };
                  const configuredPlanCodes = Array.isArray(
                    planConfig.allowed_plan_codes,
                  )
                    ? planConfig.allowed_plan_codes
                        .map((code) => String(code || "").trim().toLowerCase())
                        .filter(Boolean)
                    : [];
                  const allowedPlanCodes = new Set(
                    configuredPlanCodes.length
                      ? configuredPlanCodes
                      : ["weekly", "monthly", "three_months"],
                  );
                  const planPrices = planConfig.plan_prices || {};
                  const planOptions = [
                    {
                      code: "weekly",
                      label: "Weekly",
                      price: amount(symbol, planPrices.weekly),
                    },
                    {
                      code: "monthly",
                      label: "Monthly",
                      price: amount(symbol, planPrices.monthly),
                    },
                    {
                      code: "three_months",
                      label: "3 months",
                      price: amount(symbol, planPrices.three_months),
                    },
                    {
                      code: "custom",
                      label: "Custom days",
                      price: `${amount(symbol, planPrices.custom_per_day)}/day`,
                    },
                  ].filter((plan) => allowedPlanCodes.has(plan.code));
                  const visiblePlanOptions = planOptions.length
                    ? planOptions
                    : [
                        {
                          code: "weekly",
                          label: "Weekly",
                          price: amount(symbol, planPrices.weekly),
                        },
                      ];
                  const primaryPlan = visiblePlanOptions[0];
                  const scheduleEntries = useMemo(
                    () => subscriptionScheduleSlides(item as SubscriptionItemWithSchedule),
                    [item],
                  );

                  return (
                    <article
                      className={`subscription-card ${
                        isOffer
                          ? "subscription-card-offer-highlight "
                          : ""
                      }${
                        mobileExpanded ? "mobile-expanded" : "mobile-compact"
                      }`}
                      key={item.id}
                    >
                      <div className="subscription-schedule-open-card">
                        <div className="subscription-schedule-open-header">
                          <h3>Daily menu</h3>
                          <button
                            type="button"
                            className="subscription-schedule-open-close"
                            aria-label={`Close ${item.name} daily menu`}
                            onClick={() => onToggle(item)}
                          >
                            ×
                          </button>
                        </div>

                        {scheduleEntries.length ? (
                          <SubscriptionDayMenu
                            item={item as SubscriptionItemWithSchedule}
                            scheduleEntries={scheduleEntries}
                          />
                        ) : (
                          <p className="subscription-schedule-open-empty">
                            Schedule details are not available.
                          </p>
                        )}
                      </div>

                      <div className="subscription-card-main">
                        <div className="subscription-card-media">
                        {isOffer ? (
                          <span className="subscription-card-offer-badge">
                            SPECIAL OFFER
                          </span>
                        ) : null}
                        <SubscriptionCardCarousel
                          item={item as SubscriptionItemWithSchedule}
                          eager={categoryIndex === 0 && itemIndex < 3}
                          highPriority={categoryIndex === 0 && itemIndex === 0}
                          onOpenSchedule={(entry) => {
                            if (!mobileExpanded) {
                              onToggle(item);
                            }

                            window.setTimeout(() => {
                              window.dispatchEvent(
                                new CustomEvent<SubscriptionScheduleEventDetail>(
                                  SUBSCRIPTION_SCHEDULE_SELECT_EVENT,
                                  {
                                    detail: {
                                      itemId: String(item.id),
                                      entryId: entry.id,
                                    },
                                  },
                                ),
                              );
                            }, 0);
                          }}
                        />
                        <Link
                          className="subscription-card-media-subscribe"
                          to={`/subscriptions/item/${encodeURIComponent(item.id)}`}
                          aria-label={`Subscribe to ${item.name}`}
                          onClick={(event) => event.stopPropagation()}
                        >
                          Subscribe
                        </Link>
                        <button
                          type="button"
                          className="subscription-card-media-toggle"
                          aria-label={`${
                            mobileExpanded ? "Collapse" : "Open"
                          } ${item.name}`}
                          aria-expanded={mobileExpanded}
                          onClick={() => onToggle(item)}
                        />
                      </div>

                      <div className="subscription-card-commerce-summary">
                        <div className="subscription-card-commerce-price-row">
                          <strong>{primaryPlan.price}</strong>
                          <span>{primaryPlan.label}</span>
                        </div>

                        <div className="subscription-card-commerce-detail-row">
                          <span>
                            {scheduleEntries.length
                              ? `${scheduleEntries.length} days`
                              : "Flexible"}
                          </span>
                          <button
                            type="button"
                            aria-expanded={mobileExpanded}
                            onClick={() => onToggle(item)}
                          >
                            {mobileExpanded ? "Hide" : "View More"}
                          </button>
                        </div>

                        <h3>{item.name}</h3>

                        <p className="subscription-card-commerce-unit">
                          {item.unit_label || "Subscription"}
                        </p>

                        <div className="subscription-card-commerce-tags">
                          <span>
                            {visiblePlanOptions.length}{" "}
                            {visiblePlanOptions.length === 1 ? "plan" : "plans"}
                          </span>
                        </div>
                      </div>

                      <div className="subscription-card-body">
                        <div className="subscription-card-top">
                          <div>
                            <span className="subscription-card-kicker">
                              Subscription plan
                            </span>
                            <h3>{item.name}</h3>
                          </div>
                          <button
                            type="button"
                            className="subscription-card-collapse"
                            aria-label={`Collapse ${item.name}`}
                            onClick={() => onToggle(item)}
                          >
                            ×
                          </button>
                        </div>

                        <div className="subscription-card-mobile-meta">
                          <span className="subscription-card-mobile-weekly">
                            <span>{primaryPlan.label}</span>
                            <strong>{primaryPlan.price}</strong>
                          </span>
                        </div>

                        {scheduleEntries.length ? (
                          <SubscriptionDayMenu
                            item={item as SubscriptionItemWithSchedule}
                            scheduleEntries={scheduleEntries}
                          />
                        ) : null}

                        {(() => {
                          if (!choices.length) return null;

                          return (
                            <div className="subscription-card-complimentary">
                              <h4 className="subscription-card-content-heading">
                                Complimentary choices
                              </h4>
                              <ul className="subscription-card-complimentary-list">
                                {choices.map((choice, index) => (
                                  <li
                                    className="subscription-card-complimentary-item"
                                    key={`${choice.id || choice.item_id || choice.name}-${index}`}
                                  >
                                    <span>
                                      {choice.name}
                                      {choice.unit_label
                                        ? ` · ${choice.unit_label}`
                                        : ""}
                                    </span>
                                    <strong>
                                      {Number(choice.catalog_price || 0) > 0
                                        ? amount(symbol, choice.catalog_price)
                                        : "Free"}
                                    </strong>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          );
                        })()}
                      </div>
                      </div>

                      <div className="subscription-card-bottom">
                        <h4 className="subscription-card-plan-heading">
                          Choose your plan
                        </h4>
                        <div className="subscription-card-prices">
                          {visiblePlanOptions.map((plan) => (
                            <div
                              className="subscription-card-price"
                              key={plan.code}
                            >
                              <span>{plan.label}</span>
                              <strong>{plan.price}</strong>
                            </div>
                          ))}
                          <div className="subscription-card-actions">
                            <Link
                              className="subscriptions-button primary"
                              to={`/subscriptions/item/${encodeURIComponent(item.id)}`}
                            >
                              Subscribe
                            </Link>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                });

export function SubscriptionsPage() {
  const initialCatalog = getPreviewCatalogCache();
  const [payload, setPayload] = useState<SubscriptionCatalogPayload | null>(
    initialCatalog?.payload ?? null,
  );
  const [loading, setLoading] = useState(!initialCatalog);
  const [error, setError] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState(
    initialCatalog?.payload.selected_saved_address_id || "",
  );
  const [locationBusy, setLocationBusy] = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  const [locationError, setLocationError] = useState("");
  const [mobileLocationPickerOpen, setMobileLocationPickerOpen] = useState(false);
  const [mobileLocationSearch, setMobileLocationSearch] = useState("");
  const [mobileCurrentLocationName, setMobileCurrentLocationName] = useState("");
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const [mobileProfileMenuOpen, setMobileProfileMenuOpen] = useState(false);
  const [mobileLoggingOut, setMobileLoggingOut] = useState(false);
  const [mobileLogoutError, setMobileLogoutError] = useState("");
  const [mobileHeaderUser, setMobileHeaderUser] = useState<MobileHeaderUser | null>(null);
  const [mobileHeaderCartCount, setMobileHeaderCartCount] = useState(0);
  const [mobileHeaderStorefrontEnabled, setMobileHeaderStorefrontEnabled] = useState(true);
  const [mobileHeaderCheckoutEnabled, setMobileHeaderCheckoutEnabled] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [expandedItemKeys, setExpandedItemKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [visibleItemLimit, setVisibleItemLimit] = useState(12);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const locationCsrfRef = useRef("");
  const locationOperationRef = useRef(0);
  const catalogRequestRef = useRef(0);
  const payloadRef = useRef<SubscriptionCatalogPayload | null>(
    initialCatalog?.payload ?? null,
  );

  useEffect(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>(".site-header");
    const modeSelector = document.querySelector<HTMLElement>(
      ".subscriptions-mode-selector",
    );

    const syncFixedControlHeights = () => {
      const headerHeight = header
        ? Math.max(0, Math.round(header.getBoundingClientRect().height))
        : 80;

      const selectorHeight = modeSelector
        ? Math.max(0, Math.round(modeSelector.getBoundingClientRect().height))
        : 64;

      root.style.setProperty(
        "--subscriptions-site-header-height",
        `${headerHeight || 80}px`,
      );
      root.style.setProperty(
        "--subscriptions-mode-selector-height",
        `${selectorHeight || 64}px`,
      );
    };

    syncFixedControlHeights();
    window.addEventListener("resize", syncFixedControlHeights);

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(syncFixedControlHeights)
        : null;

    if (header) resizeObserver?.observe(header);
    if (modeSelector) resizeObserver?.observe(modeSelector);

    return () => {
      window.removeEventListener("resize", syncFixedControlHeights);
      resizeObserver?.disconnect();
      root.style.removeProperty("--subscriptions-site-header-height");
      root.style.removeProperty("--subscriptions-mode-selector-height");
    };
  }, []);

  const applyCatalog = useCallback((result: SubscriptionCatalogPayload) => {
    payloadRef.current = result;
    setPayload(result);
    setSelectedAddressId(result.selected_saved_address_id || "");
  }, []);

  const loadCatalog = useCallback(
    async (forceRefresh = false, silentRefresh = false) => {
    const requestId = ++catalogRequestRef.current;
    const cachedCatalog = getFreshCatalogCache();
    const matchingRequestInFlight =
      catalogRequest?.generation === catalogGeneration;

    if (!forceRefresh && !matchingRequestInFlight && cachedCatalog) {
      applyCatalog(cachedCatalog.payload);
      setLoading(false);
      return cachedCatalog.payload;
    }

    if (!payloadRef.current) setLoading(true);
    setError("");

    // A second, optional public-order request previously competed for
    // bandwidth with the primary catalog and above-the-fold images.
    try {
      const result = await getCatalogOnce();
      if (requestId !== catalogRequestRef.current) return null;

      const currentPayload = payloadRef.current;
      const catalogChanged =
        !currentPayload ||
        catalogRenderSignature(currentPayload) !== catalogRenderSignature(result);

      if (!silentRefresh || catalogChanged) {
        if (silentRefresh && currentPayload) {
          payloadRef.current = result;
          startTransition(() => {
            setPayload(result);
            setSelectedAddressId(result.selected_saved_address_id || "");
          });
        } else {
          applyCatalog(result);
        }
      } else if (currentPayload) {
        // getCatalogOnce() refreshed the cache with the raw server response.
        // Keep any already-enriched complimentary data while preserving the
        // new fetchedAt timestamp from this successful freshness check.
        const refreshedCache = readCatalogCache();
        writeCatalogCache(currentPayload, refreshedCache?.fetchedAt ?? Date.now());
      }

      // Complimentary choices from the public catalog are an enhancement.
      // Merge them when ready without delaying the first usable render.
      // Enrich after the first usable paint without blocking the page.
      window.setTimeout(() => {
        if (requestId !== catalogRequestRef.current) return;
        void loadPublicSubscriptionItems().then((publicItems) => {
          if (requestId !== catalogRequestRef.current || !publicItems.size) return;
          const enrichedResult = mergePublicComplimentaryItems(result, publicItems);
          if (enrichedResult === result) return;
          if (payloadRef.current === result) {
            payloadRef.current = enrichedResult;
            startTransition(() => setPayload(enrichedResult));
            const cached = readCatalogCache();
            if (cached?.payload === result) {
              writeCatalogCache(enrichedResult, cached.fetchedAt);
            }
          }
        });
      }, 350);

      return result;
    } catch (unknownError) {
      if (requestId === catalogRequestRef.current) {
        if (!payloadRef.current) {
          setError(
            unknownError instanceof SubscriptionApiError
              ? unknownError.message
              : "Unable to load nearby subscriptions.",
          );
        }
      }
      return null;
    } finally {
      if (requestId === catalogRequestRef.current) {
        setLoading(false);
      }
    }
    },
    [applyCatalog],
  );

  const getLocationCsrf = useCallback(async (force = false) => {
    if (!force && locationCsrfRef.current) {
      return locationCsrfRef.current;
    }
    const state = await getDeliveryLocationState();
    locationCsrfRef.current = state.csrf_token;
    return state.csrf_token;
  }, []);

  useEffect(
    () => () => {
      catalogRequestRef.current += 1;
      locationOperationRef.current += 1;
    },
    [],
  );

  useEffect(() => {
    const forceInitialRefresh = !catalogAppInitialized;
    catalogAppInitialized = true;
    void loadCatalog(forceInitialRefresh, Boolean(payloadRef.current));
  }, [loadCatalog]);

  useEffect(() => {
    function refreshCatalogInBackground() {
      if (document.visibilityState !== "visible") return;
      if (catalogRequest) return;

      const hasCatalogOnScreen = Boolean(payloadRef.current);
      const minimumInterval = hasCatalogOnScreen
        ? CATALOG_BACKGROUND_REVALIDATE_MS
        : CATALOG_RETRY_COOLDOWN_MS;

      if (Date.now() - lastCatalogRequestAt < minimumInterval) return;

      // Existing cards stay visible. This request only updates React state when
      // the catalog actually changed (for example, an admin added a new item).
      void loadCatalog(true, hasCatalogOnScreen);
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        refreshCatalogInBackground();
      }
    }

    const intervalId = window.setInterval(
      refreshCatalogInBackground,
      CATALOG_BACKGROUND_REVALIDATE_MS,
    );

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", refreshCatalogInBackground);
    window.addEventListener("focus", refreshCatalogInBackground);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", refreshCatalogInBackground);
      window.removeEventListener("focus", refreshCatalogInBackground);
    };
  }, [loadCatalog]);

  const activateSavedAddress = useCallback(
    async (addressId: string): Promise<boolean> => {
      if (!addressId) return false;

      const operation = ++locationOperationRef.current;
      const revision = Date.now() * 1000 + operation;
      setLocationBusy(true);
      setLocationError("");
      setLocationMessage("Selecting saved delivery location…");

      try {
        let csrfToken = await getLocationCsrf();
        let result;
        try {
          result = await setSavedDeliveryLocation(
            addressId,
            revision,
            csrfToken,
          );
        } catch (unknownError) {
          if (
            unknownError instanceof LocationApiError &&
            unknownError.code === "CSRF_FAILED"
          ) {
            csrfToken = await getLocationCsrf(true);
            result = await setSavedDeliveryLocation(
              addressId,
              revision,
              csrfToken,
            );
          } else {
            throw unknownError;
          }
        }

        if (operation !== locationOperationRef.current) return false;

        locationCsrfRef.current = result.csrf_token || csrfToken;
        setSelectedAddressId(addressId);
        setMobileCurrentLocationName("");
        invalidateCatalogCache();
        await loadCatalog(true);
        if (operation !== locationOperationRef.current) return false;

        setLocationMessage(
          result.message ||
          "Saved location selected. Nearby subscriptions updated.",
        );
        window.dispatchEvent(
          new CustomEvent("delivery-location-updated", {
            detail: {
              source: "saved",
              addressId,
              latitude: result.location.latitude,
              longitude: result.location.longitude,
              revision: result.location.revision,
            },
          }),
        );
        return true;
      } catch (unknownError) {
        if (operation === locationOperationRef.current) {
          setLocationMessage("");
          setLocationError(
            unknownError instanceof Error
              ? unknownError.message
              : "Unable to select the saved address.",
          );
        }
        return false;
      } finally {
        if (operation === locationOperationRef.current) {
          setLocationBusy(false);
        }
      }
    },
    [getLocationCsrf, loadCatalog],
  );

  const handleSavedAddressChange = useCallback(
    async (event: ChangeEvent<HTMLSelectElement>) => {
      const addressId = event.target.value;
      if (!addressId) return;
      await activateSavedAddress(addressId);
    },
    [activateSavedAddress],
  );

  const activateCurrentLocation = useCallback(async () => {
    const operationId = ++locationOperationRef.current;
    const revision = nextLocationRevision();

    setLocationBusy(true);
    setLocationLoading(true);
    setLocationError("");
    setError("");
    setLocationMessage("Detecting current location…");

    try {
      const coordinates = await getBrowserCoordinates();
      if (operationId !== locationOperationRef.current) return false;

      const location = await setCurrentLocation({
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        name: "Current location",
      });
      if (operationId !== locationOperationRef.current) return false;

      rememberCatalogLocation({
        ...location,
        source: location.source || "current",
      });

      setMobileCurrentLocationName(location.name || "Current location");
      setSelectedAddressId("");
      setLocationMessage(
        "Current location detected. Loading nearby subscriptions…",
      );

      invalidateCatalogCache();
      const refreshedCatalog = await loadCatalog(true);
      if (operationId !== locationOperationRef.current || !refreshedCatalog) {
        return false;
      }

      broadcastLocationUpdate({
        source: "current",
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        revision,
      });
      setLocationMessage(
        "Current location selected. Nearby subscriptions loaded.",
      );
      return true;
    } catch (unknownError) {
      if (operationId === locationOperationRef.current) {
        setLocationMessage("");
        setLocationError(
          unknownError instanceof Error
            ? unknownError.message
            : "Unable to detect the current location.",
        );
        setLoading(false);
      }
      return false;
    } finally {
      if (operationId === locationOperationRef.current) {
        setLocationLoading(false);
        setLocationBusy(false);
      }
    }
  }, [loadCatalog]);

  const itemCount = useMemo(
    () =>
      (payload?.categories || []).reduce(
        (total, category) => total + (category.items || []).length,
        0,
      ),
    [payload],
  );

  const hasDeferredSearch = deferredSearchQuery.trim().length > 0;

  const searchableCategories = useMemo(
    () => {
      if (!hasDeferredSearch) return [];

      return (payload?.categories || []).map((category) => ({
        category,
        items: (category.items || []).map((item) => {
          const productText = [
            item.name,
            item.description,
            (item as unknown as Record<string, unknown>).detailed_description,
            JSON.stringify(
              (item as unknown as Record<string, unknown>).content_schedule || {},
            ),
            item.unit_label,
            category.name,
            category.description,
          ]
            .filter(Boolean)
            .join(" ");

          const combinationText = (item.catalog_combinations || [])
            .map((combination) => {
              const includedItems = combinationItems(combination);
              return [
                combination.name,
                ...includedItems.map((included) => included.name),
                ...includedItems.map((included) => included.unit_label),
              ]
                .filter(Boolean)
                .join(" ");
            })
            .join(" ");

          return {
            item,
            searchText: `${productText} ${combinationText}`.toLowerCase(),
          };
        }),
      }));
    },
    [hasDeferredSearch, payload],
  );

  const filteredCategories = useMemo(() => {
    const query = deferredSearchQuery.trim().toLowerCase();

    if (!hasDeferredSearch || !query) {
      return payload?.categories || [];
    }

    return searchableCategories
      .map(({ category, items }) => {
        const filteredItems = items
          .filter(({ searchText }) => searchText.includes(query))
          .map(({ item }) => item);
        return {
          ...category,
          items: filteredItems,
        };
      })
      .filter((category) => category.items.length > 0);
  }, [
    deferredSearchQuery,
    hasDeferredSearch,
    payload,
    searchableCategories,
  ]);

  const orderedFilteredCategories = useMemo(() => {
    const categories = [...filteredCategories];

    return categories.sort((left, right) => {
      const leftIsOffers = isSubscriptionOffersCategory(left);
      const rightIsOffers = isSubscriptionOffersCategory(right);

      if (leftIsOffers !== rightIsOffers) {
        return leftIsOffers ? -1 : 1;
      }

      return 0;
    });
  }, [filteredCategories]);

  // Keep all categories searchable, but mount only the first batch of cards.
  // An intersection observer brings in more as the customer scrolls.
  const totalFilteredItems = useMemo(
    () => orderedFilteredCategories.reduce(
      (sum, category) => sum + (category.items || []).length, 0,
    ),
    [orderedFilteredCategories],
  );
  const visibleCategories = useMemo(() => {
    return orderedFilteredCategories.reduce(
      (state, category) => {
        if (state.remaining <= 0) return state;
        const visibleItems = category.items.slice(0, state.remaining);
        return {
          remaining: state.remaining - visibleItems.length,
          categories: visibleItems.length
            ? [...state.categories, { ...category, items: visibleItems }]
            : state.categories,
        };
      },
      {
        remaining: visibleItemLimit,
        categories: [] as typeof orderedFilteredCategories,
      },
    ).categories;
  }, [orderedFilteredCategories, visibleItemLimit]);

  useEffect(() => {
    setVisibleItemLimit(12);
  }, [deferredSearchQuery, payload]);

  useEffect(() => {
    if (visibleItemLimit >= totalFilteredItems) return;
    const node = loadMoreRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisibleItemLimit(totalFilteredItems);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (!entries[0]?.isIntersecting) return;
      observer.disconnect();
      startTransition(() => {
        setVisibleItemLimit((current) => Math.min(totalFilteredItems, current + 12));
      });
    }, { rootMargin: "650px 0px", threshold: 0 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [visibleItemLimit, totalFilteredItems, deferredSearchQuery]);

  const complimentaryChoicesByItem = useMemo(() => {
    const choicesByItem = new WeakMap<object, DisplayComplimentaryChoice[]>();

    (payload?.categories || []).forEach((category) => {
      (category.items || []).forEach((item) => {
        const itemRecord = item as unknown as Record<string, unknown>;
        choicesByItem.set(
          item,
          complimentaryChoices(
            item.complimentary_choices,
            itemRecord.complimentary_items,
            itemRecord.complementary_choices,
            itemRecord.complementary_items,
            itemRecord.available_complimentary_items,
            itemRecord.available_complementary_items,
            itemRecord.complimentary_selection,
            itemRecord.complementary_selection,
          ),
        );
      });
    });

    return choicesByItem;
  }, [payload]);

  const subscriptionItemKey = useCallback(
    (item: SubscriptionItem) => String(item.id || item.name),
    [],
  );

  const toggleSubscriptionCard = useCallback(
    (item: SubscriptionItem) => {
      const key = subscriptionItemKey(item);
      setExpandedItemKeys((current) => {
        const next = new Set(current);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
    },
    [subscriptionItemKey],
  );

  useEffect(() => {
    let cancelled = false;

    const loadMobileHeaderSession = async () => {
      try {
        const response = await fetch(MOBILE_HEADER_AUTH_SESSION_API, {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "include",
          cache: "no-store",
        });
        const session = (await response.json().catch(() => ({}))) as MobileHeaderSessionPayload;
        if (cancelled || !response.ok || !session.success) return;

        // The JWT endpoint, not the compatibility CSRF state, decides who is signed in.
        const identity = await getJwtAuthIdentity();
        if (cancelled) return;
        const user = identity.authenticated ? identity.user : null;
        setMobileHeaderUser(user);
        setMobileHeaderStorefrontEnabled(session.storefront_enabled !== false);
        setMobileHeaderCheckoutEnabled(session.commerce_checkout_enabled !== false);
        setMobileHeaderCartCount(Math.max(0, Number(session.cart_count || 0)));

        if (user?.role === "user") {
          const cartResponse = await fetch(MOBILE_HEADER_CART_COUNT_API, {
            method: "GET",
            headers: { Accept: "application/json" },
            credentials: "include",
            cache: "no-store",
          });
          const cartPayload = (await cartResponse.json().catch(() => ({}))) as {
            success?: boolean;
            count?: number;
          };
          if (!cancelled && cartResponse.ok && cartPayload.success) {
            const count = Number(cartPayload.count);
            if (Number.isFinite(count) && count >= 0) {
              setMobileHeaderCartCount(Math.trunc(count));
            }
          }
        }
      } catch {
        // Navigation remains usable even if session refresh temporarily fails.
      }
    };

    void loadMobileHeaderSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!mobileHeaderUser || mobileHeaderUser.role !== "user") return;

    const handleCartUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{
        count?: unknown;
        itemCount?: unknown;
        quantityCount?: unknown;
        quantities?: Record<string, unknown>;
      }>).detail;

      let count = Number(detail?.quantityCount);
      if ((!Number.isFinite(count) || count < 0) && detail?.quantities) {
        count = Object.values(detail.quantities).reduce<number>(
          (total, quantity) => total + Math.max(0, Number(quantity || 0)),
          0,
        );
      }
      if (!Number.isFinite(count) || count < 0) {
        count = Number(detail?.itemCount ?? detail?.count);
      }
      if (Number.isFinite(count) && count >= 0) {
        setMobileHeaderCartCount(Math.trunc(count));
      }
    };

    window.addEventListener("cart-updated", handleCartUpdated);
    return () => window.removeEventListener("cart-updated", handleCartUpdated);
  }, [mobileHeaderUser]);

  useEffect(() => {
    if (!mobileNavigationOpen || typeof document === "undefined") return;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileProfileMenuOpen(false);
        setMobileNavigationOpen(false);
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileNavigationOpen]);

  const handleMobileLogout = useCallback(async () => {
    if (mobileLoggingOut) return;

    setMobileLoggingOut(true);
    setMobileLogoutError("");

    try {
      const sessionResponse = await fetch(MOBILE_HEADER_AUTH_SESSION_API, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const sessionPayload = (await sessionResponse.json().catch(() => ({}))) as {
        success?: boolean;
        csrf_token?: string;
      };
      const token = String(sessionPayload.csrf_token || "").trim();

      if (!sessionResponse.ok || !sessionPayload.success || !token) {
        throw new Error(
          "Unable to create a logout security token. Refresh the page and try again.",
        );
      }

      const formBody = new URLSearchParams();
      formBody.set("csrf_token", token);

      const response = await fetch(MOBILE_HEADER_LOGOUT_API, {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "X-CSRF-Token": token,
        },
        body: formBody.toString(),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        message?: string;
        code?: string;
        redirect_url?: string;
      };

      if (!response.ok || !payload.success) {
        if (response.status === 400) {
          throw new Error(
            "Logout was rejected by CSRF validation. Refresh the page and try again.",
          );
        }
        if (payload.code === "csrf_failed") {
          throw new Error(
            "Your login session changed. Refresh the page and try logout again.",
          );
        }
        throw new Error(payload.message || `Logout failed (${response.status}).`);
      }

      notifyJwtAuthChanged();
      setMobileHeaderUser(null);
      setMobileHeaderCartCount(0);
      setMobileProfileMenuOpen(false);
      setMobileNavigationOpen(false);
      window.location.assign(payload.redirect_url || "/react/login");
    } catch (error) {
      setMobileLogoutError(
        error instanceof Error ? error.message : "Unable to log out.",
      );
    } finally {
      setMobileLoggingOut(false);
    }
  }, [mobileLoggingOut]);

  const selectedMobileAddress = useMemo(
    () =>
      (payload?.saved_addresses || []).find(
        (address) => address.id === selectedAddressId,
      ),
    [payload?.saved_addresses, selectedAddressId],
  );

  const filteredMobileSavedAddresses = useMemo(() => {
    const query = mobileLocationSearch.trim().toLowerCase();
    const addresses = payload?.saved_addresses || [];
    if (!query) return addresses;

    return addresses.filter((address) =>
      `${address.label} ${address.is_default ? "default" : ""}`
        .toLowerCase()
        .includes(query),
    );
  }, [mobileLocationSearch, payload?.saved_addresses]);

  const mobileLocationTitle = selectedMobileAddress
    ? selectedMobileAddress.label
    : locationLoading
      ? "Locating…"
      : payload?.location_required
        ? "Use current location"
        : mobileCurrentLocationName || "Current location";

  const mobileLocationSubtitle = selectedMobileAddress
    ? selectedMobileAddress.is_default
      ? "Saved delivery location · Default"
      : "Saved delivery location"
    : payload?.location_required
      ? "Tap to detect your nearby location"
      : "Current location selected";

  useEffect(() => {
    if (!mobileLocationPickerOpen || typeof document === "undefined") return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileLocationPickerOpen]);

  const symbol = payload?.currency_symbol || "₹";
  return (
    <>
      
      <main
        className="subscriptions-page"
        aria-busy={loading || searchQuery !== deferredSearchQuery}
      >
        <div className="subscriptions-page-container">
          <header
            className="subscriptions-mobile-location-header"
            aria-label="Delivery location"
          >
            <button
              className="subscriptions-mobile-location-trigger"
              type="button"
              aria-haspopup="dialog"
              aria-expanded={mobileLocationPickerOpen}
              onClick={() => {
                setMobileProfileMenuOpen(false);
                setMobileNavigationOpen(false);
                setMobileLocationSearch("");
                setMobileLocationPickerOpen(true);
              }}
            >
              <span className="subscriptions-mobile-location-icon" aria-hidden="true">
                {locationLoading ? (
                  <span className="subscriptions-mobile-location-spinner" />
                ) : (
                  <MapPin size={18} strokeWidth={2.4} />
                )}
              </span>
              <span className="subscriptions-mobile-location-copy">
                <span className="subscriptions-mobile-location-title-row">
                  <strong>{mobileLocationTitle}</strong>
                  <ChevronDown size={15} strokeWidth={2.6} aria-hidden="true" />
                </span>
                <small>{mobileLocationSubtitle}</small>
              </span>
            </button>

            <button
              className="subscriptions-mobile-profile-trigger"
              type="button"
              aria-label={mobileNavigationOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-controls="subscriptions-mobile-navigation"
              aria-expanded={mobileNavigationOpen}
              onClick={() => {
                setMobileLocationPickerOpen(false);
                setMobileProfileMenuOpen(false);
                setMobileLogoutError("");
                setMobileNavigationOpen((open) => !open);
              }}
            >
              <span className="subscriptions-mobile-menu-icon" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </button>
          </header>

          <nav
            className="subscriptions-mode-selector"
            aria-label="Choose shopping option"
          >
            <div className="subscriptions-mode-tabs">
              <Link
                className="subscriptions-mode-tab"
                to="/juice?delivery=one_day_delivery"
              >
                General Delivery
              </Link>

              <Link
                className="subscriptions-mode-tab"
                to="/juice?delivery=instant_delivery"
              >
                Quick Delivery
              </Link>

              <Link
                className="subscriptions-mode-tab active"
                to="/subscriptions"
                aria-current="page"
              >
                Subscriptions
              </Link>
            </div>
          </nav>

          <div className="subscriptions-mobile-search" aria-label="Search subscriptions">
            <div className="subscriptions-search-inner">
              <Search size={17} strokeWidth={2.1} />
              <input
                type="search"
                placeholder="Search juice, fruit boxes, smoothies…"
                aria-label="Search subscriptions"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  className="subscriptions-search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  ×
                </button>
              ) : null}
              <button
                type="button"
                className="subscriptions-mobile-search-button"
                onClick={(event) => {
                  const input = event.currentTarget
                    .closest(".subscriptions-search-inner")
                    ?.querySelector("input");
                  input?.blur();
                }}
              >
                Search
              </button>
            </div>
          </div>

          <section className="subscriptions-location">
            <div className="subscriptions-location-controls">
              <div className="subscriptions-search subscriptions-search-inline">
                <div className="subscriptions-search-inner">
                  <Search size={20} strokeWidth={2} />

                  <input
                    type="text"
                    placeholder="Search juice subscriptions..."
                    aria-label="Search subscriptions"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                  />

                  {searchQuery && (
                    <button
                      type="button"
                      className="subscriptions-search-clear"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
              <select
                className="subscriptions-location-select"
                value={selectedAddressId}
                disabled={locationBusy || locationLoading}
                aria-label="Select saved delivery address"
                onChange={(event) => void handleSavedAddressChange(event)}
              >
                <option value="" disabled>
                  {payload?.saved_addresses?.length
                    ? "Select saved address"
                    : "No saved addresses"}
                </option>
                {(payload?.saved_addresses || []).map((address) => (
                  <option value={address.id} key={address.id}>
                    {address.label}
                    {address.is_default ? " · Default" : ""}
                  </option>
                ))}
              </select>
              <button
                className="subscriptions-button subscriptions-current-location-button"
                type="button"
                disabled={locationBusy || locationLoading}
                onClick={() => void activateCurrentLocation()}
              >
                {locationLoading ? "Detecting…" : "Use Current Location"}
              </button>
            </div>
            {locationMessage ? (
              <span className="subscriptions-location-message">
                {locationMessage}
              </span>
            ) : null}
            {locationError ? (
              <span className="subscriptions-location-message error">
                {locationError}
              </span>
            ) : null}
          </section>

          {error ? <div className="subscriptions-alert">{error}</div> : null}
          {loading ? (
            <section
              className="subscriptions-skeleton"
              aria-label="Loading subscriptions"
              aria-busy="true"
            >
              <div className="subscriptions-skeleton-header" aria-hidden="true">
                <div className="subscriptions-skeleton-heading">
                  <span className="subscriptions-skeleton-line subscriptions-skeleton-title" />
                  <span className="subscriptions-skeleton-line subscriptions-skeleton-subtitle" />
                </div>
              </div>

              <div className="subscriptions-skeleton-grid" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, index) => (
                  <article
                    className="subscriptions-skeleton-card"
                    key={`subscription-skeleton-${index}`}
                  >
                    <div className="subscriptions-skeleton-media" />

                    <div className="subscriptions-skeleton-body">
                      <span className="subscriptions-skeleton-line subscriptions-skeleton-name" />
                      <span className="subscriptions-skeleton-line subscriptions-skeleton-description" />
                      <span className="subscriptions-skeleton-line subscriptions-skeleton-description short" />

                      <span className="subscriptions-skeleton-block subscriptions-skeleton-note" />

                      <div className="subscriptions-skeleton-price-row">
                        <span className="subscriptions-skeleton-block subscriptions-skeleton-price" />
                        <span className="subscriptions-skeleton-block subscriptions-skeleton-price" />
                      </div>

                      <div className="subscriptions-skeleton-menu">
                        <span className="subscriptions-skeleton-block subscriptions-skeleton-menu-row" />
                        <span className="subscriptions-skeleton-block subscriptions-skeleton-menu-row" />
                      </div>
                    </div>

                    <div className="subscriptions-skeleton-bottom">
                      <div className="subscriptions-skeleton-block subscriptions-skeleton-button" />
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
          {!loading && payload?.location_required ? (
            <div className="subscriptions-alert">
              Select a saved address or current location on the Juice catalog
              before choosing a subscription.
            </div>
          ) : null}

          {!loading && !itemCount && !error ? (
            <div className="subscriptions-empty">
              No subscription packages are currently available near this
              location.
            </div>
          ) : null}

          {!loading &&
            deferredSearchQuery.trim() !== "" &&
            filteredCategories.length === 0 && (
              <div className="subscriptions-empty">
                <Search size={30} strokeWidth={1.8} />

                <h3>No subscriptions found</h3>

                <p>
                  No subscriptions match "{deferredSearchQuery}".
                </p>

                <button
                  type="button"
                  className="subscriptions-button"
                  onClick={() => setSearchQuery("")}
                >
                  Clear Search
                </button>
              </div>
            )}

          <div className="subscriptions-categories-layout">
          {visibleCategories.map((category, categoryIndex) => (
            <section
              className={`subscriptions-category ${
                isSubscriptionOffersCategory(category)
                  ? "subscriptions-offers-category-section "
                  : ""
              }${
                category.items.length === 1
                  ? "subscriptions-category-single"
                  : "subscriptions-category-multi"
              }`}
              key={category.id}
            >
              {isSubscriptionOffersCategory(category) ? (
                <div
                  className="subscriptions-offers-hero"
                  aria-label="Mana Rover subscription offers"
                  style={
                    SUBSCRIPTION_OFFER_BACKGROUND_IMAGE
                      ? {
                          backgroundImage: `url(${SUBSCRIPTION_OFFER_BACKGROUND_IMAGE})`,
                        }
                      : undefined
                  }
                >
                  <div className="subscriptions-offers-hero-copy">
                    <span className="subscriptions-offers-hero-eyebrow">
                      MANA ROVER SUBSCRIPTIONS
                    </span>
                    <strong>Special Offers</strong>
                    <p>
                      Save more with selected subscription plans and limited-time
                      value packs.
                    </p>
                    <div className="subscriptions-offers-hero-pills">
                      <span>LIMITED-TIME VALUE</span>
                      <span>SUBSCRIPTION DEALS</span>
                      <span>
                        {category.items.length}{" "}
                        {category.items.length === 1 ? "OFFER" : "OFFERS"}
                      </span>
                    </div>
                  </div>

                  <div className="subscriptions-offers-hero-badge" aria-hidden="true">
                    <span>SAVE</span>
                    <strong>MORE</strong>
                    <small>with plans</small>
                  </div>
                </div>
              ) : null}

              <div className="subscriptions-category-heading">
                <div>
                  {isSubscriptionOffersCategory(category) ? (
                    <span className="subscriptions-offers-category-kicker">
                      CURATED SAVINGS
                    </span>
                  ) : null}
                  <h2>{category.name}</h2>
                  <p>{category.description}</p>
                </div>
                {isSubscriptionOffersCategory(category) ? (
                  <span className="subscriptions-offers-count-chip">
                    {category.items.length}{" "}
                    {category.items.length === 1 ? "offer" : "offers"}
                  </span>
                ) : null}
              </div>
              <div className="subscriptions-grid">
                {category.items.map((item, itemIndex) => (
                  <SubscriptionProductCard
                    key={String(item.id || item.name)}
                    item={item}
                    itemIndex={itemIndex}
                    categoryIndex={categoryIndex}
                    isOffer={isSubscriptionOffersCategory(category)}
                    mobileExpanded={expandedItemKeys.has(subscriptionItemKey(item))}
                    symbol={symbol}
                    choices={complimentaryChoicesByItem.get(item) || EMPTY_COMPLIMENTARY_CHOICES}
                    onToggle={toggleSubscriptionCard}
                  />
                ))}
              </div>
            </section>
          ))}
          </div>
          {visibleItemLimit < totalFilteredItems ? (
            <div ref={loadMoreRef} className="subscriptions-progressive-load" role="status" aria-live="polite">
              Loading more subscriptions…
            </div>
          ) : null}

        </div>
      </main>

      {mobileNavigationOpen && typeof document !== "undefined"
        ? createPortal(
            <>
              <button
                className="subscriptions-mobile-navigation-backdrop"
                type="button"
                aria-label="Close navigation menu"
                onClick={() => {
                  setMobileProfileMenuOpen(false);
                  setMobileNavigationOpen(false);
                }}
              />

              <nav
                id="subscriptions-mobile-navigation"
                className="subscriptions-mobile-navigation-menu"
                aria-label="Main navigation"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a")) {
                    setMobileProfileMenuOpen(false);
                    setMobileNavigationOpen(false);
                  }
                }}
              >
                {mobileLogoutError ? (
                  <span className="subscriptions-mobile-navigation-logout-error">
                    {mobileLogoutError}
                  </span>
                ) : null}

                <Link className="subscriptions-mobile-navigation-link" to="/">
                  Home
                </Link>

                {mobileHeaderUser ? (
                  <>
                    {mobileHeaderUser.role === "user" && mobileHeaderStorefrontEnabled ? (
                      <Link className="subscriptions-mobile-navigation-link" to="/juice">
                        GreenMart
                      </Link>
                    ) : null}

                    {mobileHeaderUser.role === "user" && mobileHeaderCheckoutEnabled ? (
                      <>
                        <Link className="subscriptions-mobile-navigation-link" to="/orders">
                          Orders
                        </Link>
                        <Link className="subscriptions-mobile-navigation-link" to="/addresses">
                          Addresses
                        </Link>
                        <Link
                          className="subscriptions-mobile-navigation-link"
                          to="/cart"
                          aria-label={`Open shopping cart. ${mobileHeaderCartCount} items.`}
                        >
                          <span aria-hidden="true" style={{ width: 20, height: 20, display: "inline-flex", flex: "0 0 auto" }}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9">
                              <circle cx="9" cy="20" r="1" />
                              <circle cx="18" cy="20" r="1" />
                              <path d="M3 4h2l2.3 10.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 1.9-1.4L21 8H6" />
                            </svg>
                          </span>
                          <span className="subscriptions-mobile-navigation-link-label">Basket</span>
                          <span className="subscriptions-mobile-navigation-count">
                            {mobileHeaderCartCount}
                          </span>
                        </Link>
                      </>
                    ) : null}

                    {mobileHeaderUser.role === "user" ? (
                      <Link
                        className="subscriptions-mobile-navigation-link"
                        to="/support/tickets"
                      >
                        Support
                      </Link>
                    ) : null}

                    <div className="subscriptions-mobile-navigation-user-menu">
                      <button
                        className="subscriptions-mobile-navigation-account"
                        type="button"
                        aria-label={mobileProfileMenuOpen ? "Close user menu" : "Open user menu"}
                        aria-haspopup="menu"
                        aria-expanded={mobileProfileMenuOpen}
                        onClick={() => setMobileProfileMenuOpen((open) => !open)}
                      >
                        <span className="subscriptions-mobile-navigation-account-icon" aria-hidden="true">
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            width="18"
                            height="18"
                          >
                            <circle cx="12" cy="8" r="4" />
                            <path d="M4 21a8 8 0 0 1 16 0" />
                          </svg>
                        </span>
                        <span className="subscriptions-mobile-navigation-account-copy">
                          <strong>{mobileHeaderUser.full_name || mobileHeaderUser.email}</strong>
                          <small>Account options</small>
                        </span>
                        <span className="subscriptions-mobile-navigation-account-chevron" aria-hidden="true">
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="m6 9 6 6 6-6" />
                          </svg>
                        </span>
                      </button>

                      {mobileProfileMenuOpen ? (
                        <div className="subscriptions-mobile-navigation-user-dropdown" role="menu">
                          <span className="subscriptions-mobile-navigation-user-name">
                            {mobileHeaderUser.full_name || mobileHeaderUser.email}
                          </span>
                          {mobileHeaderUser.role !== "admin" ? (
                            <Link
                              className="subscriptions-mobile-navigation-submenu-link"
                              role="menuitem"
                              to="/dashboard"
                            >
                              My Profile
                            </Link>
                          ) : null}
                          {mobileHeaderUser.role === "user" ? (
                            <Link
                              className="subscriptions-mobile-navigation-submenu-link"
                              role="menuitem"
                              to="/support/tickets"
                            >
                              My Support Tickets
                            </Link>
                          ) : null}
                          <button
                            className="subscriptions-mobile-navigation-submenu-link logout"
                            type="button"
                            role="menuitem"
                            onClick={() => void handleMobileLogout()}
                            disabled={mobileLoggingOut}
                          >
                            {mobileLoggingOut ? "Logging out..." : "Logout"}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <>
                    <Link className="subscriptions-mobile-navigation-link" to="/about-us">
                      About Us
                    </Link>
                    <Link className="subscriptions-mobile-navigation-link" to="/contact-us">
                      Contact Us
                    </Link>
                    <Link className="subscriptions-mobile-navigation-link" to="/react/login">
                      Login
                    </Link>
                    <Link className="subscriptions-mobile-navigation-link" to="/register/user">
                      Create Account
                    </Link>
                  </>
                )}
              </nav>
            </>,
            document.body,
          )
        : null}

      {mobileLocationPickerOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className="subscriptions-mobile-location-picker subscriptions-mobile-location-picker--open"
              role="dialog"
              aria-modal="true"
              aria-label="Select a location"
            >
              <div className="subscriptions-mobile-location-picker-header">
                <button
                  className="subscriptions-mobile-location-picker-back"
                  type="button"
                  aria-label="Close location selector"
                  onClick={() => setMobileLocationPickerOpen(false)}
                >
                  <ChevronLeft size={25} strokeWidth={2.4} aria-hidden="true" />
                </button>
                <h2>Select a location</h2>
              </div>

              <div className="subscriptions-mobile-location-picker-search">
                <Search size={20} strokeWidth={2.3} aria-hidden="true" />
                <input
                  autoFocus
                  type="search"
                  value={mobileLocationSearch}
                  onChange={(event) => setMobileLocationSearch(event.target.value)}
                  placeholder="Search saved locations..."
                  aria-label="Search saved locations"
                />
              </div>

              <div className="subscriptions-mobile-location-picker-scroll">
                <div className="subscriptions-mobile-location-action-card">
                  <button
                    className="subscriptions-mobile-location-action-row"
                    type="button"
                    disabled={locationBusy || locationLoading}
                    onClick={() => {
                      void (async () => {
                        const selected = await activateCurrentLocation();
                        if (selected) setMobileLocationPickerOpen(false);
                      })();
                    }}
                  >
                    <span
                      className="subscriptions-mobile-location-action-icon"
                      aria-hidden="true"
                    >
                      {locationLoading ? (
                        <span className="subscriptions-mobile-location-action-spinner" />
                      ) : (
                        <LocateFixed size={20} strokeWidth={2.3} />
                      )}
                    </span>
                    <span className="subscriptions-mobile-location-action-copy">
                      <strong>Use current location</strong>
                      <small>Detect your nearby area and refresh subscriptions</small>
                    </span>
                    <ChevronRight size={17} strokeWidth={2.2} aria-hidden="true" />
                  </button>
                </div>

                {locationError ? (
                  <p className="subscriptions-mobile-location-picker-feedback error">
                    {locationError}
                  </p>
                ) : locationMessage ? (
                  <p className="subscriptions-mobile-location-picker-feedback">
                    {locationMessage}
                  </p>
                ) : null}

                <section
                  className="subscriptions-mobile-saved-addresses"
                  aria-label="Saved addresses"
                >
                  <h3>SAVED ADDRESSES</h3>

                  {filteredMobileSavedAddresses.length ? (
                    filteredMobileSavedAddresses.map((address) => {
                      const selected = address.id === selectedAddressId;
                      return (
                        <button
                          className={`subscriptions-mobile-saved-address-card${
                            selected ? " selected" : ""
                          }`}
                          type="button"
                          key={address.id}
                          disabled={locationBusy || locationLoading}
                          onClick={() => {
                            void (async () => {
                              const success = await activateSavedAddress(address.id);
                              if (success) setMobileLocationPickerOpen(false);
                            })();
                          }}
                        >
                          <span
                            className="subscriptions-mobile-saved-address-icon"
                            aria-hidden="true"
                          >
                            <MapPin size={20} strokeWidth={2.1} />
                          </span>
                          <span className="subscriptions-mobile-saved-address-copy">
                            <span className="subscriptions-mobile-saved-address-title-row">
                              <strong>{address.label}</strong>
                              {selected ? (
                                <span className="subscriptions-mobile-saved-address-check">
                                  <Check size={12} strokeWidth={3} aria-hidden="true" />
                                </span>
                              ) : null}
                            </span>
                            <small>
                              {address.is_default
                                ? "Saved delivery location · Default"
                                : "Saved delivery location"}
                            </small>
                          </span>
                          <ChevronRight size={17} strokeWidth={2.1} aria-hidden="true" />
                        </button>
                      );
                    })
                  ) : (
                    <div className="subscriptions-mobile-saved-address-empty">
                      <MapPin size={22} strokeWidth={2} aria-hidden="true" />
                      <strong>
                        {mobileLocationSearch.trim()
                          ? "No saved addresses match your search"
                          : "No saved addresses yet"}
                      </strong>
                      <span>Use your current location to continue.</span>
                    </div>
                  )}
                </section>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
