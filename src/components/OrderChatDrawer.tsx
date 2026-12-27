import { useEffect } from "react";
import { OrderChatWindow } from "./OrderChatWindow";
import "../styles/order-chat-drawer.css";

/** One room for a seller booking; an order or route can hold several rooms. */
export type ChatTarget = { orderId?: string; batchId?: string; bookingId?: string; title?: string };

type Props = { open: boolean; onClose: () => void; target: ChatTarget | null };

export function OrderChatDrawer({ open, onClose, target }: Props) {
  useEffect(() => {
    if (!open) return;
    const keyHandler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", keyHandler);
    return () => document.removeEventListener("keydown", keyHandler);
  }, [open, onClose]);

  if (!open || !target) return null;
  return (
    <div className="chat-drawer-root">
      <button type="button" className="chat-drawer-backdrop" aria-label="Close conversation" onClick={onClose} />
      <aside className="chat-drawer-panel" role="dialog" aria-modal="true" aria-label={target.title || "Order conversation"}>
        <div className="chat-drawer-header">
          <div><span className="chat-drawer-kicker">LIVE CUSTOMER SUPPORT</span><strong>{target.title || "Chat with Customer"}</strong><small>Messages update automatically while you are connected.</small></div>
          <button type="button" className="chat-drawer-close" onClick={onClose} aria-label="Close chat">×</button>
        </div>
        <div className="chat-drawer-content">
          <OrderChatWindow orderId={target.orderId} batchId={target.batchId} bookingId={target.bookingId} compact showFullPageLink={false} title="Conversation" />
        </div>
      </aside>
    </div>
  );
}
