import { useCallback, useEffect, useRef, useState } from "react";
import { useDeliverySocket, type LiveSocketEvent } from "./useDeliverySocket";

export type LiveOrderStage =
  | "placed" | "payment_pending" | "awaiting_seller" | "preparing"
  | "assigned" | "picked_up" | "out_for_delivery" | "arrived"
  | "partially_delivered" | "pending_confirmation" | "delivered" | "cancelled";

export interface LiveOrderStatus {
  order_id: string;
  order_cancellation?: import("../components/OrderCancellationPanel").CancellationSummary | null;
  settlement_statuses?: string[];
  payment_status?: string;
  stage: LiveOrderStage;
  label: string;
  updated_at?: string;
  seller_booking_count?: number;
  delivered_booking_count?: number;
  chat_available?: boolean;
  milestones?: Array<{ label: string; at: string }>;
}

const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export function useLiveOrderTracking(active = true) {
  const [statuses, setStatuses] = useState<Record<string, LiveOrderStatus>>({});
  const [connectionError, setConnectionError] = useState("");
  const [lastUpdated, setLastUpdated] = useState("");
  const fetching = useRef(false);
  const missingRouteRetryAfter = useRef(0);

  const refresh = useCallback(async () => {
    if (fetching.current || Date.now() < missingRouteRetryAfter.current) return;
    fetching.current = true;
    try {
      const response = await fetch(`${API_ROOT}/react/api/commerce/live-order-statuses`, {
        credentials: "include", cache: "no-store", headers: { Accept: "application/json" },
      });
      if (response.status === 404) missingRouteRetryAfter.current = Date.now() + 60000;
      const json = await response.json().catch(() => ({})) as { success?: boolean; statuses?: LiveOrderStatus[]; message?: string };
      if (!response.ok || json.success !== true || !Array.isArray(json.statuses)) {
        throw new Error(response.status === 404
          ? "Live tracking API is not installed on FastAPI."
          : String(json.message || `Live tracking request failed (${response.status}).`));
      }
      const next: Record<string, LiveOrderStatus> = {};
      for (const item of json.statuses) if (item?.order_id) next[item.order_id] = item;
      setStatuses(next);
      setConnectionError("");
      setLastUpdated(new Date().toISOString());
    } catch (error) {
      setConnectionError(error instanceof Error ? error.message : "Live tracking temporarily unavailable.");
    } finally {
      fetching.current = false;
    }
  }, []);

  const changed = useCallback((event: LiveSocketEvent) => {
    if (event.type === "live_changed") void refresh();
  }, [refresh]);
  const { connected } = useDeliverySocket(changed, { active });

  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, connected ? 30000 : 12000);
    return () => window.clearInterval(timer);
  }, [active, connected, refresh]);

  return { statuses, refresh, connectionError, lastUpdated, connected };
}
