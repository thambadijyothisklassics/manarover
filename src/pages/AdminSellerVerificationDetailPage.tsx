import { AdminSellerKycOverridesPanel } from "../components/AdminSellerKycOverridesPanel";
import { type FormEvent, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

import {
  getAdminSellerVerificationDetail,
  isAuthenticationError,
  isCsrfError,
  submitAdminBankDecision,
  submitAdminKycDecision,

  verificationArtifactUrl,
  type SellerVerificationUser,
  type VerificationState,
} from "../services/sellerVerificationApi";
import { ServiceLocationKycDisclosure } from "../components/ServiceLocationKycDisclosure";

function formatValue(value: unknown): string {
  const text = String(value ?? "").trim();
  return text || "—";
}

function formatAddress(address: Record<string, unknown>): string {
  return [
    address.co,
    address.house,
    address.street,
    address.lm,
    address.loc,
    address.vtc,
    address.dist,
    address.state,
    address.pc,
    address.country,
  ]
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .join(", ");
}

interface DecisionPanelProps {
  title: string;
  description: string;
  disabled: boolean;
  busy: boolean;
  onSubmit: (action: "approve" | "reject", reason: string) => Promise<void>;
}

function DecisionPanel({
  title,
  description,
  disabled,
  busy,
  onSubmit,
}: DecisionPanelProps) {
  const [action, setAction] = useState<"approve" | "reject">("approve");
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError("");

    if (action === "reject" && !reason.trim()) {
      setLocalError("A rejection reason is required.");
      return;
    }

    await onSubmit(action, reason.trim());
    setReason("");
  }

  return (
    <form className="mr-admin-card mr-admin-form" onSubmit={handleSubmit}>
      <div>
        <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{title}</h3>
        <p className="mr-admin-hint" style={{ margin: "4px 0 0" }}>{description}</p>
      </div>

      {localError && (
        <div className="mr-admin-alert danger" role="alert">
          {localError}
        </div>
      )}

      <div className="mr-admin-actions">
        <label className="mr-admin-checkbox-card">
          <input
            type="radio"
            name={`${title}-decision`}
            value="approve"
            checked={action === "approve"}
            onChange={() => setAction("approve")}
            disabled={disabled || busy}
          />
          <span>Approve</span>
        </label>
        <label className="mr-admin-checkbox-card">
          <input
            type="radio"
            name={`${title}-decision`}
            value="reject"
            checked={action === "reject"}
            onChange={() => setAction("reject")}
            disabled={disabled || busy}
          />
          <span>Reject</span>
        </label>
      </div>

      {action === "reject" && (
        <div className="mr-admin-field">
          <label>Rejection reason</label>
          <textarea
            className="mr-admin-textarea"
            rows={4}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain what the seller must correct…"
            disabled={disabled || busy}
            required
          />
        </div>
      )}

      <div>
        <button
          className={`mr-admin-btn ${action === "approve" ? "primary" : "danger"}`}
          type="submit"
          disabled={disabled || busy}
        >
          {busy ? "Saving…" : action === "approve" ? `Approve ${title}` : `Reject ${title}`}
        </button>
      </div>

      {disabled && (
        <small className="mr-admin-hint">This decision is unavailable in the current verification status.</small>
      )}
    </form>
  );
}

