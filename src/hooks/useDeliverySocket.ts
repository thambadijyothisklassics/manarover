import { JWT_AUTH_CHANGED_EVENT, getJwtAuthIdentity } from "../lib/jwtAuth";
import { useEffect, useRef, useState } from "react";

export type ChatEntry = {
  id: string; booking_id: string; seq: number; sender_id: string;
  sender_name: string; sender_role: string; text: string;
  created_at: string; client_id?: string;
};
export type LiveSocketEvent =
  | { type: "connected"; scope?: string }
  | { type: "live_changed"; revision?: string }
  | { type: "chat_history"; booking_id: string; messages: ChatEntry[] }
  | { type: "chat_message"; message: ChatEntry }
  | { type: "error" | "server_warning"; message?: string; client_id?: string }
  | { type: string; [key: string]: unknown };

type Listener = {
  roomId: string;
  onEvent: (message: LiveSocketEvent) => void;
  onConnection: (connected: boolean) => void;
};

// Share one socket among the header, dispatch and chat drawers. Creating a new
// socket per component previously caused overlapping Vite proxy sockets and
// abrupt ECONNABORTED writes whenever users navigated between pages.
const listeners = new Map<symbol, Listener>();
let connection: WebSocket | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let shutdownTimer: ReturnType<typeof setTimeout> | undefined;
let retry = 0;
let authenticated = true;
let online = false;
let authCheckInFlight: Promise<void> | null = null;
let failedHandshakes = 0;

const API_ROOT = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

