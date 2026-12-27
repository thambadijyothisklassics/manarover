import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  loadAdminPaymentDesk,
  prepareSettlement,
  markSettlementPaid,
  cancelBookingPayout,
  sendSettlementEmail,
  settlementErrorMessage,
  settlementInvoiceUrl,
  type PaymentDeskRow,
  type SettlementRecord,
  type SettlementRole,
} from "../services/settlementEarningsApi";
import "../styles/settlement-earnings.css";

type PaymentMethod = "bank_transfer" | "neft" | "imps" | "rtgs" | "upi";

function money(value: unknown) {
  return `₹${Number(value || 0).toFixed(2)}`;
}

function title(value: unknown) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: unknown) {
  const text = String(value || "").trim();
  if (!text) return "—";
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) return text;
  return parsed.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const input = document.createElement("textarea");
  input.value = value;
  input.readOnly = true;
  input.style.position = "fixed";
  input.style.opacity = "0";
  document.body.appendChild(input);
  input.select();
  document.execCommand("copy");
  input.remove();
}

function ManualPaymentPage({ role }: { role: SettlementRole }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<PaymentDeskRow[]>([]);
  const [history, setHistory] = useState<SettlementRecord[]>([]);
  const [csrfToken, setCsrfToken] = useState("");
  const [selectedPayeeId, setSelectedPayeeId] = useState(() => new URLSearchParams(window.location.search).get("payee") || "");
  const [paymentMethod, setPaymentMethod] =
    useState<PaymentMethod>("bank_transfer");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNote, setPaymentNote] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copyNotice, setCopyNotice] = useState("");
  const [lastPayment, setLastPayment] =
    useState<SettlementRecord | null>(null);

  const roleLabel = role === "seller" ? "Seller" : "Delivery";
  const route =
    role === "seller"
      ? "/admin/payments/sellers"
      : "/admin/payments/delivery";

  async function load() {
    try {
      const response = await loadAdminPaymentDesk(role);
      setRows(response.rows || []);
      setHistory(response.history || []);
      setCsrfToken(response.csrf_token || "");

      setSelectedPayeeId((current) => {
        if (
          current &&
          (response.rows || []).some(
            (row) => row.payee_id === current,
          )
        ) {
          return current;
        }

        const firstPayable = (response.rows || []).find(
          (row) =>
            row.bank?.payout_ready &&
            Number(row.wallet?.net_amount || 0) > 0,
        );

        return (
          firstPayable?.payee_id ||
          response.rows?.[0]?.payee_id ||
          ""
        );
      });
    } catch (requestError) {
      if (Number((requestError as any)?.status || 0) === 401) {
        navigate(
          `/react/login?next=${encodeURIComponent(route)}`,
          { replace: true },
        );
        return;
      }

      setError(
        settlementErrorMessage(
          requestError,
          `Unable to load ${roleLabel.toLowerCase()} payments.`,
        ),
      );
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const selected = useMemo(
    () =>
      rows.find((row) => row.payee_id === selectedPayeeId) ||
      null,
    [rows, selectedPayeeId],
  );

  useEffect(() => {
    setSelectedIds([]);
    setPaymentReference("");
    setPaymentNote("");
  }, [selectedPayeeId, role]);
  const openPayout = selected?.open_settlement || null;
  const prepared = openPayout?.payment_source === "booking_payout" ? openPayout : null;
  const bookingRecords = selected?.booking_records || [];
  const chosen = bookingRecords.filter((record) => selectedIds.includes(record.record_id));
  const grossPaise = chosen.reduce((n, r) => n + Math.round(r.gross_amount * 100), 0);
  const commissionPaise = chosen.reduce((n, r) => n + Math.round(r.commission_amount * 100), 0);
  const codPaise = role === "delivery" && chosen.length ? Math.round(Number(selected?.wallet?.cod_deduction_amount || 0) * 100) : 0;
  const payable = Math.max(0, grossPaise - commissionPaise - codPaise) / 100;
  const amount = prepared ? prepared.net_amount : payable;

  async function preparePayout() {
    if (!selected || !csrfToken || !selected.bank.payout_ready || openPayout || !chosen.length || payable <= 0) return;
    setWorking("prepare"); setError(""); setNotice("");
    try {
      const result = await prepareSettlement(role, selected.payee_id, "", csrfToken, {
        recordIds: chosen.map((r) => r.record_id), expectedAmount: payable,
      });
      setNotice(`Payout ${result.settlement.settlement_number || ""} reserved. Review the amount and verified account before transferring.`);
      setCsrfToken(result.csrf_token || csrfToken);
      await load();
    } catch (e) { setError(settlementErrorMessage(e, "Unable to prepare payout.")); await load(); }
    finally { setWorking(""); }
  }

  async function cancelPayout() {
    if (!prepared || !csrfToken || !window.confirm("Cancel only if no bank transfer has been made. Release these booking records?")) return;
    setWorking("cancel"); setError(""); setNotice("");
    try {
      const result = await cancelBookingPayout(prepared.id, csrfToken);
      setNotice(result.message); setCsrfToken(result.csrf_token || csrfToken); setSelectedIds([]); setPaymentReference(""); await load();
    } catch (e) { setError(settlementErrorMessage(e, "Unable to cancel payout.")); }
    finally { setWorking(""); }
  }

  const totals = useMemo(
    () => ({
      wallet: rows.reduce(
        (sum, row) => sum + Number(row.wallet?.net_amount || 0),
        0,
      ),
      gross: rows.reduce(
        (sum, row) => sum + Number(row.wallet?.gross_amount || 0),
        0,
      ),
      commission: rows.reduce(
        (sum, row) =>
          sum + Number(row.wallet?.commission_amount || 0),
        0,
      ),
      cod: rows.reduce(
        (sum, row) =>
          sum + Number(row.wallet?.cod_deduction_amount || 0),
        0,
      ),
      payable: rows.filter(
        (row) =>
          row.bank?.payout_ready &&
          Number(row.wallet?.net_amount || 0) > 0,
      ).length,
      bankReady: rows.filter((row) => row.bank?.payout_ready).length,
    }),
    [rows],
  );

  async function copy(label: string, value: string) {
    if (!value) return;

    try {
      await copyText(value);
      setCopyNotice(`${label} copied.`);
      window.setTimeout(() => setCopyNotice(""), 1600);
    } catch {
      setCopyNotice(`Unable to copy ${label.toLowerCase()}.`);
    }
  }

  async function makePayment() {
    if (!selected || !prepared || !csrfToken || !selected.bank?.payout_ready || !paymentReference.trim()) return;
    if (!window.confirm(`Confirm ${money(prepared.net_amount)} was successfully transferred to the verified account using this reference?`)) return;
    setWorking("pay"); setNotice(""); setError(""); setLastPayment(null);
    try {
      const result = await markSettlementPaid(prepared.id, paymentReference.trim(), csrfToken, {
        expectedAmount: prepared.net_amount, paymentMethod, paymentNote: paymentNote.trim(),
      });
      setLastPayment(result.settlement); setNotice(result.message);
      setCsrfToken(result.csrf_token || csrfToken); setPaymentReference(""); setPaymentNote(""); setSelectedIds([]);
      await load();
    } catch (e) { setError(settlementErrorMessage(e, "Unable to record payment. Do not transfer again; check the reference and reconcile.")); await load(); }
    finally { setWorking(""); }
  }

  async function resendEmail(settlement: SettlementRecord) {
    if (!csrfToken) return;

    setWorking(`email-${settlement.id}`);
    setNotice("");
    setError("");

    try {
      const response = await sendSettlementEmail(
        settlement.id,
        csrfToken,
      );
      setNotice(response.message);
      setCsrfToken(response.csrf_token || csrfToken);
      await load();
    } catch (requestError) {
      setError(
        settlementErrorMessage(
          requestError,
          "Unable to send the payment email.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  return (
    <main className="settlement-page">
      <div className="settlement-container">
        <section className="settlement-heading payment-desk-hero">
          <div>
            <span className="settlement-eyebrow">
              Manual verified-account payment
            </span>
            <h1>{roleLabel} Payments</h1>
            <p>
              Review verified identity and bank information, transfer the
              selected booking amount manually after preparation, then save the UTR/reference.
              Only the included records are closed; unselected earnings stay in the wallet.
            </p>
          </div>

          <div className="settlement-actions">
            <Link
              className="settlement-button secondary"
              to="/admin/settlement-schedules"
            >
              Settlement Schedules
            </Link>
            <Link
              className="settlement-button secondary"
              to="/admin/platform-earnings"
            >
              Platform Earnings
            </Link>
            <Link
              className="settlement-button secondary"
              to="/admin"
            >
              Admin Dashboard
            </Link>
          </div>
        </section>

        {notice && (
          <div className="settlement-notice success">{notice}</div>
        )}
        {error && (
          <div className="settlement-notice error">{error}</div>
        )}
        {copyNotice && (
          <div className="settlement-notice info">{copyNotice}</div>
        )}

        <section className="settlement-grid settlement-card report-stats payment-desk-stats">
          <article className="settlement-stat tone-green">
            <span>Total wallet payable</span>
            <strong>{money(totals.wallet)}</strong>
            <small>{totals.payable} account(s) ready to pay</small>
          </article>
          <article className="settlement-stat tone-blue">
            <span>Gross unsettled</span>
            <strong>{money(totals.gross)}</strong>
          </article>
          <article className="settlement-stat tone-purple">
            <span>Platform commission</span>
            <strong>{money(totals.commission)}</strong>
          </article>
          <article className="settlement-stat tone-amber">
            <span>COD deductions</span>
            <strong>{money(totals.cod)}</strong>
          </article>
          <article className="settlement-stat tone-green">
            <span>Verified bank accounts</span>
            <strong>
              {totals.bankReady}/{rows.length}
            </strong>
          </article>
        </section>

        <section className="settlement-card">
          <div className="settlement-section-heading">
            <div>
              <h2>{roleLabel} payment queue</h2>
              <p>
                Customer names and purchased-item details are intentionally
                excluded from this payment workflow.
              </p>
            </div>
            <span className="settlement-count-badge">
              {rows.length} {role === "seller" ? "seller(s)" : "person(s)"}
            </span>
          </div>

          <div className="settlement-table-wrap">
            <table className="settlement-table colorful payment-desk-table">
              <thead>
                <tr>
                  <th>Identity</th>
                  <th>Verified bank account</th>
                  <th>IFSC / Bank</th>
                  <th>Wallet</th>
                  <th>Deductions</th>
                  <th>Schedule</th>
                  <th>Payment</th>
                </tr>
              </thead>

              <tbody>
                {rows.map((row) => {
                  const selectedRow =
                    row.payee_id === selectedPayeeId;

                  return (
                    <tr
                      key={row.payee_id}
                      className={selectedRow ? "selected-payment-row" : ""}
                    >
                      <td>
                        <strong>{row.payee_name}</strong>
                        {row.bank?.verified_identity_name &&
                          row.bank.verified_identity_name !==
                            row.payee_name && (
                            <small>
                              Verified: {row.bank.verified_identity_name}
                            </small>
                          )}
                        <small>{row.email || "—"}</small>
                        <span
                          className={`settlement-chip ${
                            row.available_for_orders ? "green" : "amber"
                          }`}
                        >
                          {row.available_for_orders
                            ? "Taking orders"
                            : "Not taking orders"}
                        </span>
                      </td>

                      <td>
                        <strong>
                          {row.bank?.holder_name || "Bank not verified"}
                        </strong>
                        <div className="payment-copy-line">
                          <code>
                            {row.bank?.account_number ||
                              row.bank?.account_number_masked ||
                              "—"}
                          </code>
                          {row.bank?.account_number && (
                            <button
                              type="button"
                              className="settlement-copy-button"
                              onClick={() =>
                                void copy(
                                  "Account number",
                                  row.bank.account_number,
                                )
                              }
                            >
                              Copy
                            </button>
                          )}
                        </div>
                        <small>
                          {row.bank?.payout_ready
                            ? "✓ Approved settlement account"
                            : `Bank status: ${title(
                                row.bank?.bank_status || "Not ready",
                              )}`}
                        </small>
                      </td>

                      <td>
                        <div className="payment-copy-line">
                          <strong>{row.bank?.ifsc || "—"}</strong>
                          {row.bank?.ifsc && (
                            <button
                              type="button"
                              className="settlement-copy-button"
                              onClick={() =>
                                void copy("IFSC", row.bank.ifsc)
                              }
                            >
                              Copy
                            </button>
                          )}
                        </div>
                        <small>{row.bank?.bank_name || "—"}</small>
                        <small>{row.bank?.branch_name || ""}</small>
                      </td>

                      <td>
                        <strong className="wallet-money">
                          {money(row.wallet?.net_amount)}
                        </strong>
                        <small>
                          Gross {money(row.wallet?.gross_amount)}
                        </small>
                        <small>
                          {row.wallet?.record_count || 0} unsettled record(s)
                        </small>
                      </td>

                      <td>
                        <span className="settlement-chip purple">
                          Commission{" "}
                          {money(row.wallet?.commission_amount)}
                        </span>
                        {role === "delivery" && (
                          <span
                            className={`settlement-chip ${
                              Number(
                                row.wallet?.cod_deduction_amount || 0,
                              ) > 0
                                ? "amber"
                                : "green"
                            }`}
                          >
                            COD{" "}
                            {money(row.wallet?.cod_deduction_amount)}
                          </span>
                        )}
                        {Number(
                          row.wallet?.amount_due_to_platform || 0,
                        ) > 0 && (
                          <small className="wallet-due">
                            Due to Mana Rover{" "}
                            {money(
                              row.wallet?.amount_due_to_platform,
                            )}
                          </small>
                        )}
                      </td>

                      <td>
                        <strong>
                          {row.schedule?.cadence_label ||
                            title(row.schedule?.cadence) ||
                            "—"}
                        </strong>
                        <small>
                          Next:{" "}
                          {row.schedule?.next_settlement_date || "—"}
                        </small>
                      </td>

                      <td>
                        <button
                          type="button"
                          className={
                            selectedRow
                              ? "settlement-button mini primary"
                              : "settlement-button mini secondary"
                          }
                          disabled={
                            Boolean(working) || (!row.open_settlement && (!row.bank?.payout_ready ||
                            Number(row.wallet?.net_amount || 0) <= 0))
                          }
                          onClick={() => {
                            setSelectedPayeeId(row.payee_id);
                            setLastPayment(null);
                            setError("");
                          }}
                        >
                          {selectedRow ? "Selected" : "Pay"}
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {!rows.length && (
                  <tr>
                    <td className="settlement-empty-cell" colSpan={7}>
                      No {roleLabel.toLowerCase()} accounts found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {selected && (
          <section className="settlement-card manual-payment-panel">
            <div className="settlement-section-heading">
              <div>
                <span className="settlement-eyebrow">
                  Selected payout
                </span>
                <h2>{selected.payee_name}</h2>
                <p>
                  {prepared ? <>Prepared amount: <strong>{money(amount)}</strong>. Verify the frozen bank details below before transferring.</> : "Select completed records, then prepare a fixed payout before making any transfer."}
                </p>
              </div>
              <strong className="manual-pay-amount">
                {money(amount)}
              </strong>
            </div>

            {openPayout && !prepared && <div className="settlement-notice error">An existing settlement is open. Resolve it in Settlement Schedules before preparing another payout.</div>}
            <div className="settlement-table-wrap">
              <table className="settlement-table colorful">
                <thead><tr><th>{!openPayout && <input type="checkbox" aria-label="Select all payable records" checked={bookingRecords.length > 0 && chosen.length === bookingRecords.length} disabled={Boolean(working)} onChange={e => setSelectedIds(e.target.checked ? bookingRecords.map(r => r.record_id) : [])} />}</th><th>{role === "seller" ? "Booking / Order" : "Delivery batch"}</th><th>Completed</th><th>Gross</th><th>Commission</th><th>Before COD</th></tr></thead>
                <tbody>{bookingRecords.filter(r => !prepared || prepared.included_record_ids?.includes(r.record_id)).map(r => <tr key={r.record_id}>
                  <td><input type="checkbox" aria-label={`Select ${r.booking_number || r.batch_number || r.record_id}`} checked={prepared ? true : selectedIds.includes(r.record_id)} disabled={Boolean(openPayout || working)} onChange={e => setSelectedIds(ids => e.target.checked ? [...ids, r.record_id] : ids.filter(id => id !== r.record_id))}/></td>
                  <td><strong>{r.booking_number || r.batch_number || r.record_id}</strong><small>{r.order_number || (r.order_count ? `${r.order_count} orders` : "")}</small></td><td>{formatDate(r.completed_at)}</td><td>{money(r.gross_amount)}</td><td>{money(r.commission_amount)}</td><td>{money(r.gross_amount - r.commission_amount)}</td>
                </tr>)}</tbody>
              </table>
            </div>
            {prepared ? <p>Reserved records: {prepared.included_record_ids?.length || 0} · Gross {money(prepared.gross_amount)} · Commission {money(prepared.commission_amount)} · COD {money(prepared.cod_deduction_amount)}</p> : <p>{chosen.length} selected · Gross {money(grossPaise / 100)} · Commission {money(commissionPaise / 100)}{role === "delivery" && <> · Outstanding COD {money(codPaise / 100)} (all current cash liabilities)</>}</p>}
            {!openPayout && <button className="settlement-button primary" type="button" disabled={Boolean(working) || !selected.bank?.payout_ready || payable <= 0} onClick={() => void preparePayout()}>{working === "prepare" ? "Preparing…" : `Prepare payout ${money(payable)}`}</button>}
            {prepared && <>
              <div className="settlement-notice info">Prepared payout {prepared.settlement_number} · Only these records will be settled.</div>
            <div className="verified-bank-payment-card">
              <div>
                <span>Verified identity</span>
                <strong>
                  {selected.bank?.verified_identity_name ||
                    selected.full_name ||
                    selected.payee_name}
                </strong>
              </div>
              <div>
                <span>Account holder</span>
                <strong>{prepared.payment_bank_holder_name || "—"}</strong>
              </div>
              <div>
                <span>Account number</span>
                <strong>{prepared.payment_bank_account_number || "—"}</strong>
              </div>
              <div>
                <span>IFSC</span>
                <strong>{prepared.payment_bank_ifsc || "—"}</strong>
              </div>
              <div>
                <span>Bank</span>
                <strong>{prepared.payment_bank_name || "—"}</strong>
              </div>
              <div>
                <span>Branch</span>
                <strong>{prepared.payment_bank_branch || "—"}</strong>
              </div>
            </div>

            {(!selected.bank?.payout_ready || selected.bank.account_number !== prepared.payment_bank_account_number || selected.bank.ifsc !== prepared.payment_bank_ifsc || selected.bank.holder_name !== prepared.payment_bank_holder_name) && (
              <div className="settlement-notice error">
                Bank details are not approved or changed since preparation. Do not transfer; reconcile the prepared payout.
              </div>
            )}

            <div className="settlement-form-grid payment-fields">
              <label className="settlement-field">
                <span>Payment method</span>
                <select
                  value={paymentMethod}
                  onChange={(event) =>
                    setPaymentMethod(
                      event.target.value as PaymentMethod,
                    )
                  }
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="neft">NEFT</option>
                  <option value="imps">IMPS</option>
                  <option value="rtgs">RTGS</option>
                  <option value="upi">UPI</option>
                </select>
              </label>

              <label className="settlement-field">
                <span>UTR / transaction reference</span>
                <input
                  value={paymentReference}
                  placeholder="Enter reference after payment"
                  onChange={(event) =>
                    setPaymentReference(event.target.value)
                  }
                />
              </label>

              <label className="settlement-field">
                <span>Payment note (optional)</span>
                <input
                  value={paymentNote}
                  placeholder="Example: September manual payout"
                  onChange={(event) =>
                    setPaymentNote(event.target.value)
                  }
                />
              </label>
            </div>

            <div className="manual-payment-confirmation"><div><span>Prepared transfer amount</span><strong>{money(prepared.net_amount)}</strong></div><div><span>Unselected records stay unpaid</span><strong>{Math.max(0, Number(selected.wallet?.record_count || 0) - Number(prepared.included_record_ids?.length || 0))} records</strong></div></div>

            <button
              type="button"
              className="settlement-button primary manual-pay-submit"
              disabled={
                Boolean(working) ||
                !selected.bank?.payout_ready ||
                selected.bank.account_number !== prepared.payment_bank_account_number || selected.bank.ifsc !== prepared.payment_bank_ifsc || selected.bank.holder_name !== prepared.payment_bank_holder_name ||
                prepared.net_amount <= 0 ||
                !paymentReference.trim()
              }
              onClick={() => void makePayment()}
            >
              {working === "pay"
                ? "Saving payment…"
                : `Mark Paid ${money(prepared.net_amount)}`}
            </button>

            <p className="manual-payment-warning">
              Only click <strong>Mark Paid</strong> after the money has actually
              been transferred. Mana Rover stores the account snapshot, payment
              method, reference, paid time and administrator audit details.
            </p>
            <button type="button" className="settlement-button secondary" disabled={Boolean(working)} onClick={() => void cancelPayout()}>Cancel prepared payout (no transfer made)</button>
            </>}
          </section>
        )}

        {lastPayment && (
          <section className="settlement-card custom-payment-success">
            <div className="custom-payment-success-head">
              <div>
                <span className="settlement-status paid">Paid</span>
                <h3>{lastPayment.settlement_number}</h3>
                <p>
                  {title(lastPayment.payment_method)} ·{" "}
                  {lastPayment.payment_reference}
                </p>
              </div>
              <strong className="custom-paid-amount">
                {money(lastPayment.net_amount)}
              </strong>
            </div>

            <div className="custom-payment-success-actions">
              <a
                className="settlement-button secondary"
                href={settlementInvoiceUrl(lastPayment.id)}
                target="_blank"
                rel="noreferrer"
                download
              >
                Download Invoice
              </a>
              <button
                className="settlement-button secondary"
                type="button"
                disabled={working === `email-${lastPayment.id}`}
                onClick={() => void resendEmail(lastPayment)}
              >
                {working === `email-${lastPayment.id}`
                  ? "Sending…"
                  : "Send / Re-send Email"}
              </button>
            </div>
          </section>
        )}

        <section className="settlement-card">
          <div className="settlement-section-heading">
            <div>
              <h2>Paid payment history</h2>
              <p>
                Audit trail with the bank-account snapshot used for each
                settlement.
              </p>
            </div>
            <span className="settlement-count-badge">
              {history.length} payment(s)
            </span>
          </div>

          <div className="settlement-table-wrap">
            <table className="settlement-table colorful payment-history-table">
              <thead>
                <tr>
                  <th>Paid</th>
                  <th>Payee</th>
                  <th>Bank account</th>
                  <th>Reference</th>
                  <th>Gross</th>
                  <th>Commission</th>
                  {role === "delivery" && <th>COD</th>}
                  <th>Net paid</th>
                  <th>Email</th>
                  <th>Invoice</th>
                </tr>
              </thead>

              <tbody>
                {history.map((settlement) => (
                  <tr key={settlement.id}>
                    <td>
                      <strong>{formatDate(settlement.paid_at)}</strong>
                      <small>{settlement.settlement_number}</small>
                    </td>
                    <td>
                      <strong>{settlement.payee_name}</strong>
                      <small>
                        {settlement.payment_verified_identity_name || ""}
                      </small>
                    </td>
                    <td>
                      <strong>
                        {settlement.payment_bank_holder_name || "—"}
                      </strong>
                      <small>
                        {settlement.payment_bank_account_masked || "—"}
                      </small>
                      <small>{settlement.payment_bank_ifsc || ""}</small>
                    </td>
                    <td>
                      <strong>{settlement.payment_reference || "—"}</strong>
                      <small>{title(settlement.payment_method)}</small>
                    </td>
                    <td>{money(settlement.gross_amount)}</td>
                    <td>{money(settlement.commission_amount)}</td>
                    {role === "delivery" && (
                      <td>{money(settlement.cod_deduction_amount)}</td>
                    )}
                    <td>
                      <strong>{money(settlement.net_amount)}</strong>
                    </td>
                    <td>
                      <span
                        className={`settlement-chip ${
                          settlement.email_status === "sent"
                            ? "green"
                            : "amber"
                        }`}
                      >
                        {title(settlement.email_status || "Not sent")}
                      </span>
                      <button
                        className="settlement-button mini secondary"
                        type="button"
                        disabled={
                          working === `email-${settlement.id}`
                        }
                        onClick={() => void resendEmail(settlement)}
                      >
                        {working === `email-${settlement.id}`
                          ? "Sending…"
                          : "Email"}
                      </button>
                    </td>
                    <td>
                      <a
                        className="settlement-button mini secondary"
                        href={settlementInvoiceUrl(settlement.id)}
                        target="_blank"
                        rel="noreferrer"
                        download
                      >
                        Download
                      </a>
                    </td>
                  </tr>
                ))}

                {!history.length && (
                  <tr>
                    <td
                      className="settlement-empty-cell"
                      colSpan={role === "delivery" ? 10 : 9}
                    >
                      No paid settlements yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="settlement-card company-note">
          <strong>Mana Rover Enterprices</strong>
          <p>Hyderabad - 500062 · For more info: manarover.com</p>
        </section>
      </div>
    </main>
  );
}

export function AdminSellerPaymentsPage() {
  return <ManualPaymentPage role="seller" />;
}

export function AdminDeliveryPaymentsPage() {
  return <ManualPaymentPage role="delivery" />;
}
