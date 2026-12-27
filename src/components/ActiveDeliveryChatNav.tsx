import { useCallback, useEffect, useRef, useState } from "react";
import { OrderChatWindow } from "./OrderChatWindow";
import { useDeliverySocket, type LiveSocketEvent } from "../hooks/useDeliverySocket";
import "../styles/order-chat-drawer.css";
import "../styles/active-delivery-header-chat.css";

type ActiveRoom = {
  booking_id: string;
  booking_number?: string;
  batch_id?: string;
  order_id?: string;
  status?: string;
  peer_name?: string;
  can_send?: boolean;
  chat_closed?: boolean;
};

const API_ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

/** Header messenger for an assigned *active* delivery.
 * The server filters the list by the authenticated customer/rider identity.
 * Realtime invalidation + periodic refresh cover missed WS frames.
 */
export function ActiveDeliveryChatNav({ userId }: { userId: string }) {
  const [rooms, setRooms] = useState<ActiveRoom[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [open, setOpen] = useState(false);
  const [loadError, setLoadError] = useState("");
  const refreshInFlight = useRef(false);
  const mounted = useRef(true);

  const refresh = useCallback(async () => {
    if (!userId || refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const response = await fetch(`${API_ROOT}/react/api/chat/active-rooms`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) {
        if (mounted.current) {
          if (response.status === 401 || response.status === 403) setRooms([]);
          else setLoadError("Live chat temporarily unavailable");
        }
        return;
      }
      const payload = await response.json() as { success?: boolean; rooms?: ActiveRoom[] };
      if (!mounted.current || !payload.success) return;
      const allowed = (Array.isArray(payload.rooms) ? payload.rooms : []).filter(
        (room) => Boolean(room?.booking_id) && room?.chat_closed !== true && room?.can_send !== false,
      );
      setRooms(allowed);
      setLoadError("");
      setSelectedId((previous) => allowed.find((room) => room.booking_id === previous)
        ? previous : (allowed[0]?.booking_id || ""));
      if (!allowed.length) setOpen(false);
    } catch {
      if (mounted.current) setLoadError("Live chat temporarily unavailable");
    } finally {
      refreshInFlight.current = false;
    }
  }, [userId]);

  useEffect(() => {
    mounted.current = true;
    void refresh();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      mounted.current = false;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const handleSocketEvent = useCallback((event: LiveSocketEvent) => {
    if (event.type === "connected" || event.type === "live_changed") void refresh();
  }, [refresh]);
  useDeliverySocket(handleSocketEvent, { active: Boolean(userId) });

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [open]);

  // Hide this option until there is an actual customer/rider assignment.
  if (!rooms.length) return null;
  const selected = rooms.find((room) => room.booking_id === selectedId) || rooms[0];
  return (
    <>
      <button type="button" className="active-delivery-chat-trigger"
        aria-label={`Live delivery chat, ${rooms.length} active ${rooms.length === 1 ? "order" : "orders"}`}
        aria-expanded={open}
        onClick={() => { setSelectedId((current) => current || rooms[0].booking_id); setOpen(true); }}>
        <span aria-hidden="true">💬</span> Live Chat
        <span className="active-delivery-chat-count">{rooms.length}</span>
      </button>
      {open && selected && (
        <div className="chat-drawer-root">
          <button className="chat-drawer-backdrop" type="button"
            aria-label="Close live conversation" onClick={() => setOpen(false)} />
          <aside className="chat-drawer-panel" role="dialog" aria-modal="true" aria-label="Active delivery conversation">
            <div className="chat-drawer-header">
              <div>
                <span className="chat-drawer-kicker">ACTIVE DELIVERY</span>
                <strong>Live Customer · Rider Chat</strong>
                <small>{selected.peer_name || "Your delivery partner"} · {selected.status?.replace(/_/g, " ") || "In progress"}</small>
              </div>
              <button className="chat-drawer-close" type="button" aria-label="Close chat"
                onClick={() => setOpen(false)}>×</button>
            </div>
            {rooms.length > 1 && (
              <div className="active-delivery-chat-room-picker" aria-label="Choose an active order">
                {rooms.map((room) => (
                  <button type="button" key={room.booking_id}
                    className={room.booking_id === selected.booking_id ? "selected" : ""}
                    onClick={() => setSelectedId(room.booking_id)}>
                    {room.peer_name || "Order"} <small>#{room.booking_number || room.booking_id.slice(0, 8)}</small>
                  </button>
                ))}
              </div>
            )}
            {loadError && <p className="active-delivery-chat-warning" role="status">{loadError}</p>}
            <div className="chat-drawer-content">
              <OrderChatWindow key={selected.booking_id} bookingId={selected.booking_id}
                title="Customer and delivery partner" compact showFullPageLink={false} />
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
