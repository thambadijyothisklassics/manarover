import { useCallback, useEffect, useState, type FormEvent } from "react";
import { loadAdminKycOverrides, saveAdminKycOverride, revokeAdminKycOverride, type KycStep, type KycMode, type KycOverrideSummary } from "../services/adminSellerKycOverrides";

const empty = { name: "", last4: "", dob: "", gender: "", holder_name: "", ifsc: "", bank_name: "", branch_name: "" };

export function AdminSellerKycOverridesPanel({ sellerId, approved }: { sellerId: string; approved: boolean }) {
  const [summary, setSummary] = useState<KycOverrideSummary | null>(null);
  const [step, setStep] = useState<KycStep>("aadhaar");
  const [mode, setMode] = useState<KycMode>("skip");
  const [reason, setReason] = useState("");
  const [fields, setFields] = useState({ ...empty });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => {
    setSummary(await loadAdminKycOverrides(sellerId));
  }, [sellerId]);
  useEffect(() => {
    let live = true;
    loadAdminKycOverrides(sellerId)
      .then((x) => {
        if (live) setSummary(x);
      })
      .catch((e) => {
        if (live) setError(String(e.message || e));
      });
    return () => {
      live = false;
    };
  }, [sellerId]);
  const existing = summary?.[step] || null;
  function selectStep(next: KycStep) {
    setStep(next);
    setMode(summary?.[next]?.mode || "skip");
    setReason(summary?.[next]?.reason || "");
    const d = summary?.[next]?.data || {};
    setFields({ ...empty, ...d });
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!approved || !summary) return;
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const data =
        step === "aadhaar"
          ? { name: fields.name, last4: fields.last4, dob: fields.dob, gender: fields.gender, address: {} }
          : { holder_name: fields.holder_name, last4: fields.last4, ifsc: fields.ifsc, bank_name: fields.bank_name, branch_name: fields.branch_name };
      const x = await saveAdminKycOverride(sellerId, step, summary.csrf_token || "", mode, reason, data);
      setSummary(x);
      setNotice(`${step === "aadhaar" ? "Aadhaar" : "Bank"} admin resolution saved.`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  async function revoke() {
    if (!summary || !existing || !approved) return;
    const why = window.prompt("Reason for restoring seller verification (at least 10 characters):");
    if (why === null) return;
    setBusy(true);
    setError("");
    try {
      const x = await revokeAdminKycOverride(sellerId, step, summary.csrf_token || "", why);
      setSummary(x);
      setNotice("Override revoked; seller verification re-enabled.");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to revoke.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mr-admin-card mr-admin-stack">
      <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
        <div>
          <span className="mr-admin-eyebrow">Admin-only onboarding controls</span>
          <h2>Aadhaar and bank verification overrides</h2>
          <p>
            Manage each step independently. Waive or manually record an administrative review; both prevent repeated seller verification. These decisions are not government identity authentication or bank ownership verification for payouts.
          </p>
        </div>
      </div>

      {summary && (
        <div className="mr-admin-actions">
          <span className="mr-admin-pill neutral">Aadhaar: {summary.aadhaar?.mode || "Seller verification required"}</span>
          <span className="mr-admin-pill neutral">Bank: {summary.bank?.mode || "Seller verification required"}</span>
        </div>
      )}

      {error && <div className="mr-admin-alert danger" role="alert">{error}</div>}
      {notice && <div className="mr-admin-alert success" role="status">{notice}</div>}

      <form onSubmit={save} className="mr-admin-form">
        <div className="mr-admin-actions">
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={step === "aadhaar"} onChange={() => selectStep("aadhaar")} />
            <span>Aadhaar KYC</span>
          </label>
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={step === "bank"} onChange={() => selectStep("bank")} />
            <span>Bank KYC</span>
          </label>
        </div>

        <div className="mr-admin-actions">
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={mode === "skip"} onChange={() => setMode("skip")} />
            <span>Skip seller verification</span>
          </label>
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} />
            <span>Enter manually reviewed details</span>
          </label>
        </div>

        {mode === "manual" && (
          <div className="mr-admin-form-grid">
            {(step === "aadhaar"
              ? [
                  { key: "name", label: "Holder name" },
                  { key: "last4", label: "Aadhaar last 4 digits" },
                  { key: "dob", label: "DOB (optional)" },
                  { key: "gender", label: "Gender (optional)" },
                ]
              : [
                  { key: "holder_name", label: "Account holder name" },
                  { key: "last4", label: "Account last 4 digits" },
                  { key: "ifsc", label: "IFSC" },
                  { key: "bank_name", label: "Bank name (optional)" },
                  { key: "branch_name", label: "Branch (optional)" },
                ]
            ).map((x) => (
              <div className="mr-admin-field" key={x.key}>
                <label>{x.label}</label>
                <input
                  className="mr-admin-input"
                  value={fields[x.key as keyof typeof fields]}
                  required={["name", "holder_name", "last4", "ifsc"].includes(x.key)}
                  maxLength={x.key === "last4" ? 4 : 160}
                  pattern={x.key === "last4" ? "[0-9]{4}" : undefined}
                  onChange={(e) => setFields((v) => ({ ...v, [x.key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
        )}

        <div className="mr-admin-field">
          <label>Administrator reason (required)</label>
          <textarea
            className="mr-admin-textarea"
            required
            minLength={10}
            maxLength={500}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Document why this step is waived or manually reviewed"
          />
        </div>

        <div className="mr-admin-actions">
          <button className="mr-admin-btn primary" disabled={busy || !approved || !summary} type="submit">
            {busy ? "Saving…" : existing ? "Update admin decision" : "Save admin decision"}
          </button>
          {existing && (
            <button type="button" className="mr-admin-btn danger" disabled={busy || !approved} onClick={() => void revoke()}>
              Revoke decision
            </button>
          )}
        </div>
        {!approved && <small className="mr-admin-hint">Approve the seller account before changing KYC requirements.</small>}
      </form>
    </section>
  );
}