function socketUrl(): string {
  let base = API_ROOT || window.location.origin;
  // Local development can connect directly to FastAPI when both services use
  // the same hostname, avoiding Vite's WebSocket proxy entirely. JWT cookies
  // remain host-scoped (do not move localhost cookies to 127.0.0.1).
  const localBackend = String(import.meta.env.VITE_DEV_BACKEND_URL || "").trim();
  if (import.meta.env.DEV && !API_ROOT && localBackend) {
    try {
      const backend = new URL(localBackend);
      if (backend.hostname === window.location.hostname &&
          ["http:", "https:"].includes(backend.protocol)) {
        base = backend.origin;
      }
    } catch { /* use Vite's HTTP/WS proxy */ }
  }
  const url = new URL(`${base.replace(/\/$/, "")}/react/api/ws/live`, window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

function activeRooms(): string[] {
  return [...new Set([...listeners.values()].map((listener) => listener.roomId).filter(Boolean))];
}

function notifyConnection(value: boolean): void {
  online = value;
  listeners.forEach((listener) => listener.onConnection(value));
}

function sendCommand(command: Record<string, unknown>): boolean {
  if (!connection || connection.readyState !== WebSocket.OPEN) return false;
  try { connection.send(JSON.stringify(command)); return true; }
  catch { return false; }
}

function routeEvent(event: LiveSocketEvent): void {
  const eventRoom = event.type === "chat_message"
    ? String((event.message as ChatEntry | undefined)?.booking_id || "")
    : String("booking_id" in event ? event.booking_id || "" : "");
  const isRoomMessage = event.type.startsWith("chat_") && Boolean(eventRoom);
  listeners.forEach((listener) => {
    if (isRoomMessage && listener.roomId !== eventRoom) return;
    listener.onEvent(event);
  });
}

function connect(): void {
  if (!authenticated || listeners.size === 0) return;
  // A browser WebSocket cannot attach an Authorization header. Verify that the
  // existing HttpOnly cookie is valid before attempting an upgrade, otherwise
  // signed-out pages flood FastAPI with rejected WebSocket handshakes.
  if (authCheckInFlight) return;
  authCheckInFlight = getJwtAuthIdentity()
    .then((identity) => {
      if (!identity.authenticated || !identity.user) {
        authenticated = false;
        notifyConnection(false);
        return;
      }
      if (authenticated && listeners.size > 0) openVerifiedSocket();
    })
    .catch(() => scheduleReconnect())
    .finally(() => { authCheckInFlight = null; });
}

function openVerifiedSocket(): void {
  if (!authenticated || listeners.size === 0) return;
  if (connection && (connection.readyState === WebSocket.CONNECTING || connection.readyState === WebSocket.OPEN)) return;
  if (reconnectTimer !== undefined) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
  let ws: WebSocket;
  try { ws = new WebSocket(socketUrl()); }
  catch { scheduleReconnect(); return; }
  connection = ws;
  ws.onopen = () => {
    if (connection !== ws) return;
    retry = 0;
    failedHandshakes = 0;
    notifyConnection(true);
    activeRooms().forEach((booking_id) => sendCommand({type: "chat_subscribe", booking_id}));
  };
  ws.onmessage = ({data}) => {
    if (connection !== ws) return;
    try { routeEvent(JSON.parse(String(data)) as LiveSocketEvent); }
    catch { /* ignore malformed server frames */ }
  };
  let opened = false;
  const previousOpen = ws.onopen;
  ws.onopen = (event) => { opened = true; previousOpen?.call(ws, event); };
  ws.onclose = ({code}) => {
    if (connection !== ws) return;
    connection = null;
    notifyConnection(false);
    // 1008 means the server rejected the role, token or Origin. A 403 during
    // the HTTP upgrade often surfaces as 1006 in browsers. Stop repeated 403
    // storms after three unsuccessful handshakes; HTTP polling still works.
    if (code === 1008 || (!opened && ++failedHandshakes >= 3)) {
      authenticated = false;
      return;
    }
    scheduleReconnect();
  };
  // Browser onclose will handle reconnection; calling close() from onerror
  // caused extra proxy aborts when the connection was already closing.
  ws.onerror = () => {};
}

function scheduleReconnect(): void {
  if (!authenticated || listeners.size === 0 || reconnectTimer !== undefined) return;
  const delay = Math.min(30000, 1000 * 2 ** Math.min(retry++, 5));
  reconnectTimer = setTimeout(() => { reconnectTimer = undefined; connect(); }, delay);
}

function register(key: symbol, listener: Listener): () => void {
  if (shutdownTimer !== undefined) { clearTimeout(shutdownTimer); shutdownTimer = undefined; }
  if (!listeners.size) authenticated = true;
  const previousRooms = new Set(activeRooms());
  listeners.set(key, listener);
  listener.onConnection(online);
  if (listener.roomId && !previousRooms.has(listener.roomId)) {
    sendCommand({type: "chat_subscribe", booking_id: listener.roomId});
  }
  connect();
  return () => {
    const previous = listeners.get(key);
    listeners.delete(key);
    if (previous?.roomId && !activeRooms().includes(previous.roomId)) {
      sendCommand({type: "chat_unsubscribe", booking_id: previous.roomId});
    }
    if (listeners.size) return;
    if (reconnectTimer !== undefined) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
    // Keep a short grace period for page transitions/React StrictMode rerenders.
    shutdownTimer = setTimeout(() => {
      shutdownTimer = undefined;
      if (listeners.size) return;
      if (connection) {
        const old = connection;
        connection = null;
        old.onclose = null;
        try { old.close(1000, "No active subscribers"); } catch { /* already closed */ }
      }
      online = false;
      retry = 0;
    }, 1500);
  };
}

/** One authenticated WebSocket for live status and per-booking chat.
 * HTTP polling continues to serve as a fallback when no socket is available.
 */
export function useDeliverySocket(
  onEvent: (event: LiveSocketEvent) => void,
  options: { roomId?: string; active?: boolean } = {},
) {
  const {roomId = "", active = true} = options;
  const handler = useRef(onEvent);
  const [connected, setConnected] = useState(online);
  handler.current = onEvent;
  useEffect(() => {
    const onAuthChanged = () => {
      authenticated = true;
      failedHandshakes = 0;
      retry = 0;
      if (reconnectTimer !== undefined) { clearTimeout(reconnectTimer); reconnectTimer = undefined; }
      if (connection) { const old = connection; connection = null; try { old.close(1000, 'Identity changed'); } catch { /* Socket was already closed. */ } }
      connect();
    };
    window.addEventListener(JWT_AUTH_CHANGED_EVENT, onAuthChanged);
    return () => window.removeEventListener(JWT_AUTH_CHANGED_EVENT, onAuthChanged);
  }, []);
  useEffect(() => {
    if (!active) { setConnected(false); return; }
    return register(Symbol("live-socket-consumer"), {
      roomId,
      onEvent: (event) => handler.current(event),
      onConnection: setConnected,
    });
  }, [roomId, active]);
  return {connected, send: sendCommand};
}
