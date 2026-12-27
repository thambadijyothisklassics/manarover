import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

import "../styles/role-support-ticket.css";

export type SupportRequesterRole = "seller" | "delivery";

export type SupportTicketItem = {
  id?: string;
  item_id?: string;
  product_id?: string;
  catalog_item_id?: string;
  name?: string;
};

export type SupportOrderOption = {
  id: string;
  label: string;
  customerName?: string;
  items?: SupportTicketItem[];
};

type TicketResponse = {
  success: boolean;
  message?: string;
  csrf_token?: string;
  login_url?: string;
  ticket?: {
    id?: string;
    ticket_number?: string;
    status?: string;
  };
};

type RoleSupportTicketCardProps = {
  role: SupportRequesterRole;
  csrfToken: string;
  contextType: "seller_booking" | "seller_subscription" | "delivery_batch";
  contextId: string;
  bookingId?: string;
  batchId?: string;
  orderId?: string;
  orderNumber?: string;
  items?: SupportTicketItem[];
  orderOptions?: SupportOrderOption[];
  title?: string;
  description?: string;
};


const SELLER_ISSUES = [
  ["order_issue", "Order issue"],
  ["item_fault", "Item / product issue"],
  ["inventory_issue", "Inventory issue"],
  ["preparation_issue", "Preparation issue"],
  ["pickup_issue", "Pickup / handover issue"],
  ["payment_issue", "Payment issue"],
  ["settlement_issue", "Settlement issue"],
  ["other", "Other"],
] as const;

const DELIVERY_ISSUES = [
  ["delivery_issue", "Delivery issue"],
  ["pickup_issue", "Seller pickup issue"],
  ["customer_unavailable", "Customer unavailable"],
  ["address_issue", "Address / location issue"],
  ["route_issue", "Route / navigation issue"],
  ["item_damage", "Item damaged in transit"],
  ["missing_item", "Missing item"],
  ["payment_issue", "Payment issue"],
  ["cod_issue", "COD collection issue"],
  ["payout_issue", "Payout issue"],
  ["other", "Other"],
] as const;

function itemId(item: SupportTicketItem): string {
  return String(
    item.item_id ||
      item.id ||
      item.product_id ||
      item.catalog_item_id ||
      "",
  ).trim();
}

