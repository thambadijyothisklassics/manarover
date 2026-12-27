import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useDeliverySocket, type ChatEntry, type LiveSocketEvent } from "../hooks/useDeliverySocket";
import "../styles/order-chat-window.css";

type ChatRoom = {
  booking_id: string;
  booking_number?: string;
  order_id?: string;
  status?: string;
  can_send?: boolean;
  chat_closed?: boolean;
  closed_reason?: string;
};

type Props = {
  orderId?: string;
  batchId?: string;
  bookingId?: string;
  title?: string;
  showFullPageLink?: boolean;
  compact?: boolean;
};

const ROOT = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const MAX_TEXT = 1600;

async function jsonRequest(url: string, options: RequestInit = {}): Promise<Record<string, unknown>> {
  const res = await fetch(`${ROOT}${url}`, { credentials: "include", cache: "no-store", ...options });
  const data = await res.json().catch(() => ({})) as Record<string, unknown>;
  if (!res.ok || data.success !== true) {
    if (res.status === 404) throw new Error("Chat API is not installed on this backend. Install the WebSocket/chat backend module and restart FastAPI.");
    if (res.status === 401 || res.status === 403) throw new Error(String(data.message || "Please sign in to the correct customer or delivery account to use this chat."));
    throw new Error(String(data.message || `Chat request failed (${res.status}).`));
  }
  return data;
}

function normalizeMessages(rows: ChatEntry[]): ChatEntry[] {
  return [...new Map(rows.filter((row) => Boolean(row?.id)).map((row) => [row.id, row])).values()]
    .sort((a, b) => (a.seq || 0) - (b.seq || 0)).slice(-100);
}

/** Visible, booking-scoped conversation for orders and rider delivery batches.
 * The backend, not the frontend, verifies customer/assigned-rider ownership.
 */
