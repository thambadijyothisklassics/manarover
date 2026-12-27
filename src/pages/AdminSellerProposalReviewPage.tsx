import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { adminDraftApi, proposalMediaLink } from "../services/sellerCatalogApprovalsApi";

const categoryKeys = [
  "name",
  "slug",
  "description",
  "product_type",
  "delivery_time_slot",
  "delivery_type",
  "catalogue_channel",
  "serial_number",
  "sort_order",
  "product_options",
  "default_parcel_size",
  "category_delivery_fee",
  "bonus_eligible",
  "bonus_commission_percent",
  "bonus_fixed_rupees",
  "cp_points",
];
const productKeys = [
  "name",
  "description",
  "price",
  "compare_price",
  "stock_quantity",
  "delivery_days",
  "quick_delivery_minutes",
  "delivery_extra_fee",
  "delivery_size",
  "delivery_fee_mode",
  "brand",
  "group_name",
  "highlights",
  "specifications",
  "warranty",
  "return_days",
  "sort_order",
  "size",
  "unit_label",
  "is_featured",
  "bonus_eligible",
  "bonus_commission_percent",
  "bonus_fixed_rupees",
  "cp_points",
];
const numbers = new Set([
  "serial_number",
  "sort_order",
  "category_delivery_fee",
  "price",
  "compare_price",
  "stock_quantity",
  "delivery_days",
  "quick_delivery_minutes",
  "delivery_extra_fee",
  "return_days",
  "bonus_commission_percent",
  "bonus_fixed_rupees",
  "cp_points",
]);
const multiline = new Set(["description", "highlights", "specifications", "warranty"]);
const options: Record<string, string[]> = {
  delivery_time_slot: ["morning", "evening", "both"],
  delivery_type: ["instant_delivery", "one_day_delivery"],
  catalogue_channel: ["standard", "farmer"],
  default_parcel_size: ["small", "medium", "large"],
  delivery_size: ["small", "medium", "large"],
  delivery_fee_mode: ["inherit", "override"],
};
const label = (key: string) =>
  key.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const text = (value: unknown) =>
  value == null ? "" : Array.isArray(value) ? value.join(", ") : String(value);

