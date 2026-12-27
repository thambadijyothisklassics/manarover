import "../styles/subscription-item-page.css";

import { memo, type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";

import { ApiRequestError, clearCart, getCart } from "../lib/api";

import {
  addSubscriptionToCart,
  getSubscriptionItem,
  SubscriptionApiError,
  subscriptionAssetUrl,
  type SubscriptionCatalogPayload,
  type SubscriptionCategory,
  type SubscriptionCombination,
  type SubscriptionIncludedItem,
  type SubscriptionItem,
  type SubscriptionPlanCode,
} from "../lib/subscriptionApi";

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
    excluded_dates?: Array<{
      date: string;
      reason?: string;
    }>;
  };
};

/**
 * Fast subscription detail navigation: share in-flight requests, keep a short
 * in-memory cache, and render a safe sessionStorage preview on reload.
 * Security tokens are NEVER persisted. Cached previews stay read-only until
 * the live server response verifies pricing, seller availability, and tokens.
 */
type SubscriptionDetailResponse = Awaited<ReturnType<typeof getSubscriptionItem>>;
type SubscriptionDetailCache = {
  savedAt: number;
  data: SubscriptionDetailResponse;
  verified: boolean;
};
const SUBSCRIPTION_DETAIL_CACHE_KEY = "mana-rover:subscription-detail:preview:v1";
const SUBSCRIPTION_DETAIL_CACHE_MAX_AGE_MS = 5 * 60_000;
const SUBSCRIPTION_DETAIL_FRESH_MS = 45_000;
const subscriptionDetailCache = new Map<string, SubscriptionDetailCache>();
const subscriptionDetailRequests = new Map<string, Promise<SubscriptionDetailResponse>>();

function safeItemId(value: string): string {
  try { return decodeURIComponent(value); }
  catch { return value; }
}

function readSubscriptionDetailCache(key: string): SubscriptionDetailCache | null {
  if (!key) return null;
  const memory = subscriptionDetailCache.get(key);
  if (memory) {
    if (Date.now() - memory.savedAt < SUBSCRIPTION_DETAIL_CACHE_MAX_AGE_MS) return memory;
    subscriptionDetailCache.delete(key);
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SUBSCRIPTION_DETAIL_CACHE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as {
      key?: string;
      savedAt?: number;
      data?: SubscriptionDetailResponse;
    };
    if (saved.key !== key || !saved.data?.item || !saved.data?.category ||
        !Number.isFinite(saved.savedAt) ||
        Date.now() - Number(saved.savedAt) >= SUBSCRIPTION_DETAIL_CACHE_MAX_AGE_MS) {
      return null;
    }
    const entry: SubscriptionDetailCache = {
      savedAt: Number(saved.savedAt),
      data: saved.data,
      verified: false, // Session previews contain no auth/CSRF credentials.
    };
    subscriptionDetailCache.set(key, entry);
    return entry;
  } catch { return null; }
}

function cacheSubscriptionDetail(key: string, data: SubscriptionDetailResponse): void {
  const savedAt = Date.now();
  subscriptionDetailCache.set(key, { savedAt, data, verified: true });
  if (subscriptionDetailCache.size > 8) {
    subscriptionDetailCache.delete(subscriptionDetailCache.keys().next().value as string);
  }
  if (typeof window === "undefined") return;
  // Only render-safe data is stored across reloads, never security tokens.
  try {
    const safeData = {
      item: data.item,
      category: data.category,
      payload: { currency_symbol: data.payload?.currency_symbol || "₹" },
    } as SubscriptionDetailResponse;
    window.sessionStorage.setItem(
      SUBSCRIPTION_DETAIL_CACHE_KEY,
      JSON.stringify({ key, savedAt, data: safeData }),
    );
  } catch { /* A full/disabled sessionStorage must not break the page. */ }
}

function requestSubscriptionDetailOnce(key: string): Promise<SubscriptionDetailResponse> {
  const existing = subscriptionDetailRequests.get(key);
  if (existing) return existing;
  const request = getSubscriptionItem(key)
    .then((data) => {
      cacheSubscriptionDetail(key, data);
      return data;
    })
    .finally(() => {
      if (subscriptionDetailRequests.get(key) === request) {
        subscriptionDetailRequests.delete(key);
      }
    });
  subscriptionDetailRequests.set(key, request);
  return request;
}


function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function tomorrow(): Date {
  const value = new Date();
  value.setHours(0, 0, 0, 0);
  value.setDate(value.getDate() + 1);
  return value;
}

function planDays(plan: SubscriptionPlanCode, customDays: number): number {
  if (plan === "weekly") return 7;
  if (plan === "monthly") return 30;
  if (plan === "three_months") return 90;
  return customDays;
}

const DELIVERY_WEEKDAY_CODES = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
];

function deliveryExclusionSettings(item?: SubscriptionItemWithSchedule | null) {
  const configured = item?.delivery_exclusions;
  const excludedWeekdays = new Set(
    configured
      ? configured.excluded_weekdays || []
      : ["sunday"],
  );
  const excludedDates = new Map<string, string>(
    (configured?.excluded_dates || []).map((entry) => [
      entry.date,
      entry.reason || "No delivery",
    ] as [string, string]),
  );
  return { excludedWeekdays, excludedDates };
}

function deliveryDateExclusionReason(
  value: string,
  item?: SubscriptionItemWithSchedule | null,
): string {
  const { excludedWeekdays, excludedDates } = deliveryExclusionSettings(item);
  const exactReason = excludedDates.get(value);
  if (exactReason) return exactReason;
  const parsed = new Date(`${value}T00:00:00`);
  const weekday = DELIVERY_WEEKDAY_CODES[parsed.getDay()];
  return excludedWeekdays.has(weekday)
    ? `No delivery on ${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`
    : "";
}

function deliveryDateAllowed(
  value: string,
  item?: SubscriptionItemWithSchedule | null,
): boolean {
  return !deliveryDateExclusionReason(value, item);
}

