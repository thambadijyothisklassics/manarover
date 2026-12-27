import "../styles/delivery-dispatch-geo.css";

import "../styles/delivery-dispatch-subscription-row.css";

import { OrderChatDrawer } from "../components/OrderChatDrawer";
import { buildDispatchGeoClusters, oldestFirst, validCoordinates, type GeoDispatchPoint } from "../lib/dispatchGeoClusters";
import {
  type FormEvent,
  type CSSProperties,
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
  errorMessage,
  DeliveryDispatchApiError,
  isAuthenticationError,
  loadAdminDispatch,
  loadManagerDispatch,
  previewMultipleBookings,
  findNearbyBatchOptions,
  joinNearbyDeliveryBatch,
  saveManagerDispatchPlan,
  type DispatchPageResponse,
  type DispatchPageRole,
} from "../services/deliveryDispatchApi";
import "../styles/delivery-dispatch.css";
import { useDeliverySocket, type LiveSocketEvent } from "../hooks/useDeliverySocket";

// A consistent palette keeps each nearby drop-off group visually identifiable.
const AREA_COLORS = [
  "#2563eb", "#dc2626", "#059669", "#9333ea", "#d97706",
  "#0891b2", "#be185d", "#4f46e5", "#65a30d", "#b45309",
];


function dispatchDropLocation(row: DispatchBookingRow): {latitude: number; longitude: number} | null {
  // The backend sends verified drop_latitude/drop_longitude on ready bookings.
  const address = row.delivery_address || {};
  const candidates = [
    [row.drop_latitude, row.drop_longitude],
    [row.customer_latitude, row.customer_longitude],
    [address.latitude ?? address.lat, address.longitude ?? address.lng ?? address.lon],
  ];
  for (const [latitude, longitude] of candidates) {
    if (!validCoordinates(latitude, longitude)) continue;
    if (Number(latitude) === 0 && Number(longitude) === 0) continue; // uninitialized legacy GPS
    return {latitude: Number(latitude), longitude: Number(longitude)};
  }
  return null;
}

function dispatchCreatedAt(row: DispatchBookingRow): string {
  return String(row.created_at || row.order_created_at || row.placed_at || "");
}

// Delivery promises belong to the ORDER, not to the geographic area.
// Never group geographically by expected date, selected slot, or order time:
// nearby deliveries may have completely different schedules.
const GEO_DISPATCH_SERVICE_KEY = "customer-dropoff-location";

function dispatchExpectedSchedule(row: DispatchBookingRow, scheduledDate = ""):
  {expectedDate: string; expectedTime: string} {
  const firstWindow = (row.promised_delivery_windows || [])[0];
  const expectedDate = String(scheduledDate || row.promised_delivery_date ||
    row.fulfillment_summary?.promised_delivery_date || firstWindow?.date || "").trim();
  const expectedTime = String(
    row.promised_delivery_time_label || row.selected_delivery_time_label ||
    row.fulfillment_summary?.promised_delivery_time_label ||
    row.fulfillment_summary?.selected_delivery_time_label || firstWindow?.time_label ||
    selectedDeliveryTimes(row).slice().sort().join(" & ") || ""
  ).trim();
  return {expectedDate, expectedTime};
}

// This is a presentation-only grouping for dispatch planning. There is NO
// schedule update API call: each original promised date/window stays intact.
function clusterScheduleGroups(points: readonly GeoDispatchPoint[]) {
  const byOrder = new Map<string, GeoDispatchPoint[]>();
  for (const point of points) {
    const key = point.orderKey || point.bookingId;
    const rows = byOrder.get(key) || [];
    rows.push(point);
    byOrder.set(key, rows);
  }
  const groups = new Map<string, {label: string; bookingIds: string[]; orderCount: number}>();
  for (const rows of byOrder.values()) {
    const schedules = [...new Set(rows.map(p => `${p.expectedDate || "Date not set"} · ${p.expectedTime || "Time not set"}`))];
    const label = schedules.length === 1 ? schedules[0] : "Different promised windows within order";
    const group = groups.get(label) || {label, bookingIds: [], orderCount: 0};
    group.orderCount++;
    for (const point of rows) if (!group.bookingIds.includes(point.bookingId)) group.bookingIds.push(point.bookingId);
    groups.set(label, group);
  }
  return [...groups.values()].sort((a,b) => a.label.localeCompare(b.label));
}

function displayDispatchTime(value: string): string {
  if (!value) return "Time not recorded";
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return "Time not recorded";
  return new Intl.DateTimeFormat("en-IN", {day:"2-digit",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"}).format(timestamp);
}

function mapsLocation(lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat.toFixed(6)},${lon.toFixed(6)}`)}`;
}

interface DeliveryDispatchPageProps {
  mode: "admin" | "manager";
}

function label(value: unknown): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase(),
    );
}

