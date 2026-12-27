import {
  type FormEvent,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  Link,
  useParams,
} from "react-router-dom";

import {
  deliveryArtifactUrl,
  isAuthenticationError,
  isCsrfError,
  loadAdminDeliveryVerification,
  submitAdminDeliveryBankDecision,
  submitAdminDeliveryKycDecision,
  type AdminDeliveryVerificationDetailResponse,
  verificationErrorMessage,
} from "../services/deliveryVerificationApi";
import {AdminDeliveryKycOverridesPanel} from "../components/AdminDeliveryKycOverridesPanel";

function label(value: unknown): string {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) =>
      character.toUpperCase(),
    );
}

function valueOrDash(value: unknown): string {
  const text = String(value || "").trim();
  return text || "—";
}

function addressText(
  address: Record<string, unknown>,
): string {
  return [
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
    .map((value) => String(value || "").trim())
    .filter(Boolean)
    .join(", ") || "—";
}

async function copyText(value: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(value);
    return;
  }

  const field = document.createElement("textarea");
  field.value = value;
  field.readOnly = true;
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  const copied = document.execCommand("copy");
  field.remove();

  if (!copied) {
    throw new Error("Copy failed");
  }
}

interface DecisionFormProps {
  title: string;
  approveLabel: string;
  rejectLabel: string;
  working: boolean;
  onDecision: (
    action: "approve" | "reject",
    reason: string,
  ) => Promise<void>;
}

function DecisionForm({
  title,
  approveLabel,
  rejectLabel,
  working,
  onDecision,
}: DecisionFormProps) {
  const [reason, setReason] = useState("");

  async function submit(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const submitter =
      (event.nativeEvent as SubmitEvent)
        .submitter as HTMLButtonElement | null;
    const action =
      submitter?.value === "reject"
        ? "reject"
        : "approve";

    if (action === "reject" && !reason.trim()) {
      return;
    }

    await onDecision(action, reason.trim());

    if (action === "approve") {
      setReason("");
    }
  }

  return (
    <form className="mr-admin-card mr-admin-form" onSubmit={submit}>
      <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{title}</h3>

      <div className="mr-admin-field">
        <label>Rejection reason</label>
        <textarea
          className="mr-admin-textarea"
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Required only when rejecting"
        />
      </div>

      <div className="mr-admin-actions">
        <button className="mr-admin-btn success sm" type="submit" value="approve" disabled={working}>
          {approveLabel}
        </button>
        <button className="mr-admin-btn danger sm" type="submit" value="reject" disabled={working || !reason.trim()}>
          {rejectLabel}
        </button>
      </div>
    </form>
  );
}

