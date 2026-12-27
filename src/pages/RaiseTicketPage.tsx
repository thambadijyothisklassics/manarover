import "../styles/raise-ticket.css";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

const ISSUE_OPTIONS = [
  ["item_fault", "Item fault / defect"],
  ["delivery_issue", "Delivery issue"],
  ["damaged_item", "Damaged item"],
  ["missing_item", "Missing item"],
  ["wrong_item", "Wrong item"],
  ["quality_issue", "Quality issue"],
  ["payment_issue", "Payment issue"],
  ["other", "Other issue"],
] as const;


export default function RaiseTicketPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const orderId = params.get("orderId") || "";
  const orderNumber = params.get("orderNumber") || orderId;
  const itemId = params.get("itemId") || "";
  const itemName = params.get("itemName") || "";
  const presetType =
    params.get("issueType") || (itemId ? "item_fault" : "delivery_issue");

  const [csrfToken, setCsrfToken] = useState("");
  const [issueType, setIssueType] = useState(presetType);
  const [subject, setSubject] = useState(
    itemName
      ? `Issue with ${itemName}`
      : `Issue with order ${orderNumber}`,
  );
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("normal");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [createdTicket, setCreatedTicket] = useState("");

  useEffect(() => {
    if (!orderId) {
      navigate("/orders", { replace: true });
    }
  }, [navigate, orderId]);

  useEffect(() => {
    void fetch("/react/api/support/session", {
      credentials: "include",
      headers: { Accept: "application/json" },
    })
      .then((r) => r.json())
      .then((p) => {
        if (!p.authenticated) {
          navigate("/react/login", { replace: true });
        } else {
          setCsrfToken(p.csrf_token || "");
        }
      })
      .catch(() =>
        setError("Unable to initialise support. Refresh and try again."),
      );
  }, [navigate]);

  const contextLabel = useMemo(
    () =>
      itemName
        ? `Order ${orderNumber} · ${itemName}`
        : `Order ${orderNumber}`,
    [itemName, orderNumber],
  );

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");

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
          order_id: orderId,
          item_id: itemId,
          issue_type: issueType,
          subject,
          description,
          priority,
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok || payload.success !== true) {
        throw new Error(
          payload.message || "Unable to raise the ticket.",
        );
      }

      setCreatedTicket(
        payload.ticket?.ticket_number || "Ticket created",
      );
      setCsrfToken(payload.csrf_token || csrfToken);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to raise the ticket.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (!orderId) return null;

  return (
    <>

      <main className="raise-ticket-page">
        <section className="rt-card">
          <div className="rt-head">
            <div>
              <span>Order-linked support</span>
              <h1>Raise an Issue</h1>
              <p>
                Complaints are linked to your purchased order so the support
                team can investigate the correct item and delivery.
              </p>
            </div>

            <Link className="rt-btn secondary" to="/orders">
              Back to Orders
            </Link>
          </div>

          <div className="rt-context">
            <strong>{contextLabel}</strong>
            <br />
            <small>Order ID: {orderId}</small>
          </div>

          {createdTicket ? (
            <div className="rt-success">
              <h2>{createdTicket}</h2>
              <p>
                Your complaint has been submitted. You can track it and see
                support updates from the employee who contacts you.
              </p>

              <div className="rt-actions">
                <Link className="rt-btn" to="/support/tickets">
                  View My Tickets
                </Link>

                <Link className="rt-btn secondary" to="/orders">
                  Back to Orders
                </Link>
              </div>
            </div>
          ) : (
            <form className="rt-form" onSubmit={submit}>
              <div className="rt-field">
                <label>Issue type</label>
                <select
                  value={issueType}
                  onChange={(e) => setIssueType(e.target.value)}
                >
                  {ISSUE_OPTIONS.map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rt-field">
                <label>Subject</label>
                <input
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </div>

              <div className="rt-field">
                <label>Priority</label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div className="rt-field">
                <label>Describe the problem</label>
                <textarea
                  required
                  minLength={10}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell us what happened, the item condition, delivery problem, missing quantity, or any other useful details."
                />
              </div>

              {error ? (
                <div className="rt-alert" role="alert">
                  {error}
                </div>
              ) : null}

              <div className="rt-actions">
                <button
                  className="rt-btn"
                  disabled={busy || !csrfToken}
                  type="submit"
                >
                  {busy ? "Submitting…" : "Raise Complaint"}
                </button>

                <Link
                  className="rt-btn secondary"
                  to="/support/tickets"
                >
                  My Tickets
                </Link>
              </div>
            </form>
          )}
        </section>
      </main>
    </>
  );
}