export function AdminSellerProposalReviewPage() {
  const { proposalId = "" } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] =
    useState<Awaited<ReturnType<typeof adminDraftApi.proposal>> | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [upload, setUpload] = useState<File[]>([]);
  const [keepExisting, setKeepExisting] = useState<string[]>([]);
  const [removeImage, setRemoveImage] = useState(false);
  const [cover, setCover] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await adminDraftApi.proposal(proposalId);
      setDetail(response);
      setForm({ ...response.proposal.data });
      const priorMedia = Array.isArray(response.published?.media)
        ? (response.published.media as Array<{ url: string }>)
        : [];
      setKeepExisting(
        Array.isArray(response.proposal.keep_media)
          ? response.proposal.keep_media
          : priorMedia.map((m) => m.url),
      );
      setRemoveImage(Boolean(response.proposal.remove_image));
      setCover(response.proposal.media_cover_url || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load request");
    }
  }, [proposalId]);

  useEffect(() => {
    void load();
  }, [load]);

  const proposal = detail?.proposal;
  const keys = useMemo(
    () => (proposal?.kind === "category" ? categoryKeys : productKeys),
    [proposal?.kind],
  );
  const back = `/admin/seller-catalog-approvals/sellers/${encodeURIComponent(
    proposal?.seller_id || "",
  )}`;

  function change(key: string, value: string | boolean) {
    let parsed: unknown = value;
    if (key === "product_options")
      parsed = String(value)
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean);
    else if (typeof value === "string" && numbers.has(key))
      parsed = value === "" ? null : Number(value);
    setForm((cur) => ({ ...cur, [key]: parsed }));
  }

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!detail || !proposal || busy || proposal.status !== "pending") return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminDraftApi.editProposal(
        proposal.id,
        form,
        detail.csrf_token,
        proposal.operation === "update"
          ? {
              ...(proposal.kind === "item"
                ? { keep_media: keepExisting, media_cover_url: cover }
                : { remove_image: removeImage }),
            }
          : undefined,
      );
      await load();
      setNotice("Admin edits saved to pending request. Not published yet.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update proposal");
    } finally {
      setBusy(false);
    }
  }

  async function review(decision: "approve" | "reject") {
    if (!detail || !proposal || busy || proposal.status !== "pending") return;
    const reason =
      decision === "reject"
        ? (window.prompt("Reason for rejection (required):") || "").trim()
        : "";
    if (decision === "reject" && reason.length < 3) return;
    if (
      decision === "approve" &&
      !window.confirm(
        "Approve and publish this seller request? Save any admin field edits first. Shared items affect the common product catalogue.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await adminDraftApi.review(proposal.id, decision, reason, detail.csrf_token);
      navigate(back, {
        state: { message: decision === "approve" ? "Published" : "Rejected" },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to review");
    } finally {
      setBusy(false);
    }
  }

  async function addMedia() {
    if (!detail || !proposal || !upload.length || busy) return;
    setBusy(true);
    setError("");
    try {
      await adminDraftApi.uploadMedia(proposal.id, upload, detail.csrf_token);
      setUpload([]);
      await load();
      setNotice("Files attached to pending proposal.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to upload files");
    } finally {
      setBusy(false);
    }
  }

  async function removeMedia(url: string) {
    if (!detail || !proposal || busy) return;
    const id = url.split("/").pop() || "";
    if (
      !id ||
      !window.confirm("Remove this staged OneDrive file from the pending request?")
    )
      return;
    setBusy(true);
    setError("");
    try {
      await adminDraftApi.removeMedia(proposal.id, id, detail.csrf_token);
      await load();
      setNotice("Pending media removed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to remove media");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Full Proposal Inspection</span>
          <h1>
            Review {proposal?.kind === "category" ? "Category" : "Product"} —{" "}
            {text(proposal?.data.name || proposal?.current_name || "Request")}
          </h1>
          <p>
            Submitted by {proposal?.seller_name || proposal?.seller_id || "seller"} ·{" "}
            {proposal?.operation || "create"} · {proposal?.status || "loading"}
          </p>
        </div>
        <Link className="mr-admin-btn secondary" to={back}>
          Back to seller catalogue
        </Link>
      </section>

      {error && (
        <div className="mr-admin-alert danger" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="mr-admin-alert success" role="status">
          {notice}
        </div>
      )}

      {!proposal ? (
        <div className="mr-admin-skeleton" />
      ) : (
        <>
          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <h2>Submitted Content &amp; Proposed Edits</h2>
            </div>
            {proposal.shared_target && (
              <div className="mr-admin-alert warning" style={{ marginBottom: 14 }}>
                This proposal edits an admin-managed shared listing; approval can affect
                customers and multiple sellers.
              </div>
            )}
            {proposal.operation === "delete" ? (
              <p>
                Seller requested deactivation/removal of {proposal.current_name}.
                Existing orders will be preserved.
              </p>
            ) : (
              <form className="mr-admin-form" onSubmit={(e) => void save(e)}>
                <div className="mr-admin-form-grid">
                  {keys.map((key) => (
                    <div className="mr-admin-field" key={key}>
                      <label>{label(key)}</label>
                      {key === "is_featured" || key === "bonus_eligible" ? (
                        <label className="mr-admin-checkbox-card">
                          <input
                            type="checkbox"
                            checked={Boolean(form[key])}
                            disabled={proposal.status !== "pending"}
                            onChange={(e) => change(key, e.target.checked)}
                          />
                          <span>Enabled</span>
                        </label>
                      ) : options[key] ? (
                        <select
                          className="mr-admin-select"
                          disabled={
                            proposal.status !== "pending" ||
                            key === "catalogue_channel" ||
                            key === "delivery_type"
                          }
                          value={text(form[key])}
                          onChange={(e) => change(key, e.target.value)}
                        >
                          {options[key].map((value) => (
                            <option key={value} value={value}>
                              {label(value)}
                            </option>
                          ))}
                        </select>
                      ) : multiline.has(key) ? (
                        <textarea
                          className="mr-admin-textarea"
                          rows={key === "description" ? 4 : 3}
                          disabled={proposal.status !== "pending"}
                          value={text(form[key])}
                          onChange={(e) => change(key, e.target.value)}
                        />
                      ) : (
                        <input
                          className="mr-admin-input"
                          type={numbers.has(key) ? "number" : "text"}
                          step={numbers.has(key) ? "any" : undefined}
                          disabled={proposal.status !== "pending"}
                          value={text(form[key])}
                          onChange={(e) => change(key, e.target.value)}
                        />
                      )}
                      {detail.published && (
                        <small className="mr-admin-hint">
                          Currently published: {text(detail.published[key]) || "—"}
                        </small>
                      )}
                    </div>
                  ))}
                </div>
                {proposal.status === "pending" && (
                  <div className="mr-admin-actions">
                    <button
                      className="mr-admin-btn secondary"
                      type="submit"
                      disabled={busy}
                    >
                      Save Admin Edits to Proposal
                    </button>
                  </div>
                )}
              </form>
            )}
          </section>

          {detail?.published && (
            <section className="mr-admin-card">
              <div className="mr-admin-card-head">
                <div>
                  <h2>Currently Published Record</h2>
                  <p>Live until approval updates it.</p>
                </div>
              </div>
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>Field</th>
                      <th>Current Live</th>
                      <th>Pending Proposal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {keys.map((key) => (
                      <tr key={key}>
                        <th>{label(key)}</th>
                        <td>{text(detail.published?.[key]) || "—"}</td>
                        <td>{text(proposal.data[key]) || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {typeof detail.published.image_url === "string" &&
                detail.published.image_url && (
                  <div style={{ marginTop: 14 }}>
                    <strong>Current live image</strong>
                    <img
                      src={detail.published.image_url}
                      alt="Currently published product"
                      style={{ maxWidth: 220, maxHeight: 180, objectFit: "contain", marginTop: 6 }}
                    />
                  </div>
                )}
              {proposal.kind === "category" && proposal.status === "pending" && (
                <label className="mr-admin-checkbox-card" style={{ marginTop: 12 }}>
                  <input
                    type="checkbox"
                    checked={removeImage}
                    onChange={(e) => setRemoveImage(e.target.checked)}
                  />
                  <span>Remove currently published category image on approval</span>
                </label>
              )}
              {proposal.kind === "item" && Array.isArray(detail.published.media) && (
                <div style={{ marginTop: 14, display: "grid", gap: 10 }}>
                  <strong>Currently published gallery</strong>
                  {(
                    detail.published.media as Array<{
                      url: string;
                      name?: string;
                      type?: string;
                    }>
                  ).map((m) => (
                    <div
                      key={m.url}
                      style={{
                        padding: 12,
                        border: "1px solid var(--mr-border)",
                        borderRadius: 10,
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      {m.type === "image" && (
                        <img
                          src={m.url}
                          alt={m.name || "Product photo"}
                          style={{ maxWidth: 150, maxHeight: 120, objectFit: "contain" }}
                        />
                      )}
                      {m.type === "video" && (
                        <video
                          src={m.url}
                          controls
                          preload="none"
                          style={{ maxWidth: 220, maxHeight: 140 }}
                        />
                      )}
                      <a href={m.url} target="_blank" rel="noreferrer">
                        {m.name || m.type || "File"}
                      </a>
                      {proposal.status === "pending" && (
                        <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <input
                            type="checkbox"
                            checked={keepExisting.includes(m.url)}
                            onChange={(e) =>
                              setKeepExisting((current) =>
                                e.target.checked
                                  ? [...current, m.url]
                                  : current.filter((url) => url !== m.url),
                              )
                            }
                          />
                          Keep existing file after approval
                        </label>
                      )}
                      {m.type === "image" &&
                        keepExisting.includes(m.url) &&
                        proposal.status === "pending" && (
                          <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <input
                              type="radio"
                              name="approved-cover"
                              checked={cover === m.url}
                              onChange={() => setCover(m.url)}
                            />
                            Set as main product image
                          </label>
                        )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Submitted OneDrive Images, Videos &amp; Documents</h2>
                <p>Inspect attached files before approving.</p>
              </div>
            </div>
            {!proposal.media?.length ? (
              <p className="mr-admin-hint">No new files uploaded for this request.</p>
            ) : (
              <div className="mr-admin-table-wrap">
                <table className="mr-admin-table">
                  <thead>
                    <tr>
                      <th>Preview</th>
                      <th>Filename</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {proposal.media.map((media) => {
                      const src = proposalMediaLink(proposal.id, media.url);
                      return (
                        <tr key={media.url}>
                          <td>
                            {media.type === "image" ? (
                              <img
                                src={src}
                                alt={media.name}
                                style={{ maxWidth: 160, maxHeight: 130, objectFit: "contain" }}
                              />
                            ) : media.type === "video" ? (
                              <video
                                src={src}
                                controls
                                preload="metadata"
                                style={{ maxWidth: 220, maxHeight: 150 }}
                              />
                            ) : (
                              <span>Document</span>
                            )}
                          </td>
                          <td>
                            {media.name || media.type} · {media.mime_type || "file"}
                            {proposal.status === "pending" &&
                              media.type === "image" &&
                              proposal.kind === "item" && (
                                <label style={{ display: "block", marginTop: 8 }}>
                                  <input
                                    type="radio"
                                    name="approved-cover"
                                    checked={cover === media.url}
                                    onChange={() => setCover(media.url)}
                                  />{" "}
                                  Make cover image
                                </label>
                              )}
                          </td>
                          <td>
                            <div className="mr-admin-actions">
                              <a
                                className="mr-admin-btn secondary sm"
                                href={src}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Open
                              </a>
                              {proposal.status === "pending" && (
                                <button
                                  type="button"
                                  className="mr-admin-btn danger sm"
                                  disabled={busy}
                                  onClick={() => void removeMedia(media.url)}
                                >
                                  Remove File
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {proposal.status === "pending" && proposal.operation !== "delete" && (
              <div className="mr-admin-actions" style={{ marginTop: 14 }}>
                <input
                  className="mr-admin-input"
                  style={{ width: "auto" }}
                  aria-label="Upload media to pending request"
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv"
                  onChange={(e) => setUpload(Array.from(e.target.files || []))}
                />
                <button
                  type="button"
                  className="mr-admin-btn secondary"
                  disabled={busy || !upload.length}
                  onClick={() => void addMedia()}
                >
                  Add Files to Draft
                </button>
              </div>
            )}
          </section>

          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <div>
                <h2>Review Decision</h2>
                <p>Saving a draft does not publish it until approved.</p>
              </div>
            </div>
            {proposal.status === "pending" ? (
              <div className="mr-admin-actions">
                <button
                  type="button"
                  className="mr-admin-btn primary"
                  disabled={busy}
                  onClick={() => void review("approve")}
                >
                  Approve &amp; Publish
                </button>
                <button
                  type="button"
                  className="mr-admin-btn danger"
                  disabled={busy}
                  onClick={() => void review("reject")}
                >
                  Reject
                </button>
              </div>
            ) : (
              <span className="mr-admin-pill neutral">
                Request status: {proposal.status}
              </span>
            )}
          </section>

          <section className="mr-admin-card">
            <div className="mr-admin-card-head">
              <h2>Audit History</h2>
            </div>
            <div style={{ display: "grid", gap: 6, fontSize: 13 }}>
              {(proposal.history || ([] as any[])).map((entry: any, i: number) => (
                <div key={i}>
                  {text(entry.action)} · {text(entry.at)} · {text(entry.by)}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </>
  );
}

export default AdminSellerProposalReviewPage;