export function AdminDeliveryVerificationDetailPage() {
  const { deliveryId = "" } = useParams();

  const [data, setData] =
    useState<AdminDeliveryVerificationDetailResponse | null>(
      null,
    );
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [notice, setNotice] = useState("");
  const [copyStatus, setCopyStatus] =
    useState<Record<string, string>>({});

  async function load() {
    setLoading(true);

    try {
      setData(
        await loadAdminDeliveryVerification(
          deliveryId,
        ),
      );
    } catch (requestError) {
      if (isAuthenticationError(requestError)) {
        window.location.assign(
          `/react/login?next=${encodeURIComponent(
            `/admin/delivery-verifications/${deliveryId}`,
          )}`,
        );
        return;
      }

      setNotice(
        verificationErrorMessage(
          requestError,
          "Unable to load the delivery verification record.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deliveryId]);

  const detail = useMemo(() => {
    const verification = data?.verification;
    const kyc = verification?.kyc || {};
    const bank = verification?.bank || {};
    const review = verification?.admin_review || {};
    const preview = kyc.aadhaar_preview || {};
    const identity = preview.identity || {};
    const address = preview.address || {};

    return {
      verification,
      kyc,
      bank,
      review,
      identity,
      address,
    };
  }, [data]);

  async function copy(
    key: string,
    value: string,
  ) {
    try {
      await copyText(value);
      setCopyStatus((current) => ({
        ...current,
        [key]: "Copied successfully.",
      }));

      window.setTimeout(() => {
        setCopyStatus((current) => ({
          ...current,
          [key]: "",
        }));
      }, 1800);
    } catch {
      setCopyStatus((current) => ({
        ...current,
        [key]:
          "Unable to copy. Select the value manually.",
      }));
    }
  }

  async function decideKyc(
    action: "approve" | "reject",
    reason: string,
  ) {
    if (!data?.csrf_token) return;

    setWorking("kyc");
    setNotice("");

    try {
      const response =
        await submitAdminDeliveryKycDecision(
          deliveryId,
          data.csrf_token,
          {
            action,
            reason,
          },
        );

      setNotice(
        response.message ||
        "KYC decision saved.",
      );
      await load();
    } catch (requestError) {
      if (isCsrfError(requestError)) {
        window.location.reload();
        return;
      }

      setNotice(
        verificationErrorMessage(
          requestError,
          "Unable to save the KYC decision.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  async function decideBank(
    action: "approve" | "reject",
    reason: string,
  ) {
    if (!data?.csrf_token) return;

    setWorking("bank");
    setNotice("");

    try {
      const response =
        await submitAdminDeliveryBankDecision(
          deliveryId,
          data.csrf_token,
          {
            action,
            reason,
          },
        );

      setNotice(
        response.message ||
        "Bank decision saved.",
      );
      await load();
    } catch (requestError) {
      if (isCsrfError(requestError)) {
        window.location.reload();
        return;
      }

      setNotice(
        verificationErrorMessage(
          requestError,
          "Unable to save the bank decision.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  if (loading || !data?.delivery_user || !detail.verification) {
    return (
      <div className="mr-admin-page">
        <div className="mr-admin-skeleton" />
      </div>
    );
  }

  const user = data.delivery_user;
  const verification = detail.verification;
  const identity = detail.identity;
  const bank = detail.bank;
  const kyc = detail.kyc;
  const review = detail.review;
  const uid = String(identity.uid_number || identity.uid_masked || "");
  const maskedBank = String(bank.account_number_masked || "");

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Delivery verification review</span>
          <h1>{user.full_name || "Delivery Person"}</h1>
          <p>{user.email} · {user.phone}</p>
        </div>
        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin/delivery-verifications">
            Back to Review Queue
          </Link>
        </div>
      </section>

      {notice && <div className="mr-admin-alert warning">{notice}</div>}

      {["KYC_SUBMITTED", "BANK_SUBMITTED"].includes(verification.status) && (
        <div className="mr-admin-alert warning">
          This delivery person has a submission waiting for administrator review.
        </div>
      )}

      {verification.status === "COMPLETED" && (
        <div className="mr-admin-alert success">
          Aadhaar and bank verification are completed.
        </div>
      )}

      {["KYC_REJECTED", "BANK_REJECTED"].includes(verification.status) && (
        <div className="mr-admin-alert danger">
          The latest submission was rejected and can be resubmitted.
        </div>
      )}

      <AdminDeliveryKycOverridesPanel deliveryId={deliveryId} approved={String(user.status || "").toLowerCase() === "approved"} onSaved={() => void load()} />

      <div className="mr-admin-split even">
        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Delivery Profile</h2>
          <dl className="mr-admin-kv">
            <div><dt>Full name</dt><dd>{valueOrDash(user.full_name)}</dd></div>
            <div><dt>Email</dt><dd>{valueOrDash(user.email)}</dd></div>
            <div><dt>Phone</dt><dd>{valueOrDash(user.phone)}</dd></div>
            <div><dt>Vehicle type</dt><dd>{valueOrDash(user.vehicle_type)}</dd></div>
            <div><dt>Vehicle number</dt><dd>{valueOrDash(user.vehicle_number)}</dd></div>
            <div><dt>Licence number</dt><dd>{valueOrDash(user.license_number)}</dd></div>
            <div><dt>Service area</dt><dd>{valueOrDash(user.service_area)}</dd></div>
            <div><dt>Account status</dt><dd>{label(user.status)}</dd></div>
            <div><dt>Verification status</dt><dd>{label(verification.status)}</dd></div>
          </dl>
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Aadhaar KYC Review</h2>
          <dl className="mr-admin-kv">
            <div><dt>KYC status</dt><dd>{label(kyc.status)}</dd></div>
            <div><dt>Aadhaar name</dt><dd>{valueOrDash(identity.name)}</dd></div>
            <div>
              <dt>Aadhaar number</dt>
              <dd>
                {uid ? (
                  <div className="mr-admin-actions" style={{ gap: 6 }}>
                    <span>{uid}</span>
                    <button className="mr-admin-btn secondary sm" type="button" onClick={() => void copy("aadhaar", uid)}>
                      {copyStatus.aadhaar || "Copy"}
                    </button>
                  </div>
                ) : "—"}
              </dd>
            </div>
            <div><dt>Date of birth</dt><dd>{valueOrDash(identity.dob)}</dd></div>
            <div><dt>Gender</dt><dd>{valueOrDash(identity.gender)}</dd></div>
            <div><dt>Address</dt><dd>{addressText(detail.address as Record<string, unknown>)}</dd></div>
            <div><dt>Submitted at</dt><dd>{valueOrDash(kyc.submitted_at)}</dd></div>
            <div><dt>XML filename</dt><dd>{valueOrDash(kyc.xml_file)}</dd></div>
          </dl>

          {kyc.has_photo_artifact && (
            <img
              src={deliveryArtifactUrl(deliveryId, "photo")}
              alt="Delivery-person Aadhaar"
              style={{ maxWidth: 160, borderRadius: 10, border: "1px solid var(--mr-border)" }}
            />
          )}

          <div className="mr-admin-actions">
            {kyc.has_xml_artifact && (
              <a className="mr-admin-btn secondary sm" href={deliveryArtifactUrl(deliveryId, "xml")}>
                Download Aadhaar XML
              </a>
            )}
            {kyc.has_photo_artifact && (
              <a className="mr-admin-btn secondary sm" href={deliveryArtifactUrl(deliveryId, "photo")} target="_blank" rel="noreferrer">
                Open Aadhaar Photo
              </a>
            )}
          </div>

          {review.kyc_rejection_reason && (
            <div className="mr-admin-alert danger">Previous rejection reason: {review.kyc_rejection_reason}</div>
          )}

          {data.capabilities?.can_review_kyc && (
            <DecisionForm
              title="KYC Decision"
              approveLabel="Approve Aadhaar KYC"
              rejectLabel="Reject Aadhaar KYC"
              working={working === "kyc"}
              onDecision={decideKyc}
            />
          )}
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Bank Verification Review</h2>
          <dl className="mr-admin-kv">
            <div><dt>Bank status</dt><dd>{label(bank.status)}</dd></div>
            <div>
              <dt>Account number</dt>
              <dd>
                {maskedBank ? (
                  <div className="mr-admin-actions" style={{ gap: 6 }}>
                    <span>{maskedBank}</span>
                    <button className="mr-admin-btn secondary sm" type="button" onClick={() => void copy("bank", maskedBank)}>
                      {copyStatus.bank || "Copy"}
                    </button>
                  </div>
                ) : "—"}
              </dd>
            </div>
            <div><dt>IFSC</dt><dd>{valueOrDash(bank.ifsc)}</dd></div>
            <div><dt>Verified holder</dt><dd>{valueOrDash(bank.holder_name)}</dd></div>
            <div><dt>Bank</dt><dd>{valueOrDash(bank.bank_name)}</dd></div>
            <div><dt>Branch</dt><dd>{valueOrDash(bank.branch_name)}</dd></div>
            <div><dt>IMPS reference</dt><dd>{valueOrDash(bank.imps_reference)}</dd></div>
            <div><dt>Surepass verified at</dt><dd>{valueOrDash(bank.verified_at)}</dd></div>
            <div><dt>Submitted at</dt><dd>{valueOrDash(bank.submitted_at)}</dd></div>
          </dl>

          {review.bank_rejection_reason && (
            <div className="mr-admin-alert danger">Previous rejection reason: {review.bank_rejection_reason}</div>
          )}

          {data.capabilities?.can_review_bank && (
            <DecisionForm
              title="Bank Decision"
              approveLabel="Approve Bank Details"
              rejectLabel="Reject Bank Details"
              working={working === "bank"}
              onDecision={decideBank}
            />
          )}
        </section>

        <section className="mr-admin-card mr-admin-stack">
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Admin Review Information</h2>
          <dl className="mr-admin-kv">
            <div><dt>KYC reviewed at</dt><dd>{valueOrDash(review.kyc_reviewed_at)}</dd></div>
            <div><dt>KYC reviewer ID</dt><dd>{valueOrDash(review.kyc_reviewed_by)}</dd></div>
            <div><dt>Bank reviewed at</dt><dd>{valueOrDash(review.bank_reviewed_at)}</dd></div>
            <div><dt>Bank reviewer ID</dt><dd>{valueOrDash(review.bank_reviewed_by)}</dd></div>
          </dl>
        </section>
      </div>

      <section className="mr-admin-card mr-admin-stack">
        <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Verification History</h2>
        <div className="mr-admin-list-rows">
          {[...(verification.history || [])].reverse().map((entry, index) => (
            <article className="mr-admin-list-row" key={`${entry.status}-${entry.at}-${index}`}>
              <div>
                <h3>{label(entry.status)}</h3>
                <p>{entry.note}</p>
              </div>
              <small className="mr-admin-hint">{entry.at}</small>
            </article>
          ))}
        </div>
        {!verification.history?.length && <p className="mr-admin-hint">No verification history is available.</p>}
      </section>
    </div>
  );
}