export function AdminSellerVerificationDetailPage() {
  const { sellerId = "" } = useParams();
  const navigate = useNavigate();
  const [seller, setSeller] = useState<SellerVerificationUser | null>(null);
  const [verification, setVerification] = useState<VerificationState | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<"kyc" | "bank" | "">("");

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function loadDetail() {
    if (!sellerId) {
      setError("Seller ID is missing.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const payload = await getAdminSellerVerificationDetail(sellerId);
      setSeller(payload.seller || null);
      setVerification(payload.verification || null);
      setCsrfToken(payload.csrf_token || "");

    } catch (requestError) {
      if (isAuthenticationError(requestError)) {
        navigate(
          `/react/login?next=${encodeURIComponent(
            `/admin/seller-verifications/${sellerId}`,
          )}`,
          { replace: true },
        );
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load seller verification.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDetail();
    // sellerId is the only route input; loadDetail intentionally stays local.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sellerId]);

  async function handleDecision(
    kind: "kyc" | "bank",
    action: "approve" | "reject",
    reason: string,
  ) {
    if (!sellerId || !csrfToken) {
      setError("Security token unavailable. Refresh the page and try again.");
      return;
    }

    setBusyAction(kind);
    setError("");
    setMessage("");

    try {
      const payload =
        kind === "kyc"
          ? await submitAdminKycDecision(
            sellerId,
            csrfToken,
            action,
            reason,
          )
          : await submitAdminBankDecision(
            sellerId,
            csrfToken,
            action,
            reason,
          );

      setSeller(payload.seller || seller);
      setVerification(payload.verification || verification);
      setCsrfToken(payload.csrf_token || csrfToken);
      setMessage(payload.message || "Verification decision saved.");
    } catch (requestError) {
      if (isCsrfError(requestError)) {
        window.location.reload();
        return;
      }

      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save verification decision.",
      );
    } finally {
      setBusyAction("");
    }
  }

  if (loading) {
    return (
      <div className="mr-admin-page">
        <div className="mr-admin-skeleton" aria-busy="true" />
      </div>
    );
  }

  if (error && !verification) {
    return (
      <div className="mr-admin-page">
        <section className="mr-admin-empty" role="alert">
          <h1>Seller verification unavailable</h1>
          <p>{error}</p>
          <Link className="mr-admin-btn secondary" to="/admin/seller-verifications">
            Back to Reviews
          </Link>
        </section>
      </div>
    );
  }

  if (!seller || !verification) return null;

  const identity = verification.kyc?.aadhaar_preview?.identity || {};
  const address = verification.kyc?.aadhaar_preview?.address || {};
  const artifactUrls = verification.artifact_urls || {};
  const statusTone = verification.status === "COMPLETED"
    ? "success"
    : ["KYC_SUBMITTED", "BANK_SUBMITTED"].includes(verification.status)
      ? "warning"
      : ["KYC_REJECTED", "BANK_REJECTED"].includes(verification.status)
        ? "danger"
        : "neutral";

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Administrator review</span>
          <h1>{seller.full_name || "Provider verification"}</h1>
          <p>Review identity, bank details and the complete onboarding history.</p>
        </div>
        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin/seller-verifications">
            Back to Reviews
          </Link>
        </div>
      </section>

      {message && <div className="mr-admin-alert success">{message}</div>}
      {error && <div className="mr-admin-alert danger">{error}</div>}

      <section className="mr-admin-profile-banner">
        <div>
          <span className="mr-admin-eyebrow">Service provider</span>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{seller.business_name || seller.full_name}</h2>
          <p className="mr-admin-hint" style={{ margin: "2px 0 0" }}>{seller.email} · {seller.phone || "No phone"}</p>
        </div>
        <span className={`mr-admin-pill ${statusTone}`}>
          {verification.status.replace(/_/g, " ")}
        </span>
      </section>

      <section className="mr-admin-card-grid">
        <article className="mr-admin-card mr-admin-stack">
          <div>
            <span className="mr-admin-eyebrow">Provider profile</span>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Account details</h2>
          </div>
          <dl className="mr-admin-kv">
            <div><dt>Name</dt><dd>{formatValue(seller.full_name)}</dd></div>
            <div><dt>Email</dt><dd>{formatValue(seller.email)}</dd></div>
            <div><dt>Phone</dt><dd>{formatValue(seller.phone)}</dd></div>
            <div><dt>Business</dt><dd>{formatValue(seller.business_name)}</dd></div>
            <div><dt>Category</dt><dd>{formatValue(seller.product_category)}</dd></div>
            <div><dt>Pickup address</dt><dd>{formatValue(seller.pickup_address)}</dd></div>
          </dl>
        </article>

        <article className="mr-admin-card mr-admin-stack">
          <div>
            <span className="mr-admin-eyebrow">Aadhaar KYC</span>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Identity record</h2>
          </div>
          <dl className="mr-admin-kv">
            <div><dt>KYC status</dt><dd>{formatValue(verification.kyc?.status).replace(/_/g, " ")}</dd></div>
            <div><dt>Name</dt><dd>{formatValue(identity.name)}</dd></div>
            <div><dt>Date of birth</dt><dd>{formatValue(identity.dob)}</dd></div>
            <div><dt>Gender</dt><dd>{formatValue(identity.gender)}</dd></div>
            <div><dt>Aadhaar</dt><dd>{formatValue(identity.uid_number || identity.uid_masked)}</dd></div>
            <div><dt>Address</dt><dd>{formatAddress(address as Record<string, unknown>) || "—"}</dd></div>
          </dl>
          <div className="mr-admin-actions">
            {artifactUrls.photo && (
              <a className="mr-admin-btn secondary sm" href={verificationArtifactUrl(artifactUrls.photo)} target="_blank" rel="noreferrer">
                Open Aadhaar Photo
              </a>
            )}
            {artifactUrls.xml && (
              <a className="mr-admin-btn secondary sm" href={verificationArtifactUrl(artifactUrls.xml)}>
                Download Protected XML
              </a>
            )}
          </div>
        </article>

        <article className="mr-admin-card mr-admin-stack">
          <div>
            <span className="mr-admin-eyebrow">Settlement account</span>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Bank record</h2>
          </div>
          <dl className="mr-admin-kv">
            <div><dt>Bank status</dt><dd>{formatValue(verification.bank?.status).replace(/_/g, " ")}</dd></div>
            <div><dt>Account holder</dt><dd>{formatValue(verification.bank?.holder_name)}</dd></div>
            <div><dt>Account number</dt><dd>{formatValue(verification.bank?.account_number || verification.bank?.account_number_masked)}</dd></div>
            <div><dt>IFSC</dt><dd>{formatValue(verification.bank?.ifsc)}</dd></div>
            <div><dt>Bank</dt><dd>{formatValue(verification.bank?.bank_name)}</dd></div>
            <div><dt>Branch</dt><dd>{formatValue(verification.bank?.branch_name)}</dd></div>
            <div><dt>IMPS reference</dt><dd>{formatValue(verification.bank?.imps_reference)}</dd></div>
          </dl>
        </article>
      </section>

      <ServiceLocationKycDisclosure providerId={sellerId} csrf={csrfToken} />

      <AdminSellerKycOverridesPanel key={sellerId} sellerId={sellerId} approved={seller.status === "approved"} />

      <section className="mr-admin-split even">
        <DecisionPanel
          title="KYC"
          description="Approve the submitted Aadhaar KYC or reject it with a correction reason."
          disabled={verification.status !== "KYC_SUBMITTED"}
          busy={busyAction === "kyc"}
          onSubmit={(action, reason) => handleDecision("kyc", action, reason)}
        />
        <DecisionPanel
          title="Bank"
          description="Approve the submitted settlement account or return it to the seller."
          disabled={verification.status !== "BANK_SUBMITTED"}
          busy={busyAction === "bank"}
          onSubmit={(action, reason) => handleDecision("bank", action, reason)}
        />
      </section>

      <section className="mr-admin-card mr-admin-stack">
        <div>
          <span className="mr-admin-eyebrow">Audit trail</span>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Verification history</h2>
        </div>
        <div className="mr-admin-list-rows">
          {[...(verification.history || [])].reverse().map((entry, index) => (
            <article className="mr-admin-list-row" key={`${entry.at || "entry"}-${index}`}>
              <div>
                <h3>{formatValue(entry.status).replace(/_/g, " ")}</h3>
                <p>{formatValue(entry.note)}</p>
              </div>
              <time className="mr-admin-hint">{entry.at ? new Date(entry.at).toLocaleString() : ""}</time>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