export function OrderChatWindow({ orderId = "", batchId = "", bookingId = "", title = "Chat with delivery partner", compact = false, showFullPageLink = true }: Props) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [roomId, setRoomId] = useState("");
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingMessage, setPendingMessage] = useState("");
  const [roomSubscribed, setRoomSubscribed] = useState(false);
  const [closedByServer, setClosedByServer] = useState(false);
  const [closedReason, setClosedReason] = useState('');
  const [refreshCounter, setRefreshCounter] = useState(0);
  const cursorRef = useRef(0);
  const bottomRef = useRef<HTMLDivElement>(null);
  const pendingRef = useRef<{ clientId: string; text: string } | null>(null);
  const selectionRef = useRef("");
  const closedRef = useRef(false);
  const markClosed = useCallback((reason = '') => {
    closedRef.current = true;
    setClosedByServer(true);
    setClosedReason(reason || 'Delivery completed. This conversation is read-only.');
    setDraft('');
    pendingRef.current = null;
    setPendingMessage('');
    setSubmitting(false);
  }, []);

  const roomQuery = bookingId ? `booking_id=${encodeURIComponent(bookingId)}` : orderId ? `order_id=${encodeURIComponent(orderId)}` : batchId ? `batch_id=${encodeURIComponent(batchId)}` : "";
  const roomsUrl = `/react/api/chat/rooms${roomQuery ? `?${roomQuery}` : ""}`;
  const fullLink = orderId ? `/orders/${encodeURIComponent(orderId)}/chat`
    : batchId ? `/delivery/batches/${encodeURIComponent(batchId)}/chat`
    : bookingId ? `/delivery/chat/${encodeURIComponent(bookingId)}` : "";

  const refreshRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const data = await jsonRequest(roomsUrl);
      const allowed = (Array.isArray(data.rooms) ? data.rooms : []) as ChatRoom[];
      const valid = allowed.filter((r) => Boolean(r.booking_id));
      setRooms(valid);
      const selected = valid.find((r) => r.booking_id === selectionRef.current);
      if (selected && (selected.chat_closed === true || selected.can_send === false)) {
        markClosed(selected.closed_reason);
      } else if (selected) {
        closedRef.current = false;
        setClosedByServer(false);
        setClosedReason('');
      }
      setRoomId((previous) => {
        if (bookingId) return valid.some((r) => r.booking_id === bookingId) ? bookingId : "";
        return valid.some((r) => r.booking_id === previous) ? previous : (valid[0]?.booking_id || "");
      });
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not find this order's chat.");
      setRooms([]);
      setRoomId("");
    } finally {
      setLoadingRooms(false);
    }
  }, [roomsUrl, bookingId, markClosed]);

  useEffect(() => {
    let active = true;
    void fetch(`${ROOT}/react/api/auth/me`, { credentials: "include", cache:"no-store" })
      .then(r=>r.json()).then(data=>{ if (active) setCurrentUserId(String(data.user?.id || data.id || "")); }).catch(()=>{});
    return () => { active = false; };
  }, []);
  useEffect(() => { void refreshRooms(); }, [refreshRooms, refreshCounter]);

  const refreshMessages = useCallback(async (id: string, after = 0) => {
    const data = await jsonRequest(`/react/api/chat/messages/${encodeURIComponent(id)}?after=${Math.max(0, after)}`);
    const rows = (Array.isArray(data.messages) ? data.messages : []) as ChatEntry[];
    if (selectionRef.current !== id) return;
    if (data.chat_closed === true || data.can_send === false) markClosed(String(data.closed_reason || ''));
    else { closedRef.current = false; setClosedByServer(false); setClosedReason(''); }
    // A slow HTTP history response must never discard newer WebSocket messages.
    setMessages((prev) => normalizeMessages([...prev, ...rows]));
    cursorRef.current = Math.max(cursorRef.current, after, ...rows.map((r) => Number(r.seq) || 0), 0);
  }, [markClosed]);

  useEffect(() => {
    selectionRef.current = roomId;
    cursorRef.current = 0;
    setMessages([]);
    setDraft("");
    pendingRef.current = null;
    setPendingMessage("");
    setRoomSubscribed(false);
    closedRef.current = false;
    setClosedByServer(false);
    setClosedReason('');
    if (!roomId) { setLoadingMessages(false); return; }
    setLoadingMessages(true);
    void refreshMessages(roomId).catch((reason) => {
      if (selectionRef.current === roomId) setError(reason instanceof Error ? reason.message : "Could not load messages.");
    }).finally(() => { if (selectionRef.current === roomId) setLoadingMessages(false); });
  }, [roomId, refreshMessages]);

  const onSocketEvent = useCallback((event: LiveSocketEvent) => {
    // LiveSocketEvent also includes generic extension events; validate payload
    // shapes rather than treating every event.message as a ChatEntry.
    const frame = event as unknown as {
      type: string; booking_id?: string; messages?: unknown; message?: unknown;
      chat_closed?: boolean; can_send?: boolean; closed_reason?: string; code?: string;
    };
    if (frame.type === 'live_changed') {
      setRefreshCounter((n) => n + 1);
    }
    if (frame.type === 'chat_status' && frame.booking_id === selectionRef.current) {
      if (frame.chat_closed === true || frame.can_send === false) markClosed(frame.closed_reason);
      else { closedRef.current = false; setClosedByServer(false); setClosedReason(''); }
    }
    if (frame.type === "chat_subscribed" && frame.booking_id === selectionRef.current) {
      setRoomSubscribed(true);
      setError("");
    }
    if (frame.type === "chat_access_revoked" && frame.booking_id === selectionRef.current) {
      setRoomSubscribed(false);
      setError("You are no longer assigned to this conversation.");
      setRefreshCounter((n) => n + 1);
    }
    if (frame.type === "chat_history" && frame.booking_id === selectionRef.current) {
      const rows = (Array.isArray(frame.messages) ? frame.messages : []) as ChatEntry[];
      setMessages((old) => normalizeMessages([...old, ...rows]));
      cursorRef.current = Math.max(cursorRef.current, ...rows.map((m) => Number(m.seq) || 0), 0);
    }
    if (frame.type === "chat_message" && frame.message && typeof frame.message === "object" &&
        "booking_id" in frame.message) {
      const row = frame.message as ChatEntry;
      if (row.booking_id !== selectionRef.current) return;
      setMessages((old) => normalizeMessages([...old, row]));
      cursorRef.current = Math.max(cursorRef.current, Number(row.seq) || 0);
      if (pendingRef.current?.clientId && row.client_id === pendingRef.current.clientId) {
        pendingRef.current = null;
        setPendingMessage("");
        setSubmitting(false);
      }
    }
    if (frame.type === "server_warning" && typeof frame.message === "string") {
      setError(frame.message);
    }
    if (frame.type === "error" && pendingRef.current &&
      (!("client_id" in frame) || !frame.client_id || frame.client_id === pendingRef.current.clientId)) {
      if (frame.code === 'CHAT_CLOSED') markClosed(typeof frame.message === 'string' ? frame.message : '');
      else {
        setError(typeof frame.message === "string" ? frame.message : "Message rejected");
        setDraft((prev) => prev || pendingRef.current?.text || "");
      }
      pendingRef.current = null;
      setPendingMessage("");
      setSubmitting(false);
    } else if (frame.type === "error" && typeof frame.message === "string") {
      if (frame.code === 'CHAT_CLOSED') markClosed(frame.message);
      else setError(frame.message);
    }
  }, [markClosed]);
  const { connected, send } = useDeliverySocket(onSocketEvent, { roomId, active: Boolean(roomId) });
  useEffect(() => {
    if (!connected) setRoomSubscribed(false);
    else if (roomId) void refreshMessages(roomId, cursorRef.current).catch(() => {});
  }, [connected, roomId, refreshMessages]);

  useEffect(() => {
    if (!roomId) return;
    // HTTP fallback also repairs missed frames after socket reconnect.
    const timer = window.setInterval(() => {
      void refreshMessages(roomId, cursorRef.current).catch(() => {});
    }, connected && roomSubscribed ? 7000 : 3000);
    return () => window.clearInterval(timer);
  }, [roomId, connected, roomSubscribed, refreshMessages]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ block: "nearest" }); }, [messages]);

  // Room status is fetched from the server even if the live socket drops.
  useEffect(() => {
    if (!roomId || closedByServer) return;
    const id = window.setInterval(() => { void refreshRooms(); }, 10000);
    return () => window.clearInterval(id);
  }, [roomId, closedByServer, refreshRooms]);

  // CSRF is stored in a separate signed state cookie. Always refresh it from
  // auth/session: loading message history may fail (e.g. before chat DB migration)
  // and must not prevent a valid authenticated user from obtaining this token.
  const getChatCsrf = useCallback(async (): Promise<string> => {
    const response = await fetch(`${ROOT}/react/api/auth/session`, {
      credentials: "include", cache: "no-store",
    });
    const data = await response.json().catch(() => ({})) as Record<string, unknown>;
    const token = String(data.csrf_token || "").trim();
    if (!response.ok || !token) {
      throw new Error("Unable to establish a secure chat session. Sign in again and retry.");
    }
    return token;
  }, []);

  const sendHttp = useCallback(async (id: string, text: string, clientId: string) => {
    const postWithToken = (token: string) => jsonRequest(`/react/api/chat/messages/${encodeURIComponent(id)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
      body: JSON.stringify({ text, client_id: clientId }),
    });
    if (closedRef.current) throw new Error('Delivery completed. This conversation is read-only.');
    let token = await getChatCsrf();
    let data: Record<string, unknown>;
    try {
      data = await postWithToken(token);
    } catch (reason) {
      // The session state cookie may have rotated. Retry once, with the SAME
      // client_id, so the backend deduplicates an uncertain previous delivery.
      const message = reason instanceof Error ? reason.message : "";
      if (/delivery completed|read.only/i.test(message)) { markClosed(message); throw reason; }
      if (!/csrf|security token/i.test(message)) throw reason;
      token = await getChatCsrf();
      data = await postWithToken(token);
    }
    const row = data.message as ChatEntry | undefined;
    if (row && selectionRef.current === id) {
      setMessages((prev) => normalizeMessages([...prev, row]));
      if (row.client_id === pendingRef.current?.clientId) setPendingMessage("");
      cursorRef.current = Math.max(cursorRef.current, Number(row.seq) || 0);
    }
  }, [getChatCsrf, markClosed]);

  async function handleSend(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const message = draft.trim();
    if (!roomId || !message || message.length > MAX_TEXT || submitting || closedRef.current) return;
    const id = roomId;
    const clientId = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    setSubmitting(true);
    setError("");
    pendingRef.current = { text: message, clientId };
    setPendingMessage(message);
    setDraft("");
    if (connected && roomSubscribed && send({ type: "chat_send", booking_id: id, text: message, client_id: clientId })) {
      // If WS stays open but loses its ACK, resend over authenticated HTTP with same idempotency key.
      window.setTimeout(() => {
        if (pendingRef.current?.clientId !== clientId || selectionRef.current !== id) return;
        void sendHttp(id, message, clientId).then(() => {
          pendingRef.current = null; setPendingMessage(""); setSubmitting(false);
        }).catch((reason) => {
          const problem = reason instanceof Error ? reason.message : "Could not send message";
          if (/delivery completed|read.only/i.test(problem)) markClosed(problem);
          else { setError(problem); setDraft((old) => old || message); }
          pendingRef.current = null; setPendingMessage(""); setSubmitting(false);
        });
      }, 2200);
      return;
    }
    try {
      await sendHttp(id, message, clientId);
    } catch (reason) {
      const problem = reason instanceof Error ? reason.message : "Could not send message";
      if (/delivery completed|read.only/i.test(problem)) markClosed(problem);
      else { setError(problem); setDraft(message); }
    } finally {
      pendingRef.current = null;
      setPendingMessage("");
      setSubmitting(false);
    }
  }

  return (
    <section className={`order-chat-window${compact ? " compact" : ""}`} aria-label={title}>
      <header className="order-chat-head">
        <div>
          <span className="order-chat-eyebrow">PRIVATE ORDER CONVERSATION</span>
          <h2>{title}</h2>
          <p>Messages are shared only with participants assigned to this booking.</p>
        </div>
        <span className={`order-chat-connection ${connected ? "online" : ""}`} role="status">
          {connected && roomSubscribed ? "● Live" : roomId ? "○ Syncing" : "○ Chat"}
        </span>
      </header>

      {rooms.length > 1 && (
        <div className="order-chat-roomtabs" aria-label="Choose customer booking">
          {rooms.map((room) => <button type="button" key={room.booking_id}
            className={roomId === room.booking_id ? "selected" : ""}
            onClick={() => { setRoomId(room.booking_id); setError(""); }}>
            {room.booking_number || room.booking_id} <small>{room.status || ""}</small>
          </button>)}
        </div>
      )}
      {closedByServer && roomId && <div className="order-chat-closed" role="status" style={{padding: '12px', margin: '8px 0', background: '#f3f3f5', border: '1px solid #e5e7eb', borderRadius: '10px', color: '#111318', fontWeight: 600}}>{closedReason || 'Delivery completed. Chat is read-only.'} Previous messages remain available.</div>}
      {error && <div className="order-chat-error" role="alert">{error} <button type="button" onClick={() => setRefreshCounter((n) => n + 1)}>Retry</button></div>}
      {!roomId ? (
        <div className="order-chat-placeholder">
          {loadingRooms ? "Checking available booking chats…" : bookingId ? "You do not have access to this booking chat." :
            "No conversation is available yet. Chat opens when the order has a linked seller booking; the delivery person joins after assignment."}
          {!loadingRooms && !error && <button type="button" onClick={() => setRefreshCounter((n) => n + 1)}>Check again</button>}
        </div>
      ) : (
        <>
          <div className="order-chat-messages" role="log" aria-label="Conversation messages" aria-live="polite" aria-relevant="additions text">
            {loadingMessages && <p className="order-chat-empty">Loading messages…</p>}
            {!loadingMessages && messages.length === 0 && <p className="order-chat-empty">{closedByServer ? 'Conversation closed after delivery.' : 'No messages yet. Send a message to coordinate pickup or delivery.'}</p>}
            {messages.map((item) => <article className={`order-chat-message${currentUserId && String(item.sender_id) === currentUserId ? " mine" : ""}`} key={item.id}>
              <div className="order-chat-message-meta"><strong>{item.sender_name || item.sender_role}</strong><small>{item.sender_role}</small></div>
              <p>{item.text}</p>
              <time dateTime={item.created_at}>{Number.isFinite(Date.parse(item.created_at)) ? new Date(item.created_at).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" }) : ""}</time>
            </article>)}
            {pendingMessage && <article className="order-chat-message mine" aria-label="Message sending">
              <p>{pendingMessage}</p><small>Sending…</small>
            </article>}
            <div ref={bottomRef} />
          </div>
          {!closedByServer && <form className="order-chat-compose" onSubmit={(e) => { void handleSend(e); }}>
            <label htmlFor={`chat-text-${roomId}`}>Message</label>
            <textarea id={`chat-text-${roomId}`} maxLength={MAX_TEXT} rows={2} value={draft}
              onChange={(e) => setDraft(e.target.value)} placeholder="Type a message to customer / delivery partner…" />
            <button type="submit" disabled={!draft.trim() || submitting}>{submitting ? "Sending…" : "Send"}</button>
          </form>}
        </>
      )}
      <footer className="order-chat-footer">
        <small>Never share delivery OTPs, payment PINs, passwords or bank credentials in chat.</small>
        {showFullPageLink && fullLink && <Link to={fullLink}>Open full chat</Link>}
      </footer>
    </section>
  );
}
