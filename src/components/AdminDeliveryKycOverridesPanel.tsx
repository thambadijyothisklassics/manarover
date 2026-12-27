import {useCallback, useEffect, useState, type FormEvent} from "react";
import {
  loadDeliveryAdminOverrides, saveDeliveryAdminOverride, revokeDeliveryAdminOverride,
  type DeliveryKycStep, type DeliveryKycMode, type DeliveryOverrideSummary,
} from "../services/adminDeliveryKycOverrides";

interface Fields {
  name: string; last4: string; dob: string; gender: string;
  holder_name: string; ifsc: string; bank_name: string; branch_name: string;
}
const empty: Fields = {name:"",last4:"",dob:"",gender:"",holder_name:"",ifsc:"",bank_name:"",branch_name:""};

export function AdminDeliveryKycOverridesPanel({deliveryId, approved, onSaved}: {deliveryId: string; approved: boolean; onSaved?: () => void}) {
  const [state, setState] = useState<DeliveryOverrideSummary | null>(null);
  const [step, setStep] = useState<DeliveryKycStep>("aadhaar");
  const [mode, setMode] = useState<DeliveryKycMode>("skip");
  const [fields, setFields] = useState<Fields>({...empty});
  const [reason, setReason] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const refresh = useCallback(async () => setState(await loadDeliveryAdminOverrides(deliveryId)), [deliveryId]);
  useEffect(() => {
    let active = true;
    loadDeliveryAdminOverrides(deliveryId).then((result) => {if (active) setState(result);})
      .catch((e) => {if (active) setError(e instanceof Error ? e.message : "Unable to load overrides.");});
    return () => {active = false;};
  }, [deliveryId]);
  const existing = state?.[step] || null;
  useEffect(() => {
    const row = state?.[step];
    setMode(row?.mode || "skip");
    setReason(row?.reason || "");
    const data = row?.data || {};
    setFields({...empty, ...Object.fromEntries(Object.keys(empty).map(key => [key, typeof data[key] === "string" ? data[key] : ""]))} as Fields);
  }, [state, step]);
  function changeStep(next: DeliveryKycStep) {
    setStep(next);
    setError(""); setNotice("");
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!state || !approved) return;
    setWorking(true); setError(""); setNotice("");
    try {
      const data = step === "aadhaar"
        ? {name:fields.name,last4:fields.last4,dob:fields.dob,gender:fields.gender,address:{}}
        : {holder_name:fields.holder_name,last4:fields.last4,ifsc:fields.ifsc,bank_name:fields.bank_name,branch_name:fields.branch_name};
      const result = await saveDeliveryAdminOverride(deliveryId, step, state.csrf_token || "", mode, reason, data);
      setState(result); setNotice("Administrator's onboarding decision saved.");
      await refresh();
      onSaved?.();
    } catch (e) {setError(e instanceof Error ? e.message : "Unable to save the decision.");}
    finally {setWorking(false);}
  }
  async function revoke() {
    if (!state || !existing || !approved) return;
    const why = window.prompt("Reason for restoring verification (at least 10 characters):");
    if (why === null) return;
    setWorking(true);setError("");setNotice("");
    try {
      const result = await revokeDeliveryAdminOverride(deliveryId, step, state.csrf_token || "", why);
      setState(result); setReason(""); setFields({...empty});
      setNotice("Override revoked. Delivery-person verification is required again.");
      await refresh();
      onSaved?.();
    } catch (e) {setError(e instanceof Error ? e.message : "Unable to revoke the decision.");}
    finally {setWorking(false);}
  }
  return (
    <section className="mr-admin-card mr-admin-stack" aria-label="Delivery-person KYC administration">
      <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
        <div>
          <span className="mr-admin-eyebrow">Admin only · onboarding control</span>
          <h2>Delivery Person — Aadhaar and Bank KYC Overrides</h2>
          <p>Waive each step or enter manually reviewed details. You may edit or revoke any previous decision. Only the delivery person selected on this page is affected.</p>
        </div>
      </div>

      <div className="mr-admin-actions">
        <span className="mr-admin-pill neutral">
          Aadhaar: {state?.aadhaar ? `Admin ${state.aadhaar.mode}` : "Normal verification"}
        </span>
        <span className="mr-admin-pill neutral">
          Bank: {state?.bank ? `Admin ${state.bank.mode}` : "Normal verification"}
        </span>
      </div>

      <p className="mr-admin-hint" style={{ margin: 0 }}>
        Manual reviews and waivers are <strong>not</strong> government Aadhaar authentication or verification of bank ownership. Payout account validation remains separate.
      </p>

      {error && <div className="mr-admin-alert danger" role="alert">{error}</div>}
      {notice && <div className="mr-admin-alert success" role="status">{notice}</div>}

      <form onSubmit={(e) => void submit(e)} className="mr-admin-form">
        <div className="mr-admin-actions">
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={step === "aadhaar"} onChange={() => changeStep("aadhaar")} />
            <span>Aadhaar KYC</span>
          </label>
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={step === "bank"} onChange={() => changeStep("bank")} />
            <span>Bank KYC</span>
          </label>
        </div>

        <div className="mr-admin-actions">
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={mode === "skip"} onChange={() => setMode("skip")} />
            <span>Skip verification</span>
          </label>
          <label className="mr-admin-checkbox-card">
            <input type="radio" checked={mode === "manual"} onChange={() => setMode("manual")} />
            <span>Manual review</span>
          </label>
        </div>

        {mode === "manual" && (
          <div className="mr-admin-form-grid">
            {(step === "aadhaar"
              ? [
                  { key: "name", title: "Name on Aadhaar" },
                  { key: "last4", title: "Aadhaar last 4 digits" },
                  { key: "dob", title: "Date of birth (optional)" },
                  { key: "gender", title: "Gender (optional)" },
                ]
              : [
                  { key: "holder_name", title: "Account holder name" },
                  { key: "last4", title: "Bank account last 4 digits" },
                  { key: "ifsc", title: "IFSC" },
                  { key: "bank_name", title: "Bank name (optional)" },
                  { key: "branch_name", title: "Branch (optional)" },
                ]
            ).map(({ key, title }) => (
              <div className="mr-admin-field" key={key}>
                <label>{title}</label>
                <input
                  className="mr-admin-input"
                  value={fields[key as keyof Fields]}
                  maxLength={key === "last4" ? 4 : key === "ifsc" ? 11 : 160}
                  required={["name", "holder_name", "last4", "ifsc"].includes(key)}
                  pattern={key === "last4" ? "[0-9]{4}" : undefined}
                  onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                />
              </div>
            ))}
          </div>
        )}

        <div className="mr-admin-field">
          <label>Reason for admin decision</label>
          <textarea
            className="mr-admin-textarea"
            rows={3}
            required
            minLength={10}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this step waived or manually reviewed?"
          />
        </div>

        <div className="mr-admin-actions">
          <button type="submit" className="mr-admin-btn primary" disabled={!approved || !state || working}>
            {working ? "Saving…" : existing ? "Update decision" : "Save decision"}
          </button>
          {existing && (
            <button className="mr-admin-btn danger" type="button" disabled={!approved || working} onClick={() => void revoke()}>
              Revoke decision
            </button>
          )}
        </div>
        {!approved && <small className="mr-admin-hint">Approve the delivery-person profile before changing KYC requirements.</small>}
      </form>
    </section>
  );
}