function generatedDates(
  calendarDays: number,
  item?: SubscriptionItemWithSchedule | null,
): string[] {
  const dates: string[] = [];
  const current = tomorrow();
  const { excludedWeekdays, excludedDates } = deliveryExclusionSettings(item);
  let normalDeliveryCount = 0;
  for (let offset = 0; offset < calendarDays; offset += 1) {
    const value = isoDate(current);
    const weekday = DELIVERY_WEEKDAY_CODES[current.getDay()];
    if (!excludedWeekdays.has(weekday)) {
      normalDeliveryCount += 1;
      if (!excludedDates.has(value)) dates.push(value);
    }
    current.setDate(current.getDate() + 1);
  }
  for (
    let scanned = 0;
    dates.length < normalDeliveryCount && scanned < 4000;
    scanned += 1
  ) {
    const value = isoDate(current);
    if (deliveryDateAllowed(value, item)) dates.push(value);
    current.setDate(current.getDate() + 1);
  }
  return dates;
}

function money(symbol: string, value: unknown): string {
  const number = Number(value || 0);
  return `${symbol}${Number.isFinite(number) ? number.toFixed(2) : "0.00"}`;
}

function choiceId(item: SubscriptionIncludedItem): string {
  return String(item.id || item.item_id || "");
}

function includedItems(
  combination: SubscriptionCombination | undefined,
): SubscriptionIncludedItem[] {
  return (
    combination?.included_catalog_items ||
    combination?.sub_items ||
    combination?.item_details ||
    []
  );
}

function scheduleEntries(
  item: SubscriptionItemWithSchedule,
): SubscriptionScheduleEntry[] {
  const schedule = item.content_schedule;
  const weekdays = (schedule?.weekday_entries || [])
    .filter((entry) => entry.is_active)
    .sort(
      (left, right) =>
        Number(left.weekday_index ?? 99) - Number(right.weekday_index ?? 99),
    );
  const exactDates = (schedule?.date_entries || [])
    .filter((entry) => entry.is_active && entry.schedule_date)
    .sort((left, right) =>
      String(left.schedule_date).localeCompare(String(right.schedule_date)),
    );
  return [...weekdays, ...exactDates];
}

function scheduleLabel(entry: SubscriptionScheduleEntry): string {
  if (entry.scope === "date" && entry.schedule_date) {
    const value = new Date(`${entry.schedule_date}T00:00:00`);
    return `Special date · ${value.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    })}`;
  }
  const weekday = String(entry.weekday || "Weekly delivery");
  return weekday.charAt(0).toUpperCase() + weekday.slice(1);
}

