import { useRef, useState, type CSSProperties } from "react";
import { referralCodeForRegistration } from "../services/associateApi";

const BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const normalize = (value: string) => value.trim().toUpperCase();

export function useRegistrationReferral(csrfToken: string, prefill = true) {
  const [code, setCode] = useState(() => prefill ? normalize(new URLSearchParams(window.location.search).get("ref") || referralCodeForRegistration()) : "");
  const [verifiedCode, setVerifiedCode] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);
  const verified = Boolean(code && verifiedCode === code);
  function change(value: string) {
    sequence.current += 1;
    setCode(normalize(value)); setVerifiedCode(""); setMessage(""); setBusy(false);
  }
  async function verify() {
    const candidate = normalize(code);
    if (!/^MR[A-F0-9]{14}$/.test(candidate)) { setMessage("Enter the complete referral code beginning with MR."); return; }
    if (!csrfToken) { setMessage("Registration is still loading. Please try again."); return; }
    const id = ++sequence.current;
    setVerifiedCode(""); setMessage(""); setBusy(true);
    try {
      const response = await fetch(`${BASE}/react/api/associate/verify-referral`, {
        method: "POST", credentials: "include", cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
        body: JSON.stringify({ referral_code: candidate, csrf_token: csrfToken }),
      });
      const data = await response.json().catch(() => ({}));
      if (id !== sequence.current) return;
      if (!response.ok || data.valid !== true || data.success !== true) throw new Error(data.message || `Unable to verify referral (${response.status}).`);
      setVerifiedCode(candidate); setMessage("Referral code verified successfully.");
    } catch (error) {
      if (id === sequence.current) setMessage(error instanceof Error ? error.message : "Unable to verify referral code.");
    } finally { if (id === sequence.current) setBusy(false); }
  }
  return { code, verified, busy, message, change, verify, canSubmit: !code || (verified && !busy) };
}

type Referral = ReturnType<typeof useRegistrationReferral>;
const buttonStyle: CSSProperties = { minHeight: 42, padding: "0 14px", border: "1px solid #cf293d", borderRadius: 10, background: "#cf293d", color: "#ffffff", fontWeight: 600, fontSize: "0.875rem", cursor: "pointer", whiteSpace: "nowrap" };
const minimalButtonStyle: CSSProperties = { minHeight: 42, padding: "0 14px", border: "1px solid #202127", borderRadius: 10, background: "#202127", color: "#ffffff", fontWeight: 500, fontSize: "0.875rem", cursor: "pointer", whiteSpace: "nowrap" };

export function RegistrationReferralField({
  referral,
  disabled = false,
  variant = "default",
}: {
  referral: Referral;
  disabled?: boolean;
  variant?: "default" | "minimal";
}) {
  const isMinimal = variant === "minimal";

  if (isMinimal) {
    return (
      <div style={{ gridColumn: "1 / -1", width: "100%", boxSizing: "border-box", background: "#F3F3F5", color: "#202127", border: "1px solid #E5E7EB", borderRadius: 12, padding: "10px 12px", display: "grid", gap: 6 }}>
        <label htmlFor="mr-reg-referral" style={{ display: "block", fontSize: "0.8125rem", fontWeight: 500, color: "#202127" }}>
          Referral Code <span style={{ fontWeight: 400, color: "#60616A" }}>(optional)</span>
        </label>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <input
            id="mr-reg-referral"
            aria-label="Referral code"
            value={referral.code}
            onChange={(event) => referral.change(event.target.value)}
            maxLength={16}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            disabled={disabled}
            placeholder="Enter referral code"
            style={{ flex: "1 1 160px", minWidth: 0, boxSizing: "border-box", height: 40, border: "1px solid #E5E7EB", borderRadius: 10, padding: "0 12px", background: "#FFFFFF", color: "#202127", fontSize: "0.875rem", textTransform: "uppercase" }}
          />
          <button
            type="button"
            style={{ ...minimalButtonStyle, minHeight: 40, padding: "0 14px", opacity: disabled || referral.busy || !referral.code ? 0.55 : 1 }}
            disabled={disabled || referral.busy || !referral.code}
            onClick={() => void referral.verify()}
          >
            {referral.busy ? "Verifying..." : referral.verified ? "Verified ✓" : "Verify"}
          </button>
          {referral.code && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => referral.change("")}
              style={{ ...minimalButtonStyle, minHeight: 40, padding: "0 12px", background: "#FFFFFF", color: "#202127", borderColor: "#E5E7EB" }}
            >
              Clear
            </button>
          )}
        </div>
        {(referral.message || referral.verified) && (
          <small role="status" aria-live="polite" style={{ color: referral.verified ? "#166534" : "#CF293D", fontSize: "0.78125rem" }}>
            {referral.message}
          </small>
        )}
      </div>
    );
  }

  return (
    <div style={{ gridColumn: "1 / -1", width: "100%", boxSizing: "border-box", background: "#F3F3F5", color: "#111318", border: "1px solid #E5E7EB", borderRadius: 12, padding: 14, display: "grid", gap: 8 }}>
      <label style={{ display: "block", fontSize: "0.875rem", fontWeight: 500, color: "#111318" }}>
        Referral code <span style={{ fontWeight: 400, color: "#60616A" }}>(optional)</span>
        <input aria-label="Referral code" value={referral.code} onChange={event => referral.change(event.target.value)} maxLength={16} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={disabled} placeholder="Enter referral code" style={{ display: "block", width: "100%", minWidth: 0, boxSizing: "border-box", marginTop: 8, minHeight: 44, border: "1px solid #E5E7EB", borderRadius: 10, background: "#FFFFFF", color: "#111318", padding: "9px 12px", textTransform: "uppercase" }} />
      </label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <button type="button" style={{ ...buttonStyle, opacity: disabled || referral.busy || !referral.code ? 0.55 : 1 }} disabled={disabled || referral.busy || !referral.code} onClick={() => void referral.verify()}>{referral.busy ? "Verifying…" : referral.verified ? "Verified ✓" : "Verify code"}</button>
        {referral.code && <button type="button" disabled={disabled} onClick={() => referral.change("")} style={{ ...buttonStyle, background: "#FFFFFF", color: "#111318", borderColor: "#E5E7EB" }}>Remove code</button>}
      </div>
      <small role="status" aria-live="polite" style={{ color: referral.verified ? "#067647" : referral.message ? "#CF293D" : "#60616A", fontSize: "0.8125rem" }}>{referral.message || "Have a referral code? Verify it before continuing, or leave it blank."}</small>
    </div>
  );
}