function readableDate(value: string): string {
  if (!value) return "Date unavailable";
  const parsed = new Date(`${value}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsed);
}


interface FulfillmentSummary {
  product_types?: string[];
  delivery_time_slots?: string[];
  selected_delivery_time_slots?: string[];
  delivery_types?: string[];
  promised_delivery_date?: string;
  promised_delivery_time_label?: string;
  promised_delivery_label?: string;
  selected_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
}

interface DeliveryWindow {
  slot?: string;
  slot_key?: string;
  label?: string;
  date?: string;
  start_time?: string;
  end_time?: string;
  time_label?: string;
  start_at?: string;
  end_at?: string;
  timezone?: string;
}

interface SubscriptionDeliveryOption {
  id: string;
  selection_id: string;
  sequence: number;
  scheduled_date: string;
  status: string;
  delivery_assignment_status?: string;
  delivery_person_id?: string;
  delivery_person_name?: string;
  delivery_batch_id?: string;
  is_completed?: boolean;
  is_assigned?: boolean;
  available_for_selection?: boolean;
  draft?: {
    id?: string;
    draft_number?: string;
    delivery_person_name?: string;
  } | null;
}

type DispatchBookingRow = Record<string, any> & {
  booking_id?: string;
  id?: string;
  is_subscription_booking?: boolean;
  subscription_order_id?: string;
  subscription_item_name?: string;
  subscription_plan_code?: string;
  subscription_deliveries?: SubscriptionDeliveryOption[];
  default_selection_id?: string;
  product_type?: string;
  delivery_time_slot?: string;
  selected_delivery_time_slot?: string;
  selected_delivery_time_slots?: string[];
  customer_selected_delivery_time_slots?: string[];
  delivery_type?: string;
  promised_delivery_date?: string;
  promised_delivery_time_label?: string;
  promised_delivery_label?: string;
  selected_delivery_time_label?: string;
  promised_delivery_start_at?: string;
  promised_delivery_end_at?: string;
  promised_delivery_windows?: DeliveryWindow[];
  delivery_schedule_timezone?: string;
  delivery_status?: string;
  fulfillment_summary?: FulfillmentSummary;
  items?: Array<Record<string, any>>;
};

function fulfillmentValues(
  row: DispatchBookingRow,
  key: keyof FulfillmentSummary,
  directKey: "product_type" | "delivery_time_slot" | "delivery_type",
): string[] {
  const values = [
    ...(row.fulfillment_summary?.[key] || []),
    String(row[directKey] || ""),
  ].map(String).map((value) => value.trim()).filter(Boolean);
  return [...new Map(values.map((value) => [value.toLowerCase(), value])).values()];
}

function deliveryTypesForRow(row: DispatchBookingRow): string[] {
  if (row.is_subscription_booking) return ['subscription'];
  // The booking's item snapshot is authoritative. A parent checkout may
  // contain both Quick and General items and must not make each seller
  // booking appear in both delivery-speed filters.
  const itemTypes = (row.items || [])
    .map((item) => String(item.delivery_type || "").trim().toLowerCase())
    .filter(Boolean);
  if (itemTypes.length) return [...new Set(itemTypes)];
  const bookingTypes = Array.isArray(row.delivery_types)
    ? row.delivery_types.map((value: unknown) => String(value || '').trim().toLowerCase()).filter(Boolean)
    : [];
  if (bookingTypes.length) return [...new Set(bookingTypes)];
  return fulfillmentValues(row, 'delivery_types', 'delivery_type')
    .map((value) => value.toLowerCase());
}

function isInstantDelivery(row: DispatchBookingRow): boolean {
  return deliveryTypesForRow(row).includes("instant_delivery");
}

function instantDeliverySelectionLabel(row: DispatchBookingRow): string {
  const direct = String(
    row.selected_delivery_time_label ||
      row.fulfillment_summary?.selected_delivery_time_label ||
      "",
  ).trim();

  if (direct) return direct;

  const itemLabel = (row.items || [])
    .map((item) => String(item.selected_delivery_time_label || "").trim())
    .find(Boolean);

  return itemLabel || "10 min - 30 min";
}

function deliveryTimeLabel(value: string): string {
  return value === "both" ? "Morning & Evening" : label(value);
}

function concreteDeliveryTimes(values: unknown): string[] {
  const rawValues = Array.isArray(values) ? values : [values];
  const result: string[] = [];

  rawValues.forEach((value) => {
    const clean = String(value || "").trim().toLowerCase();
    const slots = clean === "both" ? ["morning", "evening"] : [clean];
    slots.forEach((slot) => {
      if (["morning", "evening"].includes(slot) && !result.includes(slot)) {
        result.push(slot);
      }
    });
  });

  return result;
}

function concreteFallbackDeliveryTimes(values: unknown): string[] {
  const source = Array.isArray(values) ? values : [values];
  return concreteDeliveryTimes(
    source.filter(
      (value) => String(value || "").trim().toLowerCase() !== "both",
    ),
  );
}

function selectedDeliveryTimes(row: DispatchBookingRow): string[] {
  // Purchased-item/customer selections are authoritative. Generic
  // availability (`both`) is never presented as a customer selection.
  const itemSlots = (row.items || []).flatMap((item) =>
    concreteDeliveryTimes(
      item.customer_selected_delivery_time_slots ||
        item.selected_delivery_time_slots ||
        item.selected_delivery_time_slot,
    ),
  );
  const uniqueItemSlots = [...new Set(itemSlots)];
  if (uniqueItemSlots.length) return uniqueItemSlots;

  const sources: unknown[] = [
    row.customer_selected_delivery_time_slots,
    row.selected_delivery_time_slots,
    row.fulfillment_summary?.selected_delivery_time_slots,
    row.selected_delivery_time_slot,
  ];

  for (const source of sources) {
    const slots = concreteDeliveryTimes(source);
    if (slots.length) return slots;
  }

  const scheduled = concreteDeliveryTimes(
    deliveryWindows(row).map((window) => window.slot),
  );
  if (scheduled.length) return scheduled;

  const fallback = concreteFallbackDeliveryTimes([
    row.delivery_time_slot,
    ...(row.fulfillment_summary?.delivery_time_slots || []),
  ]);
  if (fallback.length) return fallback;

  return [];
}

function deliveryTypeLabel(value: string): string {
  if (value === "instant_delivery") return "Quick Delivery";
  if (value === "one_day_delivery") return "General Delivery";
  return label(value);
}

function formatEstimatedDate(value: unknown): string {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const dateOnly = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const parsed = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12)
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

function formatEstimatedClock(value: unknown): string {
  const parsed = new Date(String(value || ""));
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).format(parsed);
}

function formatConfiguredClock(value: unknown): string {
  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return "";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
}

function deliveryWindows(row: DispatchBookingRow): DeliveryWindow[] {
  const direct = Array.isArray(row.promised_delivery_windows)
    ? row.promised_delivery_windows.filter(Boolean)
    : [];
  const itemWindows = (row.items || []).flatMap((item) =>
    Array.isArray(item.promised_delivery_windows)
      ? item.promised_delivery_windows.filter(Boolean)
      : [],
  );
  const windows = direct.length ? direct : itemWindows;
  if (windows.length) {
    const seen = new Set<string>();
    return windows.filter((window) => {
      const key = [
        window.slot || window.slot_key,
        window.date,
        window.start_at || window.start_time,
        window.end_at || window.end_time,
      ].join("|");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  const date = row.promised_delivery_date || row.fulfillment_summary?.promised_delivery_date;
  const timeLabel =
    row.promised_delivery_label ||
    row.promised_delivery_time_label ||
    row.fulfillment_summary?.promised_delivery_label ||
    row.fulfillment_summary?.promised_delivery_time_label;
  const startAt = row.promised_delivery_start_at || row.fulfillment_summary?.promised_delivery_start_at;
  const endAt = row.promised_delivery_end_at || row.fulfillment_summary?.promised_delivery_end_at;
  return date || timeLabel || startAt || endAt
    ? [{ date, time_label: timeLabel, start_at: startAt, end_at: endAt, timezone: row.delivery_schedule_timezone || "Asia/Kolkata" }]
    : [];
}

function deliveryEstimateLabel(window: DeliveryWindow): string {
  const date = formatEstimatedDate(window.date || window.start_at);

  // For quick delivery, start_at/end_at are calculated from the actual
  // booking time (+10 minutes through +30 minutes). Prefer those exact
  // timestamps over a generic saved label.
  const exactStart = formatEstimatedClock(window.start_at);
  const exactEnd = formatEstimatedClock(window.end_at);
  const configuredStart = formatConfiguredClock(window.start_time);
  const configuredEnd = formatConfiguredClock(window.end_time);
  const savedLabel = String(window.time_label || "").trim();

  const time =
    exactStart || exactEnd
      ? exactStart && exactEnd
        ? `${exactStart} – ${exactEnd}`
        : exactStart || exactEnd
      : savedLabel ||
        (configuredStart && configuredEnd
          ? `${configuredStart} – ${configuredEnd}`
          : configuredStart || configuredEnd);

  const rawSlot = String(window.slot || window.slot_key || "").toLowerCase();
  const slot =
    rawSlot && rawSlot !== "instant" ? deliveryTimeLabel(rawSlot) : "";

  return [slot, date, time ? `${time} IST` : ""].filter(Boolean).join(" · ");
}

export function DeliveryDispatchPage({
  mode,
}: DeliveryDispatchPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] =
    useSearchParams();
  const draftId = searchParams.get("draft_id") || "";

  const [data, setData] =
    useState<DispatchPageResponse | null>(null);
  const [
    subscriptionDaySelections,
    setSubscriptionDaySelections,
  ] =
    useState<Record<string, string>>({});
  const [riderDiagnostics, setRiderDiagnostics] = useState<{
    order_count?: number;
    riders_checked?: number;
    reasons?: Array<{code: string; count: number; message: string}>;
  } | null>(null);
  const [suggestedGroups, setSuggestedGroups] = useState<Array<{
    booking_ids: string[];
    order_keys: string[];
    booking_count: number;
    order_count: number;
    candidate_count: number;
    suggested_rider_name?: string;
  }>>([]);
  const [unassignableOrders, setUnassignableOrders] = useState<Array<{
    order_key: string;
    reason: string;
  }>>([]);
  const [selectedIds, setSelectedIds] = useState<
    string[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Rendering large dispatch tables all at once can block the browser thread.
  // Keep the complete list for selection/grouping, but render rows incrementally.
  const [rowLimit, setRowLimit] = useState(60);
  const [nearbyBatchOptions, setNearbyBatchOptions] = useState<Array<{
    batch_id: string;
    batch_number: string;
    delivery_person_name: string;
    combined_order_count: number;
    drop_distance_km: number;
  }>>([]);
  const [joiningBatchId, setJoiningBatchId] = useState("");
  const [checkingNearby, setCheckingNearby] = useState(false);
  const [nearbyMergeMessage, setNearbyMergeMessage] = useState("");
  const [previewing, setPreviewing] = useState(false);
  const [chatSelection, setChatSelection] = useState<{ bookingId: string; orderId: string } | null>(null);
  const [clusterRadiusKm, setClusterRadiusKm] = useState(15);
  // Planned dispatch is separate from each customer's original promised date/time.
  const [plannedDate, setPlannedDate] = useState("");
  const [plannedTime, setPlannedTime] = useState("");
  const [savingPlan, setSavingPlan] = useState(false);
  const [planMessage, setPlanMessage] = useState("");
  const [planError, setPlanError] = useState("");
  const [clusterFilter, setClusterFilter] = useState("all");
  const [bookingSort, setBookingSort] = useState<"oldest" | "newest" | "area">("oldest");
  const [error, setError] = useState("");
  // Completion is a history view, never part of the actionable dispatch queue.
  const [bookingStatusFilter, setBookingStatusFilter] = useState<"ongoing" | "completed">("ongoing");
  const [productTypeFilter, setProductTypeFilter] = useState("all");
  const [deliveryTimeFilter, setDeliveryTimeFilter] = useState("all");
  // Quick and General queues are separate; URL allows an explicit General courier view.
  const [deliveryTypeFilter, setDeliveryTypeFilter] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('delivery_type');
    return requested === 'instant_delivery' || requested === 'one_day_delivery'
      ? requested : 'all';
  });

  const pageRole: DispatchPageRole =
    mode === "admin" ? "admin" : "manager";

  // Share a single HTTP request between initial load, socket changes and the
  // polling fallback. Deduplication is in-flight only; every later refresh
  // still verifies the live dispatch state on the backend.
  const requestRef = useRef<{key: string; promise: Promise<DispatchPageResponse>} | null>(null);
  const currentQueueKey = `${mode}:${draftId}`;
  const activeQueueKeyRef = useRef(currentQueueKey);
  const pausedRef = useRef(false);
  useEffect(() => {
    activeQueueKeyRef.current = currentQueueKey;
    pausedRef.current = previewing || selectedIds.length > 0 || savingPlan;
  }, [currentQueueKey, previewing, selectedIds.length, savingPlan]);
  const lastBackgroundRequestRef = useRef(0);
  const backgroundRequestRef = useRef<Promise<DispatchPageResponse> | null>(null);
  const lastPayloadRef = useRef("");

  const requestSnapshot = useCallback((): Promise<DispatchPageResponse> => {
    const key = `${mode}:${draftId}`;
    if (requestRef.current?.key === key) return requestRef.current.promise;
    const promise = mode === "admin" ? loadAdminDispatch(draftId) : loadManagerDispatch(draftId);
    requestRef.current = {key, promise};
    void promise.finally(() => {
      if (requestRef.current?.promise === promise) requestRef.current = null;
    }).catch(() => {});
    return promise;
  }, [mode, draftId]);

  const mergeSubscriptionSelections = useCallback((response: DispatchPageResponse, preserve: boolean) => {
    setSubscriptionDaySelections(current => {
      const next: Record<string, string> = preserve ? {...current} : {};
      for (const rawRow of response.booking_rows || []) {
        const row = rawRow as DispatchBookingRow;
        if (row.is_subscription_booking && row.subscription_order_id &&
            (!preserve || !next[row.subscription_order_id])) {
          next[row.subscription_order_id] = String(row.default_selection_id || "");
        }
      }
      // Do not trigger expensive map/table rendering for identical selections.
      const keys = Object.keys(next);
      return keys.length === Object.keys(current).length &&
        keys.every(key => current[key] === next[key]) ? current : next;
    });
  }, []);

  async function load() {
    const requestedKey = `${mode}:${draftId}`;
    // Keep the existing bookings visible while a manual refresh is happening.
    if (!data) setLoading(true);
    setRefreshing(true);
    setError("");
    try {
      const response = await requestSnapshot();
      if (activeQueueKeyRef.current !== requestedKey) return;
      lastPayloadRef.current = JSON.stringify(response);
      lastBackgroundRequestRef.current = Date.now();
      setData(response);
      setSelectedIds([]);
      mergeSubscriptionSelections(response, false);
    } catch (requestError) {
      if (activeQueueKeyRef.current !== requestedKey) return;
      if (isAuthenticationError(requestError)) {
        window.location.assign(
          `/react/login?next=${encodeURIComponent(location.pathname + location.search)}`,
        );
        return;
      }
      setError(errorMessage(requestError, "Unable to load delivery dispatch."));
    } finally {
      if (activeQueueKeyRef.current === requestedKey) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, draftId]);

  const refreshBackground = useCallback(() => {
    // Socket events often arrive in bursts for unrelated seller/driver changes.
    // Coalesce them and preserve the current manual selection/date-time editor.
    if (pausedRef.current || document.visibilityState !== "visible") return;
    if (backgroundRequestRef.current) return;
    const now = Date.now();
    if (now - lastBackgroundRequestRef.current < 3500) return;
    lastBackgroundRequestRef.current = now;
    const key = `${mode}:${draftId}`;
    const promise = requestSnapshot();
    backgroundRequestRef.current = promise;
    void promise.then(response => {
      if (activeQueueKeyRef.current !== key || pausedRef.current) return;
      const payload = JSON.stringify(response);
      if (payload === lastPayloadRef.current) return;
      lastPayloadRef.current = payload;
      setData(response);
      mergeSubscriptionSelections(response, true);
    }).catch(() => {
      // Preserve the current queue; manual refresh presents actionable errors.
    }).finally(() => {
      if (backgroundRequestRef.current === promise) backgroundRequestRef.current = null;
    });
  }, [mode, draftId, requestSnapshot, mergeSubscriptionSelections]);

  // WebSocket pushes keep the page fresh. Polling is only a low-frequency
  // fallback and never runs while the tab is hidden or a selection is active.
  useEffect(() => {
    const interval = window.setInterval(refreshBackground, 30000);
    return () => window.clearInterval(interval);
  }, [refreshBackground]);

  const socketChange = useCallback((event: LiveSocketEvent) => {
    if (event.type === "live_changed") refreshBackground();
  }, [refreshBackground]);
  useDeliverySocket(socketChange, { active: Boolean(data) });

  function bookingIdOf(
    rawRow: Record<string, unknown>,
  ): string {
    const row = rawRow as DispatchBookingRow;
    if (
      row.is_subscription_booking &&
      row.subscription_order_id
    ) {
      return (
        subscriptionDaySelections[
          row.subscription_order_id
        ] ||
        String(row.default_selection_id || "")
      );
    }
    return String(
      row.booking_id || row.id || "",
    );
  }

  function selectedSubscriptionDelivery(
    row: DispatchBookingRow,
  ): SubscriptionDeliveryOption | null {
    if (!row.is_subscription_booking) {
      return null;
    }
    const selectedId = bookingIdOf(row);
    return (
      (row.subscription_deliveries || []).find(
        (delivery) =>
          delivery.selection_id === selectedId,
      ) || null
    );
  }

  function rowIsAvailable(
    row: DispatchBookingRow,
  ): boolean {
    if (!row.is_subscription_booking) {
      return Boolean(
        row.available_for_selection,
      );
    }
    return Boolean(
      selectedSubscriptionDelivery(row)
        ?.available_for_selection,
    );
  }

  const allBookingRows = useMemo(
    () => (data?.booking_rows || []) as DispatchBookingRow[],
    [data?.booking_rows],
  );

  const productTypeOptions = useMemo(
    () => [...new Set(allBookingRows.flatMap((row) =>
      fulfillmentValues(row, "product_types", "product_type"),
    ))].sort((a, b) => a.localeCompare(b)),
    [allBookingRows],
  );

  const subscriptionDayCompleted = (day: SubscriptionDeliveryOption) =>
    Boolean(day.is_completed) || ["completed", "delivered"].includes(
      String(day.delivery_assignment_status || day.status || "").toLowerCase(),
    );

  const filteredBookingRows = useMemo(
    () => allBookingRows.filter((row) => {
      const subscriptionDays = row.is_subscription_booking ? (row.subscription_deliveries || []) : [];
      const isCompleted = row.is_subscription_booking
        ? subscriptionDays.some(subscriptionDayCompleted)
        : Boolean(row.completed) || ["completed", "delivered"].includes(
            String(row.status || row.delivery_status || "").toLowerCase(),
          ) || ["completed", "delivered"].includes(
            String(row.delivery_assignment?.status || "").toLowerCase(),
          );
      const isOngoing = row.is_subscription_booking
        ? subscriptionDays.some((day) => !subscriptionDayCompleted(day))
        : !isCompleted;
      if (bookingStatusFilter === "completed" ? !isCompleted : !isOngoing) return false;
      const productTypes = fulfillmentValues(row, "product_types", "product_type");
      const deliveryTimes = selectedDeliveryTimes(row);
      const deliveryTypes = deliveryTypesForRow(row);
      const productMatches = productTypeFilter === "all" || productTypes.some(
        (value) => value.toLowerCase() === productTypeFilter.toLowerCase(),
      );
      const timeMatches = deliveryTimeFilter === "all" || (
        deliveryTimeFilter === "both"
          ? deliveryTimes.includes("morning") && deliveryTimes.includes("evening")
          : deliveryTimes.includes(deliveryTimeFilter)
      );
      const typeMatches = deliveryTypeFilter === "all" || deliveryTypes.includes(deliveryTypeFilter);
      return productMatches && timeMatches && typeMatches;
    }),
    [allBookingRows, deliveryTimeFilter, deliveryTypeFilter, productTypeFilter, bookingStatusFilter],
  );

  // One customer order may contain several seller pickups. The backend always
  // expands a selected leg to the entire order; never color/select only part
  // of a split order or group its legs into incompatible area buckets.
  const regularOrderReadiness = useMemo(() => {
    const groups = new Map<string, DispatchBookingRow[]>();
    allBookingRows.filter((row) => !row.is_subscription_booking).forEach((row) => {
      const key = String(row.parent_order_id || row.order_id || bookingIdOf(row));
      const related = groups.get(key) || [];
      related.push(row);
      groups.set(key, related);
    });
    return new Map([...groups.entries()].map(([key, rows]) => [key, {
      allReady: rows.every((row) => rowIsAvailable(row)),
    }] as const));
  }, [allBookingRows]);

  // Plan clusters only from eligible, GPS-located bookings. This never assigns
  // anyone automatically: existing server-side preview decides rider eligibility.
  const clusterPoints = useMemo(() => filteredBookingRows.flatMap((row) => {
    if (bookingStatusFilter !== "ongoing" || !rowIsAvailable(row)) return [];
    const location = dispatchDropLocation(row);
    const id = bookingIdOf(row);
    if (!location || !id) return [];
    const scheduledDate = row.is_subscription_booking
      ? (row.subscription_deliveries || []).find((day) => day.selection_id === id)?.scheduled_date || ""
      : "";
    const orderKey = row.is_subscription_booking
      ? `${row.subscription_order_id || id}:${scheduledDate}`
      : String(row.parent_order_id || row.order_id || id);
    const orderState = row.is_subscription_booking ? null : regularOrderReadiness.get(orderKey);
    if (orderState && !orderState.allReady) return [];
    const point: GeoDispatchPoint = {
      bookingId: id,
      orderKey,
      ...location,
      createdAt: dispatchCreatedAt(row),
      serviceKey: GEO_DISPATCH_SERVICE_KEY,
      // Metadata only: never used in spatial clustering or written to the DB.
      ...dispatchExpectedSchedule(row, scheduledDate),
    };
    return [point];
  }), [filteredBookingRows, bookingStatusFilter, subscriptionDaySelections, regularOrderReadiness]);

  const geoClusters = useMemo(() => buildDispatchGeoClusters(clusterPoints, clusterRadiusKm),
    [clusterPoints, clusterRadiusKm]);
  const clusterByBookingId = useMemo(() => new Map(geoClusters.flatMap((cluster) =>
    cluster.bookingIds.map((id) => [id, cluster] as const))), [geoClusters]);
  const noGpsCount = bookingStatusFilter === "ongoing"
    ? filteredBookingRows.filter((row) => rowIsAvailable(row) && !dispatchDropLocation(row)).length : 0;
  const waitingSplitOrderCount = bookingStatusFilter === "ongoing"
    ? filteredBookingRows.filter((row) => !row.is_subscription_booking && rowIsAvailable(row) &&
        !regularOrderReadiness.get(String(row.parent_order_id || row.order_id || bookingIdOf(row)))?.allReady).length : 0;

  const geoMapLocations = useMemo(() => {
    const points = geoClusters.flatMap((cluster) => cluster.points.map((point) => ({
      point, cluster,
    })));
    if (!points.length) return [];
    const latitudes = points.map(({point}) => point.latitude);
    const longitudes = points.map(({point}) => point.longitude);
    const avgLat = latitudes.reduce((sum, n) => sum + n, 0) / latitudes.length;
    const projectionScale = Math.max(0.15, Math.abs(Math.cos(avgLat * Math.PI / 180)));
    const xCoords = longitudes.map((lon) => lon * projectionScale);
    const minX = Math.min(...xCoords), maxX = Math.max(...xCoords);
    const minLat = Math.min(...latitudes), maxLat = Math.max(...latitudes);
    const lonSpan = Math.max(maxX - minX, 0.01), latSpan = Math.max(maxLat - minLat, 0.01);
    return points.map(({point,cluster}, index) => ({
      key: `${point.bookingId}-${index}`,
      x: 36 + ((xCoords[index] - minX) / lonSpan) * 728,
      y: 310 - ((point.latitude - minLat) / latSpan) * 268,
      color: AREA_COLORS[cluster.colorIndex], label: cluster.id.replace("area-", ""),
      customerLocation: mapsLocation(point.latitude, point.longitude),
    }));
  }, [geoClusters]);

  const visibleBookingRows = useMemo(() => filteredBookingRows.filter((row) => {
    if (clusterFilter === "all") return true;
    const cluster = clusterByBookingId.get(bookingIdOf(row));
    if (clusterFilter === "ungrouped") return !cluster && rowIsAvailable(row);
    return cluster?.id === clusterFilter;
  }).sort((a, b) => {
    const aCluster = clusterByBookingId.get(bookingIdOf(a));
    const bCluster = clusterByBookingId.get(bookingIdOf(b));
    if (bookingSort === "area") {
      const order = (aCluster?.id || "zzz").localeCompare(bCluster?.id || "zzz", undefined, {numeric: true});
      if (order) return order;
    }
    const cmp = oldestFirst({createdAt: dispatchCreatedAt(a)}, {createdAt: dispatchCreatedAt(b)});
    return (bookingSort === "newest" ? -cmp : cmp) || String(bookingIdOf(a)).localeCompare(String(bookingIdOf(b)));
  }), [filteredBookingRows, clusterByBookingId, clusterFilter, bookingSort, subscriptionDaySelections]);

  // Keep all rows available for GPS selection and rider comparison, while
  // limiting the DOM cost of the large booking table to a small first page.
  useEffect(() => {setRowLimit(60);}, [bookingStatusFilter, productTypeFilter, deliveryTimeFilter, deliveryTypeFilter, clusterFilter, bookingSort]);
  const renderedBookingRows = useMemo(() => visibleBookingRows.slice(0, rowLimit), [visibleBookingRows, rowLimit]);

  const dispatchTypeCounts = useMemo(() => ({
    quick: filteredBookingRows.filter((row) => deliveryTypesForRow(row).includes('instant_delivery')).length,
    general: filteredBookingRows.filter((row) => deliveryTypesForRow(row).includes('one_day_delivery')).length,
    subscriptions: filteredBookingRows.filter((row) => deliveryTypesForRow(row).includes('subscription')).length,
    actionable: bookingStatusFilter === "ongoing"
      ? filteredBookingRows.filter((row) => rowIsAvailable(row)).length
      : 0,
  }), [filteredBookingRows, subscriptionDaySelections, bookingStatusFilter]);

  const availableSelectionIds = useMemo(
    () =>
      visibleBookingRows
        .map((rawRow) => {
          const row =
            rawRow as DispatchBookingRow;
          return bookingStatusFilter === "ongoing" && rowIsAvailable(row)
            ? bookingIdOf(row)
            : "";
        })
        .filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      visibleBookingRows,
      subscriptionDaySelections,
      bookingStatusFilter,
    ],
  );

  function toggleBooking(
    bookingId: string,
    selected: boolean,
  ) {
    setSelectedIds((current) => {
      if (selected) {
        return current.includes(bookingId)
          ? current
          : [...current, bookingId];
      }

      return current.filter(
        (value) => value !== bookingId,
      );
    });
  }

  function toggleAll(selected: boolean) {
    setSelectedIds(
      selected
        ? availableSelectionIds
        : [],
    );
  }

  function changeSubscriptionDay(
    row: DispatchBookingRow,
    nextSelectionId: string,
  ) {
    const orderId = String(
      row.subscription_order_id || "",
    );
    const previousSelectionId = bookingIdOf(row);
    setSubscriptionDaySelections((current) => ({
      ...current,
      [orderId]: nextSelectionId,
    }));
    setSelectedIds((current) => {
      if (!current.includes(previousSelectionId)) {
        return current;
      }
      const nextDelivery = (
        row.subscription_deliveries || []
      ).find(
        (delivery) =>
          delivery.selection_id ===
          nextSelectionId,
      );
      if (
        !nextDelivery?.available_for_selection
      ) {
        return current.filter(
          (value) =>
            value !== previousSelectionId,
        );
      }
      return current.map((value) =>
        value === previousSelectionId
          ? nextSelectionId
          : value,
      );
    });
  }

  async function saveSelectedDispatchSchedule() {
    setPlanError("");
    setPlanMessage("");
    if (!data?.csrf_token || selectedIds.length === 0) {
      setPlanError("Select at least one RoverMart booking or a nearby area first.");
      return;
    }
    if (!plannedDate || !plannedTime) {
      setPlanError("Set both the planned delivery date and time (IST).");
      return;
    }
    const selectedRows = allBookingRows.filter((row) => selectedIds.includes(bookingIdOf(row)));
    const wrongTypes = selectedRows.filter((row) => row.is_subscription_booking ||
      isInstantDelivery(row) || !deliveryTypesForRow(row).includes("one_day_delivery"));
    if (wrongTypes.length || selectedRows.length !== selectedIds.length) {
      setPlanError("Scheduling here supports available RoverMart bookings only. Select RoverMart in the speed filter; Quick Commerce and subscriptions keep their own schedules.");
      return;
    }
    setSavingPlan(true);
    try {
      const response = await saveManagerDispatchPlan(data.csrf_token, {
        booking_ids: selectedIds,
        planned_delivery_date: plannedDate,
        planned_delivery_time: plannedTime,
      });
      let refreshedSuccessfully = false;
      try {
        const refreshed = mode === "admin"
          ? await loadAdminDispatch(draftId)
          : await loadManagerDispatch(draftId);
        lastPayloadRef.current = JSON.stringify(refreshed);
        setData(refreshed);
        refreshedSuccessfully = true;
      } catch {
        // The schedule was already saved successfully; do not falsely report
        // a failed write just because refreshing the dispatch queue failed.
      }
      setSuggestedGroups([]);
      setUnassignableOrders([]);
      setRiderDiagnostics(null);
      setPlanMessage(`${response.booking_count} booking(s) across ${response.order_count} order(s) planned for ${plannedDate} at ${plannedTime} IST. Customer expected dates and times remain unchanged.${refreshedSuccessfully ? "" : " Refresh the page to view the saved plan."}`);
    } catch (requestError) {
      if (isAuthenticationError(requestError)) {
        window.location.assign(`/react/login?next=${encodeURIComponent(location.pathname + location.search)}`);
        return;
      }
      setPlanError(errorMessage(requestError, "Unable to save delivery date and time."));
    } finally {
      setSavingPlan(false);
    }
  }

  async function joinSelectedNearbyBatch(batchId: string) {
    if (!data?.csrf_token || !selectedIds.length) return;
    if (!window.confirm("Add the selected ready orders to this rider's existing delivery batch? The server will recheck distance, dates, capacity and route.")) return;
    setJoiningBatchId(batchId);
    setNearbyMergeMessage("");
    try {
      const result = await joinNearbyDeliveryBatch(data.csrf_token, selectedIds, batchId);
      setNearbyMergeMessage(`Added ${result.new_booking_count} booking(s) to ${result.batch_number}.`);
      setNearbyBatchOptions([]);
      setSuggestedGroups([]);
      setUnassignableOrders([]);
      setRiderDiagnostics(null);
      setError("");
      setSelectedIds([]);
      // Refresh the current queue so the added orders are no longer selectable.
      const refreshed = mode === "admin" ? await loadAdminDispatch(draftId) : await loadManagerDispatch(draftId);
      lastPayloadRef.current = JSON.stringify(refreshed);
      setData(refreshed);
    } catch (requestError) {
      setNearbyMergeMessage(errorMessage(requestError, "Unable to join the nearby batch."));
    } finally {
      setJoiningBatchId("");
    }
  }

  // ManaRover: an older dispatch backend responds HTTP 400 without rider_diagnostics.
  // Always let the manager independently check whether the existing rider's
  // assigned, unstarted batch can safely accept the selected nearby order.
  async function checkNearbyBatches(ids: string[]): Promise<void> {
    if (!data?.csrf_token || !ids.length) return;
    setCheckingNearby(true);
    setNearbyBatchOptions([]);
    setNearbyMergeMessage("");
    try {
      const result = await findNearbyBatchOptions(data.csrf_token, ids);
      const options = Array.isArray(result.options) ? result.options : [];
      setNearbyBatchOptions(options);
      if (!options.length) {
        setNearbyMergeMessage(
          "No safely mergeable, unstarted batch was found for these bookings. " +
          "The same GPS area is not enough: delivery dates/windows, capacity, " +
          "pickup route and the rider's other commitments must also match. " +
          "Try a different planned dispatch time or another available rider."
        );
      }
    } catch (lookupError) {
      if (lookupError instanceof DeliveryDispatchApiError && lookupError.status === 404) {
        setNearbyMergeMessage(
          "Nearby batch lookup is not registered on FastAPI. " +
          "Install the accompanying backend module and restart the server."
        );
      } else if (isAuthenticationError(lookupError)) {
        setNearbyMergeMessage("Your login has expired. Sign in again and retry.");
      } else {
        setNearbyMergeMessage(errorMessage(lookupError, "Unable to check nearby batches."));
      }
    } finally {
      setCheckingNearby(false);
    }
  }

  async function previewSelection(ids: string[]) {
    if (!ids.length || !data?.csrf_token) {
      setError("Select at least one available seller booking.");
      return;
    }
    setPreviewing(true);
    setError("");
    setSuggestedGroups([]);
    setUnassignableOrders([]);
    setRiderDiagnostics(null);
    setNearbyBatchOptions([]);
    setNearbyMergeMessage("");
    try {
      const response = await previewMultipleBookings(
        data.csrf_token, ids, draftId,
      );
      if (!response.preview?.candidates?.length) {
        setError("No delivery person currently qualifies for this route. Check rider GPS, capacity and availability.");
        return;
      }
      sessionStorage.setItem("deliveryDispatchPreview", JSON.stringify(response));
      navigate("/delivery-dispatch/preview", { state: response });
    } catch (requestError) {
      const payload = requestError instanceof DeliveryDispatchApiError
        ? requestError.payload : null;
      const validGroups = Array.isArray(payload?.suggested_groups)
        ? payload.suggested_groups.filter((group): group is {
            booking_ids: string[]; order_keys: string[]; booking_count: number;
            order_count: number; candidate_count: number; suggested_rider_name?: string;
          } => Boolean(group && typeof group === "object" &&
              Array.isArray((group as {booking_ids?: unknown}).booking_ids) &&
              (group as {booking_ids: string[]}).booking_ids.length)) : [];
      const blocked = Array.isArray(payload?.unassignable_orders)
        ? payload.unassignable_orders.filter((row): row is {order_key: string; reason: string} =>
            Boolean(row && typeof row === "object" && "order_key" in row)) : [];
      setSuggestedGroups(validGroups);
      setUnassignableOrders(blocked);
      const details = payload?.rider_diagnostics;
      setRiderDiagnostics(details && typeof details === "object" && !Array.isArray(details)
        ? details as {order_count?: number; riders_checked?: number; reasons?: Array<{code: string; count: number; message: string}>}
        : null);
      setError(errorMessage(requestError, "Unable to compare delivery people."));
      // Some installed backend versions return HTTP 400 instead of 409 and
      // omit rider_diagnostics. Do not hide the safe merge path in those cases.
      // The merge API always rechecks actual rider availability and route safety.
      const reasonRows = details && typeof details === "object" && !Array.isArray(details)
        ? (details as { reasons?: Array<{code?: string}> }).reasons
        : undefined;
      const reasonIsBusy = Array.isArray(reasonRows) &&
        reasonRows.some((reason) => reason.code === "already_busy");
      const previewMessage = errorMessage(requestError, "");
      const noRiderResponse = payload?.code === "cluster_no_eligible_rider" ||
        /no single delivery person|no eligible rider|no delivery person|already delivering|reserved in this time slot|no rider.*available/i.test(previewMessage);
      if (reasonIsBusy || noRiderResponse) {
        await checkNearbyBatches(ids);
      }

    } finally {
      setPreviewing(false);
    }
  }

  async function preview(event: FormEvent) {
    event.preventDefault();
    await previewSelection(selectedIds);
  }

  const summary = data?.summary || {};
  const allSelected =
    availableSelectionIds.length > 0 &&
    availableSelectionIds.every((value) =>
      selectedIds.includes(value),
    );

  return (
    <main className={mode === "admin" ? "mr-admin-page mr-admin-dispatch" : "dispatch-page"}>
      <div className="dispatch-page-container">
      <section className="dispatch-heading-react">
        <div>
          <span className="dispatch-eyebrow">
            {mode === "admin"
              ? "Administrator"
              : "Seller Delivery Manager"}
          </span>
          <h1>
            Assign Multiple Bookings to a Delivery Person
          </h1>
          <p>
            Select normal orders or a subscription delivery
            day, compare the complete pickup-and-delivery
            route, choose one nearby delivery person, and
            build the same delivery booking.
          </p>
        </div>

        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          <Link className="dispatch-button secondary"
            to={mode === 'admin' ? '/admin/general-orders' : '/seller-delivery-manager/general-orders'}>
            General Delivery · Manual Assignment
          </Link>
        <Link
          className="dispatch-button secondary"
          to={mode === "admin" ? "/admin" : "/dashboard"}
        >
          Back to Dashboard
        </Link></div>
      </section>

      <section className="dispatch-stat-grid-react">
        <article>
          <strong>
            {summary.ready_booking_count || 0}
          </strong>
          <span>Bookings / subscription days ready</span>
        </article>
        <article>
          <strong>
            {summary.ready_order_count || 0}
          </strong>
          <span>Customer orders ready</span>
        </article>
        <article>
          <strong>
            {summary.eligible_delivery_people || 0}
          </strong>
          <span>Eligible delivery people</span>
        </article>
        <article>
          <strong>
            {summary.open_draft_count || 0}
          </strong>
          <span>Open drafts</span>
        </article>
        <article>
          <strong>
            {summary.active_batches || 0}
          </strong>
          <span>Active batches</span>
        </article>
        <article>
          <strong>
            {data?.currency_symbol || "₹"}
            {Number(
              summary.pending_payout_amount || 0,
            ).toFixed(2)}
          </strong>
          <span>Pending payout</span>
        </article>
      </section>

      {error && (
        <div className="dispatch-notice error">
          {error}
        </div>
      )}

      {data?.selected_draft && (
        <section className="dispatch-current-draft">
          <div>
            <span className="dispatch-eyebrow">
              Adding to current draft
            </span>
            <h2>
              {data.selected_draft.draft_number} ·{" "}
              {data.selected_draft.delivery_person_name}
            </h2>
            <p>
              The delivery person remains locked while you
              add more seller bookings to the route.
            </p>
          </div>

          <Link
            className="dispatch-button primary"
            to={`/delivery-dispatch/drafts/${data.selected_draft.id}`}
          >
            Open Current Draft
          </Link>
        </section>
      )}

      {(data?.open_drafts || []).length > 0 && (
        <section className="dispatch-card">
          <h2>Open Delivery Booking Drafts</h2>

          <div className="dispatch-draft-list">
            {(data?.open_drafts || []).map((draft) => (
              <article
                key={draft.id}
                className={
                  draft.id === data?.selected_draft?.id
                    ? "selected"
                    : ""
                }
              >
                <div>
                  <strong>{draft.draft_number}</strong>
                  <small>
                    {draft.delivery_person_name} ·{" "}
                    {draft.seller_booking_count || 0} seller
                    booking(s) · {draft.order_count || 0} order(s)
                  </small>
                </div>

                <div>
                  <strong>
                    {Number(draft.combined_km || 0).toFixed(
                      2,
                    )}{" "}
                    km
                  </strong>
                  <small>Combined route</small>
                </div>

                <button
                  className="dispatch-button secondary small"
                  type="button"
                  onClick={() => {
                    setSearchParams({
                      draft_id: draft.id,
                    });
                  }}
                >
                  Select Draft
                </button>

                <Link
                  className="dispatch-button primary small"
                  to={`/delivery-dispatch/drafts/${draft.id}`}
                >
                  Open
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      <form
        className="dispatch-card dispatch-selection-workspace"
        onSubmit={preview}
      >
        <div className="dispatch-section-heading-react">
          <div>
            <span>1</span>
            <div>
              <h2>Select Seller Bookings</h2>
              <p>
                Selecting one booking from a split customer
                order automatically includes the other ready
                seller bookings for that order. For a
                subscription, choose the required delivery day
                before comparing nearby delivery people.
              </p>
            </div>
          </div>

          <label className="dispatch-select-all">
            <input
              type="checkbox"
              checked={allSelected}
              onChange={(event) =>
                toggleAll(event.target.checked)
              }
            />
            Select all available
          </label>
        </div>

        <div className="dispatch-fulfillment-filters">
          <label>
            Booking Status
            <select
              value={bookingStatusFilter}
              onChange={(event) => {
                const next = event.target.value as "ongoing" | "completed";
                setBookingStatusFilter(next);
                setSelectedIds([]);
                setSubscriptionDaySelections((previous) => {
                  const nextSelections = { ...previous };
                  for (const row of allBookingRows) {
                    if (!row.is_subscription_booking || !row.subscription_order_id) continue;
                    const matched = (row.subscription_deliveries || []).filter((day) =>
                      next === "completed" ? subscriptionDayCompleted(day) : !subscriptionDayCompleted(day)
                    );
                    if (matched.length) {
                      nextSelections[row.subscription_order_id] = matched[0].selection_id;
                    }
                  }
                  return nextSelections;
                });
              }}
            >
              <option value="ongoing">Ongoing / Awaiting Assignment</option>
              <option value="completed">Completed</option>
            </select>
          </label>
          <label>
            Product Type
            <select
              value={productTypeFilter}
              onChange={(event) =>
                setProductTypeFilter(event.target.value)
              }
            >
              <option value="all">All Product Types</option>
              {productTypeOptions.map((productType) => (
                <option key={productType} value={productType}>
                  {productType}
                </option>
              ))}
            </select>
          </label>

          <label>
            Customer Selected Time
            <select
              value={deliveryTimeFilter}
              onChange={(event) =>
                setDeliveryTimeFilter(event.target.value)
              }
            >
              <option value="all">All Times</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
              <option value="both">Morning &amp; Evening</option>
            </select>
          </label>

          <label>
            Delivery Speed
            <select
              value={deliveryTypeFilter}
              onChange={(event) =>
                setDeliveryTypeFilter(event.target.value)
              }
            >
              <option value="all">All Delivery Speeds</option>
              <option value="instant_delivery">Quick Delivery</option>
              <option value="one_day_delivery">General Delivery</option>
              <option value="subscription">Subscriptions</option>
            </select>
          </label>

          <button
            className="dispatch-button secondary small"
            type="button"
            onClick={() => void load()}
            disabled={refreshing || previewing}
          >
            {refreshing ? 'Refreshing…' : 'Refresh Bookings'}
          </button>
          <button
            className="dispatch-button secondary small"
            type="button"
            onClick={() => {
              setProductTypeFilter("all");
              setDeliveryTimeFilter("all");
              setDeliveryTypeFilter("all");
              setClusterFilter("all");
              setBookingSort("oldest");
            }}
          >
            Clear Filters
          </button>
        </div>

        <div role="status" style={{margin: '0 0 12px', color: '#475569', fontSize: '.86rem'}}>
          {dispatchTypeCounts.quick} Quick · {dispatchTypeCounts.general} General ·{' '}
          {dispatchTypeCounts.subscriptions} Subscriptions · {dispatchTypeCounts.actionable} ready for assignment
        </div>

        <section className="dispatch-geo-area" aria-label="Nearby delivery clusters">
          <div className="dispatch-geo-header">
            <div>
              <h3>Nearby Drop-off Areas · Bulk Dispatch</h3>
              <p>Customer drop-offs are clustered by latitude/longitude, even when orders have different expected delivery dates or times. Original customer delivery promises remain unchanged. A geographic area is for planning only; rider comparison still checks each order’s dates, time windows, capacity and route limits.</p>
            </div>
            <span className="dispatch-geo-count">{geoClusters.length} areas · {clusterPoints.length} ready booking(s)</span>
          </div>
          <div className="dispatch-geo-controls">
            <label>Maximum area radius
              <select value={clusterRadiusKm} onChange={(event) => {setClusterRadiusKm(Number(event.target.value));setClusterFilter("all");setSelectedIds([]);}}>
                <option value={5}>5 km</option><option value={10}>10 km</option><option value={15}>15 km</option>
              </select>
            </label>
            <label>Area filter
              <select value={clusterFilter} onChange={(event) => setClusterFilter(event.target.value)}>
                <option value="all">All areas and orders</option>
                {geoClusters.map((cluster) => <option key={cluster.id} value={cluster.id}>Area {cluster.id.replace("area-", "")} · {cluster.orderKeys.length} orders</option>)}
                {noGpsCount > 0 && <option value="ungrouped">Missing GPS · {noGpsCount}</option>}
              </select>
            </label>
            <label>Order sorting
              <select value={bookingSort} onChange={(event) => setBookingSort(event.target.value as "oldest"|"newest"|"area")}>
                <option value="oldest">First come first serve (oldest)</option>
                <option value="newest">Newest orders first</option>
                <option value="area">Area color, then oldest</option>
              </select>
            </label>
          </div>
          {noGpsCount > 0 && <p style={{fontSize:'.78rem',color:'#a45312'}}>{noGpsCount} dispatch-ready booking(s) lack usable customer GPS and cannot be grouped automatically. They can still be reviewed in the list below.</p>}
          {waitingSplitOrderCount > 0 && <p style={{fontSize:'.78rem',color:'#a45312'}}>{waitingSplitOrderCount} booking(s) share a customer order with another seller leg that is not yet dispatch-ready. Those orders are not placed in automatic area clusters until all legs are ready.</p>}
          <div className="dispatch-geo-grid">
            <div className="dispatch-geo-clusters">
              {geoClusters.map((cluster) => <div key={cluster.id} className="dispatch-geo-cluster" style={{"--area-color":AREA_COLORS[cluster.colorIndex]} as CSSProperties}>
                <div className="dispatch-geo-cluster-top"><span className="dispatch-geo-cluster-name"><span className="dispatch-geo-dot" />Area {cluster.id.replace("area-", "")}</span><strong>{cluster.orderKeys.length} order(s)</strong></div>
                <small>{cluster.bookingIds.length} seller booking(s) · maximum drop-off separation {cluster.maxSeparationKm.toFixed(1)} km</small>
                <small>First received: {displayDispatchTime(cluster.oldestAt)}</small>
                {(() => {
                  const schedules = clusterScheduleGroups(cluster.points);
                  return <div className="dispatch-geo-window-groups">
                    <small><strong>{schedules.length} delivery window(s)</strong> in this area; each order keeps its own expected date and time</small>
                    {schedules.map(group => <div key={group.label} className="dispatch-geo-window-row">
                      <span>{group.label} · {group.orderCount} order(s)</span>
                      {schedules.length > 1 && <button type="button" onClick={() => {
                        setSelectedIds(group.bookingIds);
                        setClusterFilter(cluster.id);
                        setSuggestedGroups([]);
                        setUnassignableOrders([]);
                      }}>Select window</button>}
                    </div>)}
                  </div>;
                })()}
                <div className="dispatch-geo-cluster-actions">
                  <button type="button" onClick={() => {setSelectedIds(cluster.bookingIds);setClusterFilter(cluster.id);setSuggestedGroups([]);setUnassignableOrders([]);document.getElementById("dispatch-schedule-editor")?.scrollIntoView({behavior:"smooth",block:"center"});}}>Select this area · {cluster.bookingIds.length}</button>
                  <a href={mapsLocation(cluster.centerLatitude,cluster.centerLongitude)} target="_blank" rel="noreferrer">View area in Maps</a>
                </div>
              </div>)}
              {!geoClusters.length && <p className="dispatch-geo-cluster" style={{margin:0}}>No eligible location-based groups yet. Check seller acceptance, courier assignment and customer GPS coordinates.</p>}
            </div>
            <div className="dispatch-geo-map">
              <svg role="img" aria-label="Color-coded GPS overview of customer drop-off clusters; not a street map" viewBox="0 0 800 350">
                <rect x="0" y="0" width="800" height="350" rx="11" fill="#eff7f1" />
                {[1,2,3,4].map((n) => <g key={n} stroke="#d3e7d8" strokeWidth="1"><path d={`M${n*160},0 V350`}/><path d={`M0,${n*70} H800`}/></g>)}
                {geoMapLocations.map((point) => <g key={point.key}>
                  <title>{`Area ${point.label}: customer drop-off`}</title>
                  <circle cx={point.x} cy={point.y} r="12" fill={point.color} opacity=".21" />
                  <circle cx={point.x} cy={point.y} r="6" fill={point.color} stroke="white" strokeWidth="2" />
                </g>)}
                {!geoMapLocations.length && <text x="400" y="175" textAnchor="middle" fontSize="17" fill="#67806c">No customer GPS coordinates available</text>}
              </svg>
              <small className="dispatch-geo-map-note">GPS proximity overview only (not road distance or a navigational map). Colored dots represent customer drop-offs. Use the area buttons to open Maps.</small>
            </div>
          </div>
          <p style={{fontSize:'.76rem',color:'#5c7164',margin:'12px 0 0'}}>After selecting a colored area, click <strong>Compare Delivery People</strong> below. The backend must approve rider capacity, time windows and the complete pickup/drop-off route before a single rider is assigned. Quick Commerce automatic offers remain unchanged.</p>
        </section>

        <section id="dispatch-schedule-editor" className="dispatch-plan-editor" aria-label="Set planned delivery date and time">
          <h3>Set Delivery Date &amp; Time · RoverMart</h3>
          <p className="dispatch-plan-note">
            Select one booking, a delivery window, or an entire GPS area above, then choose a date and time for that selection.
            Orders may have different original expected dates and times within the same area. This is the manager's planned
            dispatch schedule; the original customer delivery promises are not overwritten.
          </p>
          <div className="dispatch-plan-fields">
            <label>Planned delivery date (IST)
              <input aria-label="Planned delivery date" type="date" value={plannedDate}
                onChange={(event) => {setPlannedDate(event.target.value);setPlanMessage("");setPlanError("");}} />
            </label>
            <label>Planned delivery time (IST)
              <input aria-label="Planned delivery time" type="time" step={60} value={plannedTime}
                onChange={(event) => {setPlannedTime(event.target.value);setPlanMessage("");setPlanError("");}} />
            </label>
            <button type="button" disabled={savingPlan || previewing || !selectedIds.length}
              onClick={() => void saveSelectedDispatchSchedule()}>
              {savingPlan ? "Saving…" : `Save date & time for ${selectedIds.length} booking(s)`}
            </button>
          </div>
          {planError && <div className="dispatch-plan-error" role="alert">{planError}</div>}
          {planMessage && <div className="dispatch-plan-success" role="status">{planMessage}</div>}
          <p className="dispatch-plan-note">
            Saved plans are kept with the booking and can be changed until a rider is assigned or a draft is created.
            Rider comparison still validates capacity, pickup GPS and delivery time constraints.
          </p>
        </section>

        <OrderChatDrawer open={Boolean(chatSelection)} onClose={() => setChatSelection(null)}
          target={chatSelection ? {bookingId:chatSelection.bookingId, orderId:chatSelection.orderId, title:"Delivery dispatch · customer chat"} : null} />

        {loading ? (
          <div className="dispatch-loading">
            Loading dispatch bookings…
          </div>
        ) : (
          <div className="dispatch-table-wrap">
            <table className="dispatch-table">
              <thead>
                <tr>
                  <th>Select</th>
                  <th>Seller Booking</th>
                  <th>Customer Order</th>
                  <th>Pickup Seller</th>
                  <th>Customer</th>
                  <th>Area / Order Time</th>
                  <th>Units</th>
                  <th>Nearby People</th>
                  <th>Nearest Estimate</th>
                  <th>Current State</th>
                </tr>
              </thead>

              <tbody>
                {renderedBookingRows.map((rawBooking) => {
                  const booking =
                    rawBooking as DispatchBookingRow;
                  const bookingId =
                    bookingIdOf(booking);
                  const subscriptionDelivery =
                    selectedSubscriptionDelivery(
                      booking,
                    );
                  const available =
                    bookingStatusFilter === "ongoing" && rowIsAvailable(booking);
                  const instantDelivery = isInstantDelivery(booking);
                  const selectedTimes = selectedDeliveryTimes(booking);
                  const selectedTimeLabel = instantDelivery
                    ? instantDeliverySelectionLabel(booking)
                    : "";
                  const bookingDeliveryWindows = deliveryWindows(booking);
                  const geoArea = clusterByBookingId.get(bookingId);
                  const customerGPS = dispatchDropLocation(booking);
                  const stableRowKey = String(
                    booking.booking_id ||
                      booking.id ||
                      bookingId,
                  );

                  return (
                    <tr
                      key={stableRowKey}
                      className={`${booking.is_subscription_booking ? "subscription-booking-row" : ""} ${geoArea ? "geo-dispatch-row" : ""}`}
                      style={geoArea ? {"--area-color":AREA_COLORS[geoArea.colorIndex]} as CSSProperties : undefined}
                    >
                      <td>
                        {available ? (
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(
                              bookingId,
                            )}
                            onChange={(event) =>
                              toggleBooking(
                                bookingId,
                                event.target.checked,
                              )
                            }
                          />
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <strong>
                          {booking.booking_number}
                        </strong>
                        <small>
                          {label(booking.status)}
                        </small>
                        {!booking.is_subscription_booking && bookingId ? (
                          <button className="dispatch-chat-button" type="button"
                            onClick={() => setChatSelection({ bookingId, orderId: String(booking.parent_order_id || booking.order_id || "") })}>
                            💬 Chat with customer
                          </button>
                        ) : null}
                        <div className="dispatch-fulfillment-meta">
                          {fulfillmentValues(
                            booking,
                            "product_types",
                            "product_type",
                          ).map((value) => (
                            <span key={`product-${value}`}>
                              Product: {value}
                            </span>
                          ))}
                          {instantDelivery ? (
                            <span
                              className="dispatch-selected-time"
                              key="selected-time-instant"
                            >
                              Customer selected: {selectedTimeLabel}
                            </span>
                          ) : (
                            selectedTimes.map((value) => (
                              <span
                                className="dispatch-selected-time"
                                key={`selected-time-${value}`}
                              >
                                Customer selected: ✓ {deliveryTimeLabel(value)}
                              </span>
                            ))
                          )}
                          {deliveryTypesForRow(booking).map((value) => (
                            <span key={`speed-${value}`}>
                              Speed: {deliveryTypeLabel(value)}
                            </span>
                          ))}
                          {booking.dispatch_planned_delivery_date && booking.dispatch_planned_delivery_time ? (
                            <span className="dispatch-selected-time" style={{background:"#e7f4ff",color:"#125078",border:"1px solid #a6d3ed"}}>
                              Manager planned: {readableDate(String(booking.dispatch_planned_delivery_date))} · {String(booking.dispatch_planned_delivery_time)} IST
                            </span>
                          ) : null}
                          {bookingDeliveryWindows.map((window, index) => (
                            <span
                              className="dispatch-delivery-estimate"
                              key={`estimate-${window.start_at || window.date || index}`}
                            >
                              {instantDelivery ? "Promised" : "Estimated"}:{" "}
                              {deliveryEstimateLabel(window)}
                            </span>
                          ))}
                          <span>
                            Delivery status: {label(booking.delivery_status || "scheduled")}
                          </span>
                        </div>
                        {booking.is_subscription_booking ? (
                          <>
                            <span className="subscription-booking-badge">
                              Subscription
                            </span>
                            <label className="subscription-day-picker">
                              <select
                                aria-label="Select subscription delivery day"
                                value={bookingId}
                                onChange={(event) =>
                                  changeSubscriptionDay(
                                    booking,
                                    event.target.value,
                                  )
                                }
                              >
                                {(
                                  booking.subscription_deliveries ||
                                  []
                                ).filter((day) => bookingStatusFilter === "completed"
                                  ? subscriptionDayCompleted(day)
                                  : !subscriptionDayCompleted(day)
                                ).map((delivery) => (
                                  <option
                                    key={delivery.id}
                                    value={
                                      delivery.selection_id
                                    }
                                  >
                                    Day {delivery.sequence} ·{" "}
                                    {readableDate(
                                      delivery.scheduled_date,
                                    )}{" "}
                                    · {label(
                                      delivery
                                        .delivery_assignment_status ||
                                        delivery.status,
                                    )}
                                  </option>
                                ))}
                              </select>
                              <small
                                className={
                                  subscriptionDelivery?.is_completed
                                    ? "completed"
                                    : subscriptionDelivery?.is_assigned
                                      ? "assigned"
                                      : ""
                                }
                              >
                                {subscriptionDelivery?.is_completed
                                  ? `Day ${subscriptionDelivery.sequence} completed`
                                  : subscriptionDelivery?.draft
                                    ? `Day ${subscriptionDelivery.sequence} is in ${subscriptionDelivery.draft.draft_number || "a draft"}`
                                    : subscriptionDelivery?.is_assigned
                                      ? `Assigned to ${subscriptionDelivery.delivery_person_name || "a delivery person"}`
                                      : `Selected: Day ${subscriptionDelivery?.sequence || "—"} for ${readableDate(subscriptionDelivery?.scheduled_date || "")}`}
                              </small>
                            </label>
                          </>
                        ) : null}
                      </td>
                      <td>
                        <strong>
                          {booking.parent_order_number}
                        </strong>
                        {booking.is_subscription_booking ? (
                          <small>
                            {booking.subscription_item_name ||
                              "Subscription item"}
                            {booking.subscription_plan_code
                              ? ` · ${label(
                                  booking.subscription_plan_code,
                                )}`
                              : ""}
                          </small>
                        ) : null}
                      </td>
                      <td>
                        <strong>
                          {booking.business_name ||
                            booking.seller_name ||
                            "Seller"}
                        </strong>
                        <small>
                          {Number(
                            booking.distance_km || 0,
                          ).toFixed(2)}{" "}
                          km
                        </small>
                      </td>
                      <td>
                        <strong>
                          {booking.customer_name ||
                            "Customer"}
                        </strong>
                        <small>
                          {booking.delivery_address?.city ||
                            ""}
                        </small>
                      </td>
                      <td>
                        <div className="dispatch-geo-cluster-cell">
                          {geoArea ? <span className="dispatch-geo-badge" style={{"--area-color":AREA_COLORS[geoArea.colorIndex]} as CSSProperties}>
                            Area {geoArea.id.replace("area-", "")}
                          </span> : <small>{customerGPS ? "Not eligible for area selection" : "GPS unavailable"}</small>}
                          <small>Received {displayDispatchTime(dispatchCreatedAt(booking))}</small>
                          {customerGPS && <a href={mapsLocation(customerGPS.latitude,customerGPS.longitude)} target="_blank" rel="noreferrer">View delivery location</a>}
                        </div>
                      </td>
                      <td>
                        {booking.item_count || 0}
                      </td>
                      <td>
                        {booking.candidate_count || 0}
                      </td>
                      <td>
                        {booking.nearest_candidate ? (
                          <>
                            <strong>
                              {
                                booking.nearest_candidate
                                  .delivery_person_name
                              }
                            </strong>
                            <small>
                              Pickup{" "}
                              {Number(
                                booking.nearest_candidate
                                  .pickup_km || 0,
                              ).toFixed(2)}{" "}
                              km · Delivery{" "}
                              {Number(
                                booking.nearest_candidate
                                  .delivery_km || 0,
                              ).toFixed(2)}{" "}
                              km
                            </small>
                          </>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        {!booking.is_subscription_booking && (
                          booking.completed || ["completed", "delivered"].includes(
                            String(booking.status || booking.delivery_status || "").toLowerCase(),
                          )
                        ) ? (
                          <span className="dispatch-status completed">Completed</span>
                        ) : subscriptionDelivery?.is_completed ? (
                          <span className="dispatch-status completed">
                            Day {subscriptionDelivery.sequence} Completed
                          </span>
                        ) : subscriptionDelivery?.draft ? (
                          <span className="dispatch-status collecting">
                            Day {subscriptionDelivery.sequence} In Draft
                          </span>
                        ) : subscriptionDelivery?.is_assigned ? (
                          <span className="dispatch-status assigned">
                            Day {subscriptionDelivery.sequence} Assigned
                          </span>
                        ) : booking.assigned ? (
                          <span className="dispatch-status assigned">
                            Assigned
                          </span>
                        ) : booking.draft ? (
                          <span className="dispatch-status collecting">
                            In Draft
                          </span>
                        ) : available ? (
                          <span className="dispatch-status accepted">
                            {subscriptionDelivery
                              ? `Day ${subscriptionDelivery.sequence} Available`
                              : "Available"}
                          </span>
                        ) : (
                          <span className="dispatch-status cancelled" title={String(booking.availability_reason || 'Not eligible for dispatch')}>
                            {booking.availability_reason || 'Not Eligible'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {!visibleBookingRows.length && (
                  <tr>
                    <td colSpan={10}>
                      {allBookingRows.length
                        ? "No bookings match the selected status and delivery filters."
                        : "No bookings found for this status."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        {!loading && visibleBookingRows.length > renderedBookingRows.length && (
          <div style={{textAlign:"center",padding:"14px 8px"}}>
            <button type="button" className="dispatch-button secondary"
              onClick={() => setRowLimit(current => current + 60)}>
              Show 60 more bookings ({renderedBookingRows.length} of {visibleBookingRows.length} shown)
            </button>
          </div>
        )}

        <div className="dispatch-selection-footer">
          <strong>
            {selectedIds.length} booking(s) selected
            {geoClusters.find((cluster) => cluster.bookingIds.length === selectedIds.length && cluster.bookingIds.every((id) => selectedIds.includes(id)))
              ? " · one nearby area" : ""}
          </strong>

          <button
            className="dispatch-button secondary"
            type="button"
            disabled={previewing || checkingNearby || selectedIds.length === 0}
            onClick={() => void checkNearbyBatches(selectedIds)}
          >
            {checkingNearby ? "Checking nearby batches…" : "Check nearby assigned batches"}
          </button>
          <button
            className="dispatch-button primary"
            type="submit"
            disabled={
              previewing || selectedIds.length === 0
            }
          >
            {previewing
              ? "Comparing…"
              : "Compare Delivery People"}
          </button>
        </div>
      </form>

      {nearbyMergeMessage && <section className="dispatch-card" role="status" style={{padding:13,marginTop:12}}>{nearbyMergeMessage}</section>}
      {nearbyBatchOptions.length > 0 && (
        <section className="dispatch-card" aria-label="Combine with nearby assigned delivery" style={{marginTop:14,border:"1px solid #b8d6c4"}}>
          <h2 style={{marginTop:0}}>Same location: join an existing delivery batch</h2>
          <p style={{fontSize:'.83rem'}}>The rider is already booked in this delivery window. Instead of double-booking, you can attach these ready orders to the <strong>same unstarted batch</strong>. Each customer keeps their original expected delivery time. Capacity, pickup route and GPS proximity are checked again before saving.</p>
          {nearbyBatchOptions.map(option => (
            <div key={option.batch_id} style={{display:'flex',gap:12,justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',padding:12,background:'#f4faf6',borderRadius:10,margin:'8px 0'}}>
              <span style={{fontSize:'.83rem'}}><strong>{option.batch_number}</strong> · {option.delivery_person_name} · {option.drop_distance_km} km from existing drop · {option.combined_order_count} orders after merge</span>
              <button type="button" className="dispatch-button primary small" disabled={Boolean(joiningBatchId) || !selectedIds.length} onClick={() => void joinSelectedNearbyBatch(option.batch_id)}>
                {joiningBatchId === option.batch_id ? "Joining…" : "Join this delivery batch"}
              </button>
            </div>
          ))}
        </section>
      )}
      {(suggestedGroups.length > 0 || unassignableOrders.length > 0 || Boolean(riderDiagnostics)) && (
        <section className="dispatch-card" aria-label="Assignable smaller delivery groups" style={{marginTop:16,border:"1px solid #e9cc92",background:"#fffdf5"}}>
          <h2 style={{marginTop:0}}>Suggested groups that a rider can actually handle</h2>
          <p style={{fontSize:'.84rem',color:'#66582c'}}>
            Nearby customer addresses alone do not guarantee a valid rider route. The backend has checked
            current rider location, available capacity, pickup points and delivery time conflicts.
            Choose an eligible group below; other orders remain available for subsequent assignments.
          </p>
          {riderDiagnostics ? (
            <div style={{padding:12,marginBottom:12,borderRadius:9,background:'#f2f7f4',fontSize:'.82rem'}}>
              <strong>Rider eligibility for {riderDiagnostics.order_count ?? 'selected'} customer orders</strong>
              <p style={{margin:'5px 0'}}>Checked {riderDiagnostics.riders_checked ?? 0} delivery-person accounts.</p>
              {(riderDiagnostics.reasons || []).map((reason) => (
                <p key={reason.code} style={{margin:'4px 0',color:'#785326'}}>
                  {reason.count} rider(s): {reason.message}
                </p>
              ))}
              {(riderDiagnostics.riders_checked ?? 0) === 0 ? (
                <p style={{margin:'5px 0',color:'#953f2b'}}>No delivery-person accounts exist yet.</p>
              ) : null}
            </div>
          ) : null}
          <div style={{display:'grid',gap:10}}>
            {suggestedGroups.map((group, index) => (
              <div key={`${index}-${group.booking_ids.join('-')}`} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap',padding:12,border:'1px solid #e3d7bc',borderRadius:10,background:'#fff'}}>
                <div style={{fontSize:'.84rem'}}>
                  <strong>Group {index + 1} · {group.order_count} order(s), {group.booking_count} booking(s)</strong>
                  <div style={{color:'#526351',fontSize:'.75rem'}}>{group.candidate_count} eligible rider(s){group.suggested_rider_name ? ` · nearest: ${group.suggested_rider_name}` : ''}</div>
                </div>
                <button type="button" className="dispatch-button primary small" disabled={previewing}
                  onClick={() => {setSelectedIds(group.booking_ids); void previewSelection(group.booking_ids);}}>
                  Compare this group
                </button>
              </div>
            ))}
            {unassignableOrders.map((blocked, index) => (
              <p key={`${blocked.order_key}-${index}`} style={{margin:0,padding:9,background:'#fff4ee',color:'#904323',borderRadius:8,fontSize:'.76rem'}}>
                Order {blocked.order_key}: {blocked.reason}
              </p>
            ))}
          </div>
        </section>
      )}

      <section className="dispatch-card">
        <h2>{bookingStatusFilter === "completed" ? "Completed Delivery Batches" : "Current Delivery Batches"}</h2>

        <div className="dispatch-batch-list">
          {(data?.batches || []).filter((batch) => {
            const done = ["completed", "delivered"].includes(String(batch.status || "").toLowerCase());
            return bookingStatusFilter === "completed" ? done : !done;
          }).map((batch) => (
            <article key={batch.id}>
              <div>
                <strong>{batch.batch_number}</strong>
                <small>
                  {batch.delivery_person_name} ·{" "}
                  {batch.booking_count || 0} seller booking(s)
                  · {batch.order_count || 0} order(s)
                </small>
              </div>

              <span
                className={`dispatch-status ${batch.status}`}
              >
                {label(batch.status)}
              </span>

              <div>
                <strong>
                  {Number(
                    batch.estimated_route_km || 0,
                  ).toFixed(2)}{" "}
                  km
                </strong>
                <small>Combined route</small>
              </div>

              <div>
                <strong>
                  {data?.currency_symbol || "₹"}
                  {Number(
                    batch.payout_amount || 0,
                  ).toFixed(2)}
                </strong>
                <small>Delivery payout</small>
              </div>

              <div className="dispatch-batch-chat-links">
                {(batch.booking_ids || []).slice(0, 8).map((bookingId: string, idx: number) => (
                  <button key={bookingId} type="button" className="dispatch-chat-button"
                    onClick={() => setChatSelection({ bookingId, orderId: "" })}>
                    💬 Chat customer {idx + 1}
                  </button>
                ))}
              </div>
              <Link
                className="dispatch-button secondary small"
                to={
                  pageRole === "admin"
                    ? `/admin/delivery-dispatch/batches/${batch.id}`
                    : `/seller-delivery-manager/delivery-dispatch/batches/${batch.id}`
                }
              >
                Open
              </Link>
            </article>
          ))}
        </div>
      </section>
      </div>
    </main>
  );
}

export function AdminDeliveryDispatchPage() {
  return <DeliveryDispatchPage mode="admin" />;
}

export function SellerDeliveryManagerDispatchPage() {
  return <DeliveryDispatchPage mode="manager" />;
}