const SubscriptionHeroCarousel = memo(function SubscriptionHeroCarousel({
  item,
}: {
  item: SubscriptionItemWithSchedule;
}) {
  const scheduleSlides = useMemo(() => scheduleEntries(item), [item]);
  const weekdaySlides = useMemo(
    () => scheduleSlides.filter((entry) => entry.scope === "weekday"),
    [scheduleSlides],
  );
  const fallbackSlide: SubscriptionScheduleEntry = {
    id: `${item.id}-subscription-image`,
    scope: "weekday",
    title: item.name,
    description: item.description,
    image_url: item.image_url,
    is_active: true,
  };

  const slides = weekdaySlides.length
    ? weekdaySlides
    : scheduleSlides.length
      ? scheduleSlides
      : [fallbackSlide];
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [item.id]);

  useEffect(() => {
    if (slides.length <= 1) return;

    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slides.length);
    }, 3600);

    return () => window.clearInterval(timer);
  }, [item.id, slides.length]);

  const visibleIndex = Math.min(activeIndex, slides.length - 1);
  const active = slides[visibleIndex];
  const imageUrl = active.image_url || item.image_url;

  return (
    <div className="subscription-schedule-card">
      <div
        className="subscription-detail-media"
        aria-label={`${item.name} schedule carousel`}
        aria-live="polite"
      >
        {imageUrl ? (
          <img
            key={`${active.id}-${visibleIndex}`}
            className="subscription-detail-carousel-image"
            src={subscriptionAssetUrl(imageUrl)}
            alt={active.title || item.name}
            loading={visibleIndex === 0 ? "eager" : "lazy"}
            decoding="async"
            fetchPriority={visibleIndex === 0 ? "high" : "low"}
          />
        ) : (
          <span
            className="subscription-detail-carousel-placeholder"
            aria-hidden="true"
          >
            🛍️
          </span>
        )}

        <span className="subscription-detail-carousel-badge">Subscription</span>

        <div className="subscription-detail-carousel-caption">
          <span className="subscription-detail-carousel-label">
            {scheduleLabel(active)}
          </span>
          <strong>{active.title || item.name}</strong>
        </div>

        {slides.length > 1 ? (
          <div
            className="subscription-detail-carousel-dots"
            aria-label="Subscription schedule position"
          >
            {slides.map((slide, index) => (
              <button
                className={`subscription-detail-carousel-dot ${index === visibleIndex ? "active" : ""}`}
                type="button"
                aria-label={`Show ${scheduleLabel(slide)}`}
                aria-current={index === visibleIndex ? "true" : undefined}
                onClick={() => setActiveIndex(index)}
                key={`dot-${slide.id}`}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div className="subscription-daily-menu" aria-label="Daily menu">
        <strong className="subscription-daily-menu-heading">Daily menu</strong>
        <div className="subscription-daily-menu-list">
          {slides.map((slide, index) => (
            <button
              className={`subscription-daily-menu-row ${index === visibleIndex ? "active" : ""}`}
              type="button"
              aria-label={`Show ${scheduleLabel(slide)} image`}
              aria-current={index === visibleIndex ? "true" : undefined}
              onClick={() => setActiveIndex(index)}
              key={`menu-${slide.id}`}
            >
              <strong className="subscription-daily-menu-day">
                {scheduleLabel(slide)}
              </strong>
              <span className="subscription-daily-menu-title">
                {slide.title || item.name}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
});

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEK_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dateFromIso(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

const CalendarDateEditor = memo(function CalendarDateEditor({
  dates,
  minimumDate,
  exclusionReason,
  onReplace,
  activeDate,
  onActiveDateChange,
}: {
  dates: string[];
  minimumDate: string;
  exclusionReason: (value: string) => string;
  onReplace: (currentDate: string, nextDate: string) => void;
  activeDate: string | null;
  onActiveDateChange: (value: string | null) => void;
}) {
  const [viewDate, setViewDate] = useState(() =>
    dateFromIso(dates[0] || minimumDate),
  );

  useEffect(() => {
    if (activeDate && !dates.includes(activeDate)) {
      onActiveDateChange(null);
    }
  }, [activeDate, dates, onActiveDateChange]);

  useEffect(() => {
    if (activeDate) {
      setViewDate(dateFromIso(activeDate));
    }
  }, [activeDate]);

  const viewYear = viewDate.getFullYear();
  const viewMonth = viewDate.getMonth();
  const selectedDates = useMemo(() => new Set(dates), [dates]);
  const minimumMonth = dateFromIso(minimumDate);
  const canGoPrevious =
    viewYear > minimumMonth.getFullYear() ||
    (viewYear === minimumMonth.getFullYear() &&
      viewMonth > minimumMonth.getMonth());
  const calendarStart = new Date(viewYear, viewMonth, 1);
  calendarStart.setDate(calendarStart.getDate() - calendarStart.getDay());
  const cells = Array.from({ length: 42 }, (_, index) => {
    const value = new Date(calendarStart);
    value.setDate(calendarStart.getDate() + index);
    return value;
  });
  const minimumYear = dateFromIso(minimumDate).getFullYear();
  const maximumSelectedYear = dates.reduce(
    (maximum, value) => Math.max(maximum, dateFromIso(value).getFullYear()),
    Math.max(minimumYear, viewYear),
  );
  const years = Array.from(
    { length: Math.max(6, maximumSelectedYear - minimumYear + 3) },
    (_, index) => minimumYear + index,
  );

  function changeMonth(offset: number) {
    setViewDate(new Date(viewYear, viewMonth + offset, 1));
  }

  function chooseDate(value: Date) {
    if (!activeDate) return;
    const nextDate = isoDate(value);
    if (nextDate < minimumDate) return;
    if (exclusionReason(nextDate)) return;
    if (selectedDates.has(nextDate) && nextDate !== activeDate) return;
    onReplace(activeDate, nextDate);
    onActiveDateChange(null);
    setViewDate(new Date(value.getFullYear(), value.getMonth(), 1));
  }

  return (
    <section className="subscription-calendar">
        <div className="subscription-calendar-header">
          <button
            className="subscription-calendar-nav"
            type="button"
            aria-label="Previous month"
            disabled={!canGoPrevious}
            onClick={() => changeMonth(-1)}
          >
            ‹
          </button>
          <div className="subscription-calendar-title">
            <select
              className="subscription-calendar-select"
              aria-label="Calendar month"
              value={viewMonth}
              onChange={(event) =>
                setViewDate(
                  new Date(viewYear, Number(event.target.value), 1),
                )
              }
            >
              {MONTH_NAMES.map((name, index) => (
                <option value={index} key={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              className="subscription-calendar-select"
              aria-label="Calendar year"
              value={viewYear}
              onChange={(event) =>
                setViewDate(
                  new Date(Number(event.target.value), viewMonth, 1),
                )
              }
            >
              {years.map((year) => (
                <option value={year} key={year}>
                  {year}
                </option>
              ))}
            </select>
          </div>
          <button
            className="subscription-calendar-nav"
            type="button"
            aria-label="Next month"
            onClick={() => changeMonth(1)}
          >
            ›
          </button>
        </div>
        {activeDate ? (
          <div className="subscription-calendar-edit-banner" role="status">
            <div className="subscription-calendar-edit-copy">
              <strong>
                Editing delivery #{dates.indexOf(activeDate) + 1}
              </strong>
              <span>
                Current date: {activeDate} · Select the replacement below
              </span>
            </div>
            <button
              className="subscription-calendar-cancel"
              type="button"
              onClick={() => onActiveDateChange(null)}
            >
              Cancel
            </button>
          </div>
        ) : (
          <div className="subscription-calendar-idle">
            Select Edit beside a delivery date to make a change.
          </div>
        )}
        <div className="subscription-calendar-weekdays">
          {WEEK_DAYS.map((day) => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="subscription-calendar-grid">
          {cells.map((date) => {
            const value = isoDate(date);
            const selected = selectedDates.has(value);
            const active = value === activeDate;
            const duplicate = selected && !active;
            const unavailableReason = exclusionReason(value);
            const disabled =
              !activeDate ||
              value < minimumDate ||
              duplicate ||
              Boolean(unavailableReason);
            return (
              <button
                className={[
                  "subscription-calendar-day",
                  date.getMonth() !== viewMonth ? "other" : "",
                  selected && !activeDate ? "selected" : "",
                  active ? "edit-target" : "",
                  unavailableReason ? "excluded" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                type="button"
                key={value}
                disabled={disabled}
                aria-label={
                  unavailableReason
                    ? `${value} unavailable: ${unavailableReason}`
                    : `${active ? "Current date being edited" : selected ? "Existing delivery date" : "Choose"} ${value}`
                }
                title={unavailableReason || undefined}
                onClick={() => chooseDate(date)}
              >
                <span className="subscription-calendar-day-number">
                  {date.getDate()}
                </span>
                {selected && !activeDate ? (
                  <span className="subscription-calendar-dot" />
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="subscription-calendar-help">
          Choose a delivery from the list, then select its replacement date in
          the calendar. Dates before tomorrow, dates already used, excluded
          weekdays and admin-blocked festival or holiday dates are disabled.
        </div>
    </section>
  );
});

const DeliveryDateList = memo(function DeliveryDateList({
  dates,
  activeDate,
  onEdit,
}: {
  dates: string[];
  activeDate: string | null;
  onEdit: (date: string) => void;
}) {
  return (
    <section className="subscription-date-list">
      <p className="subscription-date-list-title">
        Delivery dates ({dates.length}) — choose a delivery to edit.
      </p>

      {dates.map((date, index) => (
        <div
          className={[
            "subscription-date-choice",
            date === activeDate ? "active" : "",
          ]
            .filter(Boolean)
            .join(" ")}
          key={`${date}-${index}`}
        >
          <span className="subscription-date-number">{index + 1}</span>
          <strong className="subscription-date-value">{date}</strong>
          <button
            className="subscription-date-edit"
            type="button"
            aria-pressed={date === activeDate}
            onClick={() => onEdit(date)}
          >
            {date === activeDate ? "Editing" : "Edit"}
          </button>
        </div>
      ))}
    </section>
  );
});


type SubscriptionCartLineLike = {
  is_subscription?: boolean;
  item_type?: string;
  quantity?: number;
};

function cartLineIsSubscription(row: SubscriptionCartLineLike): boolean {
  return (
    Boolean(row.is_subscription) ||
    String(row.item_type || "").trim().toLowerCase() === "subscription"
  );
}

function cartHasNonSubscriptionItems(cart: unknown): boolean {
  const items =
    cart &&
    typeof cart === "object" &&
    Array.isArray((cart as { items?: unknown[] }).items)
      ? (cart as { items: unknown[] }).items
      : [];

  return items.some((rawRow) => {
    if (!rawRow || typeof rawRow !== "object") return false;
    const row = rawRow as SubscriptionCartLineLike;
    const quantity = Number(row.quantity ?? 1);
    if (Number.isFinite(quantity) && quantity <= 0) return false;
    return !cartLineIsSubscription(row);
  });
}

function isMixedDeliveryTypeConflict(error: unknown): boolean {
  const code =
    error instanceof SubscriptionApiError
      ? String((error as SubscriptionApiError).code || "").trim().toUpperCase()
      : error instanceof ApiRequestError
        ? String((error as ApiRequestError).code || "").trim().toUpperCase()
        : "";

  const message =
    error instanceof Error ? String(error.message || "").toLowerCase() : "";

  return (
    code === "MIXED_FULFILLMENT_NOT_ALLOWED" ||
    code.includes("DELIVERY_TYPE") ||
    code.includes("CART_TYPE") ||
    message.includes("one delivery type at a time") ||
    message.includes("different delivery type") ||
    message.includes("another delivery type") ||
    message.includes("clear the current cart") ||
    (message.includes("delivery type") && message.includes("cart"))
  );
}

export function SubscriptionItemPage() {
  const { itemId = "" } = useParams<{ itemId: string }>();
  const navigate = useNavigate();
  const cacheKey = useMemo(() => safeItemId(itemId), [itemId]);
  const firstCached = useMemo(
    () => readSubscriptionDetailCache(cacheKey),
    [cacheKey],
  );
  const [detailState, setDetailState] = useState<{
    key: string;
    data: SubscriptionDetailResponse;
    verified: boolean;
  } | null>(() => firstCached ? {
    key: cacheKey,
    data: firstCached.data,
    verified: firstCached.verified && Date.now() - firstCached.savedAt < SUBSCRIPTION_DETAIL_FRESH_MS,
  } : null);
  const activeDetail = detailState?.key === cacheKey ? detailState : null;
  const payload: SubscriptionCatalogPayload | null = activeDetail?.data.payload || null;
  const category: SubscriptionCategory | null = activeDetail?.data.category || null;
  const item: SubscriptionItem | null = activeDetail?.data.item || null;
  const readyToAdd = Boolean(activeDetail?.verified);
  const [loading, setLoading] = useState(!firstCached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [deliveryTypeConflictOpen, setDeliveryTypeConflictOpen] = useState(false);
  const [deliveryTypeConflictBusy, setDeliveryTypeConflictBusy] = useState(false);
  const [deliveryTypeConflictError, setDeliveryTypeConflictError] = useState("");

  const initialItem = firstCached?.data.item;
  const initialMinDays = Math.max(1, Number(initialItem?.minimum_custom_days || 1));
  const initialPlan = initialItem?.allowed_plan_codes?.[0] || "weekly";
  const [sellerId, setSellerId] = useState(initialItem?.available_sellers?.[0]?.seller_id || "");
  const [combinationId, setCombinationId] = useState("");
  const [plan, setPlan] = useState<SubscriptionPlanCode>(initialPlan);
  const [customDays, setCustomDays] = useState(initialMinDays);
  const [customDaysInput, setCustomDaysInput] = useState(String(initialMinDays));
  const [quantity, setQuantity] = useState(1);
  const [dates, setDates] = useState<string[]>(() => initialItem
    ? generatedDates(planDays(initialPlan, initialMinDays), initialItem as SubscriptionItemWithSchedule)
    : []);
  const [complimentaryIds, setComplimentaryIds] = useState<string[]>([]);
  const [activeDeliveryDate, setActiveDeliveryDate] = useState<string | null>(null);
  // Avoid resetting the customer's dates/quantity when a background refresh completes.
  const formInitializedKeyRef = useRef(firstCached ? cacheKey : "");

  const initializeFormFor = useCallback((key: string, response: SubscriptionDetailResponse) => {
    if (formInitializedKeyRef.current === key) return;
    formInitializedKeyRef.current = key;
    const freshItem = response.item;
    const minimum = Math.max(1, Number(freshItem.minimum_custom_days || 1));
    const firstPlan = freshItem.allowed_plan_codes?.[0] || "weekly";
    setCustomDays(minimum);
    setCustomDaysInput(String(minimum));
    setPlan(firstPlan);
    setSellerId(freshItem.available_sellers?.[0]?.seller_id || "");
    setCombinationId("");
    setComplimentaryIds([]);
    setActiveDeliveryDate(null);
    setQuantity(1);
    setDates(generatedDates(planDays(firstPlan, minimum), freshItem as SubscriptionItemWithSchedule));
  }, []);

  useEffect(() => {
    if (!deliveryTypeConflictOpen || typeof document === "undefined") return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deliveryTypeConflictBusy) {
        setDeliveryTypeConflictOpen(false);
        setDeliveryTypeConflictError("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [deliveryTypeConflictOpen, deliveryTypeConflictBusy]);

  useEffect(() => {
    let cancelled = false;
    setError("");
    const cached = readSubscriptionDetailCache(cacheKey);
    const fresh = Boolean(cached?.verified && Date.now() - cached.savedAt < SUBSCRIPTION_DETAIL_FRESH_MS);
    if (cached) {
      setDetailState({ key: cacheKey, data: cached.data, verified: fresh });
      initializeFormFor(cacheKey, cached.data);
      setLoading(false);
    } else {
      setDetailState(null);
      setLoading(true);
    }
    if (fresh) { setRefreshing(false); return () => { cancelled = true; }; }
    setRefreshing(Boolean(cached));
    void requestSubscriptionDetailOnce(cacheKey)
      .then((result) => {
        if (cancelled) return;
        initializeFormFor(cacheKey, result);
        setDetailState({ key: cacheKey, data: result, verified: true });
        setError("");
      })
      .catch((unknownError) => {
        if (cancelled) return;
        setError(
          unknownError instanceof Error
            ? unknownError.message
            : "Unable to load this subscription. Please try again.",
        );
        // Cached pricing remains visible, but buying is disabled until verified.
        if (cached) setDetailState({ key: cacheKey, data: cached.data, verified: false });
      })
      .finally(() => {
        if (!cancelled) { setLoading(false); setRefreshing(false); }
      });
    return () => { cancelled = true; };
  }, [cacheKey, initializeFormFor]);

  const availableCombinations = useMemo(
    () =>
      (item?.catalog_combinations || []).filter((combination) =>
        (combination.available_seller_ids || []).includes(sellerId),
      ),
    [item, sellerId],
  );

  useEffect(() => {
    if (!availableCombinations.length) {
      setCombinationId("");
      return;
    }
    if (
      !availableCombinations.some(
        (combination) => combination.id === combinationId,
      )
    ) {
      setCombinationId(availableCombinations[0].id);
    }
  }, [availableCombinations, combinationId]);

  useEffect(() => {
    setComplimentaryIds((current) =>
      current.filter((id) => {
        const choice = (item?.complimentary_choices || []).find(
          (candidate) => choiceId(candidate) === id,
        );
        return (
          choice &&
          (!choice.available_seller_ids?.length ||
            choice.available_seller_ids.includes(sellerId))
        );
      }),
    );
  }, [item, sellerId]);

  const minimumCustomDays = Math.max(
    1,
    Number(item?.minimum_custom_days || 1),
  );
  const parsedCustomDays = /^\d+$/.test(customDaysInput)
    ? Number(customDaysInput)
    : Number.NaN;
  const customDaysInputValid =
    plan !== "custom" ||
    (Number.isFinite(parsedCustomDays) &&
      parsedCustomDays >= minimumCustomDays &&
      parsedCustomDays <= 365);
  const customDaysControlValue = Number.isFinite(parsedCustomDays)
    ? parsedCustomDays
    : customDays;
  const subscriptionCalendarDays = planDays(plan, customDays);
  const expectedDeliveryCount = useMemo(
    () => generatedDates(subscriptionCalendarDays, item as SubscriptionItemWithSchedule | null).length,
    [subscriptionCalendarDays, item],
  );
  const minimumDate = useMemo(() => isoDate(tomorrow()), [cacheKey]);
  const exclusionSettings = useMemo(
    () => deliveryExclusionSettings(item as SubscriptionItemWithSchedule | null),
    [item],
  );
  const exclusionReason = useCallback((value: string): string => {
    const excluded = exclusionSettings.excludedDates.get(value);
    if (excluded) return excluded;
    const date = new Date(`${value}T00:00:00`);
    const weekday = DELIVERY_WEEKDAY_CODES[date.getDay()];
    return exclusionSettings.excludedWeekdays.has(weekday)
      ? `No delivery on ${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}`
      : "";
  }, [exclusionSettings]);
  const symbol = payload?.currency_symbol || "₹";
  const complimentaryConfig = item?.complimentary_config || {
    max_items: 0,
    budget: 0,
  };
  const complimentaryChoices = (item?.complimentary_choices || []).filter(
    (choice) =>
      !choice.available_seller_ids?.length ||
      choice.available_seller_ids.includes(sellerId),
  );
  const complimentaryValue = complimentaryIds.reduce((total, id) => {
    const choice = complimentaryChoices.find(
      (candidate) => choiceId(candidate) === id,
    );
    return total + Number(choice?.catalog_price || 0);
  }, 0);
  const complimentaryValid =
    complimentaryIds.length <= Number(complimentaryConfig.max_items || 0) &&
    complimentaryValue <= Number(complimentaryConfig.budget || 0);
  const uniqueDates = new Set(dates);
  const datesValid =
    dates.length === expectedDeliveryCount &&
    dates.length > 0 &&
    uniqueDates.size === dates.length &&
    dates.every(
      (date) =>
        date >= minimumDate && !exclusionReason(date),
    );
  const unitPrice =
    plan === "custom"
      ? Number(item?.plan_prices?.custom_per_day || 0) * dates.length
      : Number(item?.plan_prices?.[plan] || 0);
  const total = unitPrice * quantity;

  function commitCustomDays(nextCustom: number) {
    const safeCustom = Math.max(
      minimumCustomDays,
      Math.min(365, Number.isFinite(nextCustom) ? nextCustom : minimumCustomDays),
    );
    setCustomDays(safeCustom);
    setCustomDaysInput(String(safeCustom));
    setDates(
      generatedDates(
        safeCustom,
        item as SubscriptionItemWithSchedule | null,
      ),
    );
  }

  function regenerate(nextPlan: SubscriptionPlanCode, nextCustom = customDays) {
    const safeCustom = Math.max(
      minimumCustomDays,
      Math.min(365, nextCustom || minimumCustomDays),
    );
    setPlan(nextPlan);
    setCustomDays(safeCustom);
    if (nextPlan === "custom") {
      setCustomDaysInput(String(safeCustom));
    }
    setDates(
      generatedDates(
        planDays(nextPlan, safeCustom),
        item as SubscriptionItemWithSchedule | null,
      ),
    );
  }

  function handleCustomDaysChange(rawValue: string) {
    // Keep the field editable while the user clears/retypes the number.
    // Do not immediately force the configured minimum back into the input.
    const digitsOnly = rawValue.replace(/\D/g, "").slice(0, 3);
    setCustomDaysInput(digitsOnly);

    if (!digitsOnly) return;

    const nextValue = Number(digitsOnly);
    if (nextValue < minimumCustomDays || nextValue > 365) return;

    setCustomDays(nextValue);
    setDates(
      generatedDates(
        nextValue,
        item as SubscriptionItemWithSchedule | null,
      ),
    );
  }

  function finishCustomDaysEditing() {
    commitCustomDays(parsedCustomDays);
  }

  function adjustCustomDays(change: number) {
    if (Number.isFinite(parsedCustomDays) && parsedCustomDays < minimumCustomDays) {
      commitCustomDays(minimumCustomDays);
      return;
    }

    const base = Number.isFinite(parsedCustomDays)
      ? parsedCustomDays
      : customDays;
    commitCustomDays(base + change);
  }

  const editDate = useCallback((currentDate: string, value: string) => {
    setDates((current) => current.map((date) =>
      date === currentDate ? value : date,
    ).sort());
  }, []);

  function toggleComplimentary(id: string) {
    setComplimentaryIds((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  }

  function currentSubscriptionCartRequest(csrfToken: string) {
    if (!item || !payload) return null;

    return {
      item_id: item.id,
      combination_id: combinationId,
      seller_id: sellerId,
      plan_code: plan,
      custom_days: plan === "custom" ? customDays : undefined,
      start_date: isoDate(tomorrow()),
      quantity,
      selected_delivery_dates: [...dates].sort(),
      complimentary_item_ids: [...complimentaryIds],
      csrf_token: csrfToken,
      subscription_csrf_token: payload.subscription_csrf_token,
    };
  }

  function finishSubscriptionCartAdd(message?: string) {
    const successMessage = message || "Subscription added to cart.";
    setDeliveryTypeConflictOpen(false);
    setDeliveryTypeConflictError("");
    setSuccess(successMessage);
    window.dispatchEvent(new Event("cart-updated"));
    navigate("/cart", {
      state: { message: successMessage },
    });
  }

  function keepExistingCart() {
    if (deliveryTypeConflictBusy) return;
    setDeliveryTypeConflictOpen(false);
    setDeliveryTypeConflictError("");
  }

  async function clearCartAndAddSubscription() {
    if (!item || !payload || !readyToAdd || deliveryTypeConflictBusy) return;

    setDeliveryTypeConflictBusy(true);
    setDeliveryTypeConflictError("");
    setError("");
    setSuccess("");

    try {
      let liveCart = await getCart();
      let csrfToken = String(liveCart.csrf_token || payload.csrf_token || "");

      let clearedCart;
      try {
        clearedCart = await clearCart(csrfToken);
      } catch (clearError) {
        if (
          clearError instanceof ApiRequestError &&
          String(clearError.code || "").toUpperCase() === "CSRF_FAILED"
        ) {
          liveCart = await getCart();
          csrfToken = String(liveCart.csrf_token || payload.csrf_token || "");
          clearedCart = await clearCart(csrfToken);
        } else {
          throw clearError;
        }
      }

      const request = currentSubscriptionCartRequest(
        String(clearedCart.csrf_token || csrfToken),
      );
      if (!request) {
        throw new Error("Subscription information is unavailable.");
      }

      const result = await addSubscriptionToCart(request);
      finishSubscriptionCartAdd(result.message);
    } catch (unknownError) {
      setDeliveryTypeConflictError(
        unknownError instanceof Error
          ? unknownError.message
          : "Unable to clear the cart and add this subscription. Please try again.",
      );
    } finally {
      setDeliveryTypeConflictBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item || !payload || !readyToAdd) {
      setError("Checking the latest subscription details. Please try again when the refresh completes.");
      return;
    }

    setError("");
    setSuccess("");
    setDeliveryTypeConflictError("");

    if (plan === "custom" && !customDaysInputValid) {
      setError(
        `Enter custom days between ${minimumCustomDays} and 365.`,
      );
      return;
    }

    if (!datesValid) {
      setError(
        `Select exactly ${expectedDeliveryCount} available delivery dates. Administrator-excluded weekdays and dates cannot be selected.`,
      );
      return;
    }

    if (!complimentaryValid) {
      setError("Complimentary selection exceeds the allowed count or value.");
      return;
    }

    if (availableCombinations.length && !combinationId) {
      setError("Select a subscription combination.");
      return;
    }

    setBusy(true);
    try {
      // Subscription cart writes use a different API route than HomePage product
      // writes. Check the authoritative commerce cart first so a subscription can
      // never silently create a mixed One-Day / Instant / Subscription cart.
      const liveCart = await getCart();

      if (cartHasNonSubscriptionItems(liveCart)) {
        setDeliveryTypeConflictOpen(true);
        return;
      }

      const request = currentSubscriptionCartRequest(
        String(liveCart.csrf_token || payload.csrf_token || ""),
      );
      if (!request) return;

      const result = await addSubscriptionToCart(request);
      finishSubscriptionCartAdd(result.message);
    } catch (unknownError) {
      // Backend guard remains the source-of-truth fallback for race conditions
      // where the cart changes after the pre-check.
      if (isMixedDeliveryTypeConflict(unknownError)) {
        setError("");
        setDeliveryTypeConflictOpen(true);
        return;
      }

      setError(
        unknownError instanceof SubscriptionApiError
          ? unknownError.message
          : unknownError instanceof Error
            ? unknownError.message
            : "Unable to add this subscription to the cart.",
      );
    } finally {
      setBusy(false);
    }
  }

  if ((loading || !error) && !item) {
    return (
      <>
        <main className="subscription-detail">
          <div className="subscription-detail-container" role="status" aria-label="Loading subscription details">
            <div className="subscription-loading-preview">
              <div className="subscription-skeleton-image" aria-hidden="true" />
              <div className="subscription-skeleton-copy" aria-hidden="true">
                <div className="subscription-skeleton-line" />
                <div className="subscription-skeleton-line short" />
                <div className="subscription-skeleton-line" />
                <div className="subscription-skeleton-line short" />
              </div>
            </div>
            <div className="subscription-loading">Loading subscription details…</div>
          </div>
        </main>
      </>
    );
  }

  if (!item || !category) {
    return (
      <>
        <main className="subscription-detail">
          <div className="subscription-alert">{error}</div>
          <Link className="subscription-detail-link" to="/subscriptions">
            ← Back to subscriptions
          </Link>
        </main>
      </>
    );
  }

  return (
    <>
      <main className="subscription-detail">
        <div className="subscription-detail-container">
          <div className="subscription-detail-top">
            <Link className="subscription-detail-link" to="/subscriptions">
              ← Back to subscriptions
            </Link>
            <Link className="subscription-detail-link" to="/cart">
              View cart
            </Link>
          </div>
          <div className="subscription-detail-layout">
            <form
              className="subscription-detail-card subscription-form"
              onSubmit={(event) => void handleSubmit(event)}
            >
              <section
                className="subscription-product-overview"
                aria-label={`${item.name} subscription overview`}
              >
                <div className="subscription-mobile-heading">
                  <span className="subscription-detail-eyebrow">
                    {category.name}
                  </span>
                  <h1>{item.name}</h1>
                </div>

                <SubscriptionHeroCarousel
                  item={item as SubscriptionItemWithSchedule}
                />

                <div className="subscription-detail-copy">
                  <span className="subscription-detail-eyebrow">
                    {category.name}
                  </span>
                  <h1>{item.name}</h1>
                  <p>{item.description}</p>

                  {(item as SubscriptionItemWithSchedule).detailed_description ? (
                    <div className="subscription-detailed-description">
                      {(item as SubscriptionItemWithSchedule).detailed_description}
                    </div>
                  ) : null}

                  <p>
                    <strong>{item.unit_label}</strong>
                    {item.sku ? ` · ${item.sku}` : ""}
                  </p>

                  <div className="subscription-price-grid">
                    <div className="subscription-price">
                      Weekly
                      <strong>{money(symbol, item.plan_prices.weekly)}</strong>
                    </div>
                    <div className="subscription-price">
                      Monthly
                      <strong>{money(symbol, item.plan_prices.monthly)}</strong>
                    </div>
                  </div>
                </div>

              </section>
              {refreshing ? (
                <div className="subscription-loading" role="status" aria-live="polite">
                  Checking current availability and prices…
                </div>
              ) : null}
              {error ? <div className="subscription-alert" role="alert">{error}</div> : null}
              {success ? (
                <div className="subscription-alert subscription-success">
                  {success}
                </div>
              ) : null}

              <div className="subscription-form-grid">
                {availableCombinations.length ? (
                  <div className="subscription-field subscription-full">
                    <span className="subscription-label">
                      Included subscription combination
                    </span>
                    <div className="subscription-option-list">
                      {availableCombinations.map((combination) => (
                        <label
                          className="subscription-option"
                          key={combination.id}
                        >
                          <input
                            type="radio"
                            name="combination"
                            value={combination.id}
                            checked={combinationId === combination.id}
                            onChange={() => setCombinationId(combination.id)}
                          />
                          <span>
                            <strong>{combination.name}</strong>
                            <small>{combination.description}</small>
                            <span className="subscription-items">
                              {includedItems(combination).map(
                                (included, index) => (
                                  <span
                                    className="subscription-item-row"
                                    key={`${choiceId(included)}-${index}`}
                                  >
                                    <span>{included.name}</span>
                                    <strong>
                                      {included.unit_label || "Item"}
                                      {Number(included.quantity || 1) > 1
                                        ? ` × ${included.quantity}`
                                        : ""}
                                    </strong>
                                  </span>
                                ),
                              )}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="subscription-field">
                  <label htmlFor="subscription-plan">Plan</label>
                  <select
                    id="subscription-plan"
                    className="subscription-input"
                    value={plan}
                    onChange={(event) =>
                      regenerate(event.target.value as SubscriptionPlanCode)
                    }
                  >
                    {item.allowed_plan_codes.map((code) => (
                      <option value={code} key={code}>
                        {code === "three_months"
                          ? "Three months"
                          : code[0].toUpperCase() +
                          code.slice(1).replace("_", " ")}
                      </option>
                    ))}
                  </select>
                </div>

                {plan === "custom" ? (
                  <div className="subscription-field">
                    <label htmlFor="custom-days">
                      Custom subscription period in calendar days (minimum {minimumCustomDays})
                    </label>
                    <div className="subscription-number-stepper">
                      <button
                        className="subscription-number-stepper-button"
                        type="button"
                        aria-label="Decrease custom subscription days"
                        disabled={customDaysControlValue <= minimumCustomDays}
                        onClick={() => adjustCustomDays(-1)}
                      >
                        −
                      </button>
                      <input
                        id="custom-days"
                        className="subscription-input"
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        value={customDaysInput}
                        aria-invalid={!customDaysInputValid}
                        onChange={(event) =>
                          handleCustomDaysChange(event.target.value)
                        }
                        onBlur={finishCustomDaysEditing}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowUp") {
                            event.preventDefault();
                            adjustCustomDays(1);
                          } else if (event.key === "ArrowDown") {
                            event.preventDefault();
                            adjustCustomDays(-1);
                          } else if (event.key === "Enter") {
                            event.preventDefault();
                            finishCustomDaysEditing();
                          }
                        }}
                      />
                      <button
                        className="subscription-number-stepper-button"
                        type="button"
                        aria-label="Increase custom subscription days"
                        disabled={customDaysControlValue >= 365}
                        onClick={() => adjustCustomDays(1)}
                      >
                        +
                      </button>
                    </div>
                    <span
                      className={`subscription-custom-days-help ${
                        customDaysInputValid ? "" : "invalid"
                      }`}
                    >
                      {customDaysInputValid
                        ? `Choose ${minimumCustomDays}–365 days. You can type a number or use − / +.`
                        : `Enter at least ${minimumCustomDays} days and no more than 365.`}
                    </span>
                  </div>
                ) : null}

                <div className="subscription-field">
                  <label htmlFor="subscription-quantity">Quantity</label>
                  <input
                    id="subscription-quantity"
                    className="subscription-input"
                    type="number"
                    min={1}
                    max={25}
                    value={quantity}
                    onChange={(event) =>
                      setQuantity(
                        Math.max(1, Math.min(25, Number(event.target.value || 1))),
                      )
                    }
                  />
                </div>

                <div className="subscription-field subscription-full">
                  <span className="subscription-label">
                    Delivery calendar ({dates.length} selected dates)
                  </span>

                  <div className="subscription-calendar-layout">
                    <CalendarDateEditor
                      dates={dates}
                      minimumDate={minimumDate}
                      exclusionReason={exclusionReason}
                      onReplace={editDate}
                      activeDate={activeDeliveryDate}
                      onActiveDateChange={setActiveDeliveryDate}
                    />

                    <DeliveryDateList
                      dates={dates}
                      activeDate={activeDeliveryDate}
                      onEdit={setActiveDeliveryDate}
                    />

                    <aside
                      className="subscription-plan-panel"
                      aria-label="Delivery and pricing summary"
                    >
                      <span className="subscription-plan-panel-eyebrow">
                        Delivery & pricing
                      </span>
                      <h3>Your plan at a glance</h3>
                      <p className="subscription-plan-panel-description">
                        Review the plan, deliveries, quantity and total.
                      </p>

                      <div className="subscription-plan-panel-grid">
                        <div className="subscription-plan-panel-item">
                          <span>Plan</span>
                          <strong>{plan.replace("_", " ")}</strong>
                        </div>
                        <div className="subscription-plan-panel-item">
                          <span>Deliveries</span>
                          <strong>{dates.length}</strong>
                        </div>
                        <div className="subscription-plan-panel-item">
                          <span>Plan price</span>
                          <strong>{money(symbol, unitPrice)}</strong>
                        </div>
                        <div className="subscription-plan-panel-item">
                          <span>Quantity</span>
                          <strong>{quantity}</strong>
                        </div>
                        <div className="subscription-plan-panel-item subscription-plan-panel-total">
                          <span>Total</span>
                          <strong>{money(symbol, total)}</strong>
                        </div>
                      </div>

                      <button
                        className="subscription-submit"
                        type="submit"
                        disabled={
                          busy ||
                          !readyToAdd ||
                          !sellerId ||
                          !customDaysInputValid ||
                          !datesValid ||
                          !complimentaryValid ||
                          (availableCombinations.length > 0 && !combinationId)
                        }
                      >
                        {busy ? "Adding subscription…" : !readyToAdd ? "Checking availability…" : "Add subscription to cart"}
                      </button>
                    </aside>
                  </div>
                </div>

                {Number(complimentaryConfig.max_items || 0) > 0 ? (
                  <div className="subscription-field subscription-full">
                    <span className="subscription-label">
                      Choose complimentary items — up to{" "}
                      {complimentaryConfig.max_items}, maximum value{" "}
                      {money(symbol, complimentaryConfig.budget)}
                    </span>
                    <div className="subscription-option-list">
                      {complimentaryChoices.map((choice) => {
                        const id = choiceId(choice);
                        return (
                          <label className="subscription-option" key={id}>
                            <input
                              type="checkbox"
                              checked={complimentaryIds.includes(id)}
                              onChange={() => toggleComplimentary(id)}
                            />
                            <span>
                              <strong>{choice.name}</strong>
                              <small>
                                {choice.unit_label || "Item"} · value{" "}
                                {money(symbol, choice.catalog_price)}
                              </small>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>

            </form>
          </div>
        </div>
      </main>

      {deliveryTypeConflictOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              className="subscription-delivery-conflict-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (
                  event.target === event.currentTarget &&
                  !deliveryTypeConflictBusy
                ) {
                  keepExistingCart();
                }
              }}
            >
              <section
                className="subscription-delivery-conflict-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="subscription-delivery-conflict-title"
                aria-describedby="subscription-delivery-conflict-copy"
              >
                <div
                  className="subscription-delivery-conflict-accent"
                  aria-hidden="true"
                />

                <button
                  className="subscription-delivery-conflict-close"
                  type="button"
                  aria-label="Close"
                  disabled={deliveryTypeConflictBusy}
                  onClick={keepExistingCart}
                >
                  ×
                </button>

                <div className="subscription-delivery-conflict-body">
                  <div
                    className="subscription-delivery-conflict-icon"
                    aria-hidden="true"
                  >
                    !
                  </div>

                  <h2
                    className="subscription-delivery-conflict-title"
                    id="subscription-delivery-conflict-title"
                  >
                    Different delivery type
                  </h2>

                  <p
                    className="subscription-delivery-conflict-copy"
                    id="subscription-delivery-conflict-copy"
                  >
                    Your cart already contains items from another delivery type.
                    To add this subscription, clear the current cart first.
                  </p>

                  <div className="subscription-delivery-conflict-rule">
                    <span
                      className="subscription-delivery-conflict-rule-mark"
                      aria-hidden="true"
                    >
                      i
                    </span>
                    <span>
                      Subscription, General Delivery, and Quick Delivery are
                      checked out separately. Items from the same delivery type
                      can still be added together.
                    </span>
                  </div>

                  {deliveryTypeConflictError ? (
                    <p
                      className="subscription-delivery-conflict-error"
                      role="alert"
                    >
                      {deliveryTypeConflictError}
                    </p>
                  ) : null}
                </div>

                <div className="subscription-delivery-conflict-actions">
                  <button
                    className="subscription-delivery-conflict-button secondary"
                    type="button"
                    disabled={deliveryTypeConflictBusy}
                    onClick={keepExistingCart}
                  >
                    Keep Existing Cart
                  </button>

                  <button
                    className="subscription-delivery-conflict-button primary"
                    type="button"
                    disabled={deliveryTypeConflictBusy}
                    onClick={() => void clearCartAndAddSubscription()}
                  >
                    {deliveryTypeConflictBusy
                      ? "Clearing Cart…"
                      : "Clear Cart & Add Subscription"}
                  </button>
                </div>
              </section>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

export default SubscriptionItemPage;