function uniqueItems(items: SupportTicketItem[]): SupportTicketItem[] {
  const seen = new Set<string>();
  return items.filter((item, index) => {
    const key = itemId(item) || `${String(item.name || "")}:${index}`;
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function RoleSupportTicketCard({
  role,
  csrfToken,
  contextType,
  contextId,
  bookingId = "",
  batchId = "",
  orderId = "",
  orderNumber = "",
  items = [],
  orderOptions = [],
  title,
  description,
}: RoleSupportTicketCardProps) {
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const [selectedOrderId, setSelectedOrderId] = useState(orderId);
  const [selectedItemId, setSelectedItemId] = useState("");
  const [issueType, setIssueType] = useState(
    role === "seller" ? "order_issue" : "delivery_issue",
  );
  const [priority, setPriority] = useState("normal");
  const [subject, setSubject] = useState("");
  const [problemDescription, setProblemDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"success" | "error">(
    "success",
  );
  const [createdTicketNumber, setCreatedTicketNumber] = useState("");

  useEffect(() => {
    if (window.location.hash === "#support") {
      detailsRef.current?.setAttribute("open", "");
      window.setTimeout(() => {
        detailsRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 80);
    }
  }, []);

  const selectedOrder = useMemo(
    () =>
      orderOptions.find(
        (option) => String(option.id) === String(selectedOrderId),
      ),
    [orderOptions, selectedOrderId],
  );

  const availableItems = useMemo(
    () =>
      uniqueItems(
        selectedOrder
          ? selectedOrder.items || []
          : items,
      ),
    [items, selectedOrder],
  );

  useEffect(() => {
    if (
      selectedItemId &&
      !availableItems.some((item) => itemId(item) === selectedItemId)
    ) {
      const resetSelection = window.setTimeout(() => setSelectedItemId(""), 0);
      return () => window.clearTimeout(resetSelection);
    }
  }, [availableItems, selectedItemId]);

  const issueOptions =
    role === "seller" ? SELLER_ISSUES : DELIVERY_ISSUES;

  const roleLabel = role === "seller" ? "Seller" : "Delivery";

  async function submitTicket(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    if (!csrfToken) {
      setMessageType("error");
      setMessage(
        "The page security token is unavailable. Refresh the page and try again.",
      );
      return;
    }

    setSubmitting(true);
    setMessage("");
    setCreatedTicketNumber("");

    try {
      const response = await fetch("/react/api/support/tickets", {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrfToken,
        },
        body: JSON.stringify({
          csrf_token: csrfToken,
          context_type: contextType,
          context_id: contextId,
          booking_id: bookingId,
          batch_id: batchId,
          order_id: selectedOrderId || orderId,
          item_id: selectedItemId,
          issue_type: issueType,
          priority,
          subject,
          description: problemDescription,
        }),
      });

      const payload = (await response
        .json()
        .catch(() => ({}))) as TicketResponse;

      if (response.status === 401 && payload.login_url) {
        window.location.assign(payload.login_url);
        return;
      }

      if (!response.ok || payload.success !== true) {
        throw new Error(
          payload.message || "Unable to raise this support ticket.",
        );
      }

      setMessageType("success");
      setMessage(
        payload.message || "Support ticket raised successfully.",
      );
      setCreatedTicketNumber(
        String(payload.ticket?.ticket_number || ""),
      );
      setSelectedItemId("");
      setIssueType(
        role === "seller" ? "order_issue" : "delivery_issue",
      );
      setPriority("normal");
      setSubject("");
      setProblemDescription("");
    } catch (error) {
      setMessageType("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to raise this support ticket.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <details className="role-support-card" id="support" ref={detailsRef}>
        <summary>
          <div className="role-support-summary-copy">
            <strong>{title || `${roleLabel} Support`}</strong>
            <span>
              {description ||
                `Raise a support ticket for a problem related to this ${
                  role === "seller" ? "booking/order" : "delivery batch/order"
                }.`}
            </span>
          </div>

          <span className="role-support-summary-action">
            Raise Issue
          </span>
        </summary>

        <div className="role-support-body">
          <div className="role-support-context">
            {orderNumber ? <span>Order {orderNumber}</span> : null}
            {bookingId ? <span>Booking linked</span> : null}
            {batchId ? <span>Delivery batch linked</span> : null}
            <span>{roleLabel} support</span>
          </div>

          <form className="role-support-form" onSubmit={submitTicket}>
            {orderOptions.length > 0 ? (
              <label className="role-support-field full">
                <span>Related customer order</span>
                <select
                  value={selectedOrderId}
                  onChange={(event) => {
                    setSelectedOrderId(event.target.value);
                    setSelectedItemId("");
                  }}
                >
                  <option value="">
                    General batch / not limited to one order
                  </option>
                  {orderOptions.map((option) => (
                    <option value={option.id} key={option.id}>
                      {option.label}
                      {option.customerName
                        ? ` — ${option.customerName}`
                        : ""}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <label className="role-support-field">
              <span>Issue type</span>
              <select
                value={issueType}
                onChange={(event) => setIssueType(event.target.value)}
                required
              >
                {issueOptions.map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="role-support-field">
              <span>Priority</span>
              <select
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>

            {availableItems.length > 0 ? (
              <label className="role-support-field full">
                <span>Related item (optional)</span>
                <select
                  value={selectedItemId}
                  onChange={(event) => setSelectedItemId(event.target.value)}
                >
                  <option value="">Whole order / general issue</option>
                  {availableItems.map((item, index) => {
                    const id = itemId(item);
                    if (!id) return null;
                    return (
                      <option value={id} key={`${id}-${index}`}>
                        {item.name || id}
                      </option>
                    );
                  })}
                </select>
              </label>
            ) : null}

            <label className="role-support-field full">
              <span>Subject</span>
              <input
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Briefly describe the issue"
                minLength={3}
                maxLength={180}
                required
              />
            </label>

            <label className="role-support-field full">
              <span>Describe the problem</span>
              <textarea
                value={problemDescription}
                onChange={(event) =>
                  setProblemDescription(event.target.value)
                }
                placeholder="Explain what happened and what help you need…"
                minLength={10}
                maxLength={5000}
                required
              />
            </label>

            {message ? (
              <div
                className={`role-support-message ${messageType}`}
                role={messageType === "error" ? "alert" : "status"}
              >
                {message}
                {createdTicketNumber
                  ? ` Ticket: ${createdTicketNumber}.`
                  : ""}
              </div>
            ) : null}

            <div className="role-support-actions">
              <button
                className="role-support-submit"
                type="submit"
                disabled={submitting}
              >
                {submitting ? "Raising Ticket…" : "Raise Support Ticket"}
              </button>

              <Link className="role-support-link" to="/support/tickets">
                My Support Tickets
              </Link>
            </div>
          </form>
        </div>
      </details>
    </>
  );
}
