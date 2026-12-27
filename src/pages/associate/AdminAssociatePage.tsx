import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AdminPagination, exportRowsToCsv, useTableControls } from "../../components/AdminUi";
import { associateFetch } from "../../services/associateApi";

type AdminListState = { key: string; rows: any[]; hasMore: boolean };
type Level = { level: number; percentage: number; enabled: boolean };
type Policy = {
  id: string;
  revision: number;
  enabled: boolean;
  max_depth: number | null;
  budget_percent: number;
  cp_basis: "product_cp" | "eligible_value";
  cp_per_100_rupees: number;
  levels: Level[];
};
const tabs: [string, string][] = [
  ["overview", "Overview"],
  ["members", "Associate Members"],
  ["network", "Referral Network"],
  ["settings", "Commission Settings"],
  ["transactions", "Commission Transactions"],
  ["reports", "Reports"],
];
const n = (x: unknown) => Number(x || 0).toLocaleString("en-IN");
const xdate = (x: string) => (x ? new Date(x).toLocaleString("en-IN") : "");

export function AdminAssociatePage({ section = "overview" }: { section?: string }) {
  const [policy, setPolicy] = useState<Policy | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [listState, setListState] = useState<AdminListState>({ key: "", rows: [], hasMore: false });
  const [report, setReport] = useState<any>(null);
  const [root, setRoot] = useState("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [memberDetail, setMemberDetail] = useState<any>(null);

  // A result from another tab must never be rendered using this tab's row shape.
  const listKey = JSON.stringify([section, q, root]);
  const items = listState.key === listKey ? listState.rows : [];
  const more = listState.key === listKey && listState.hasMore;
  const networkRows = items.filter((r) => r && typeof r === "object" && r.user && typeof r.user.user_id === "string");
  const membersTable = useTableControls({
    rows: section === "members" ? items : [],
    getRowId: (r, ) => String(r?.user_id || Math.random()),
    initialPageSize: 10,
    resetKey: `${section}:${q}`,
  });
  const txTable = useTableControls({
    rows: section === "transactions" ? items : [],
    getRowId: (r) => String(r?.id || Math.random()),
    initialPageSize: 10,
    resetKey: section,
  });

  const refresh = useCallback(async () => {
    setError("");
    try {
      const r = await associateFetch("/react/api/admin/associates/overview");
      setOverview(r.overview);
      setPolicy(r.policy);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load Associate Management");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, reload]);

  useEffect(() => {
    setListState({ key: "", rows: [], hasMore: false });
    setOffset(0);
  }, [section, q, root]);

  useEffect(() => {
    let url = "";
    const p = new URLSearchParams({ offset: String(offset), limit: "80" });
    if (section === "members") {
      p.set("q", q);
      url = "/react/api/admin/associates/members?" + p;
    }
    if (section === "network" && root.trim()) {
      p.set("root_id", root.trim());
      url = "/react/api/admin/associates/network?" + p;
    }
    if (section === "transactions") url = "/react/api/admin/associates/transactions?" + p;
    if (section === "reports") url = "/react/api/admin/associates/reports";
    if (!url) return;
    let live = true;
    void associateFetch(url)
      .then((r) => {
        if (!live) return;
        if (section === "reports") setReport(r);
        else {
          const rows = Array.isArray(r?.items) ? r.items : [];
          setListState((old) => {
            if (offset > 0 && old.key !== listKey) return old;
            return { key: listKey, rows: offset === 0 ? rows : old.rows.concat(rows), hasMore: Boolean(r?.has_more) };
          });
        }
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Unable to load records"));
    return () => {
      live = false;
    };
  }, [section, offset, q, root, reload, listKey]);

  const levels = useMemo(() => [...(policy?.levels || [])].sort((a, b) => a.level - b.level), [policy?.levels]);
  const mutateLevel = (level: number, key: keyof Level, value: string | boolean) =>
    setPolicy((old) =>
      !old
        ? old
        : {
            ...old,
            levels: old.levels.map((x) => (x.level === level ? { ...x, [key]: key === "percentage" ? Number(value) : value } : x)),
          },
    );
  const addLevel = () =>
    setPolicy((old) =>
      old
        ? {
            ...old,
            levels: [
              ...old.levels,
              { level: old.levels.length ? Math.max(...old.levels.map((x) => x.level)) + 1 : 0, percentage: 0, enabled: false },
            ],
          }
        : old,
    );

  const save = async () => {
    if (!policy) return;
    setError("");
    setNotice("");
    setSaving(true);
    try {
      const result = await associateFetch("/react/api/admin/associates/settings", "POST", {
        enabled: policy.enabled,
        budget_percent: policy.budget_percent,
        max_depth: policy.max_depth,
        cp_basis: policy.cp_basis,
        cp_per_100_rupees: policy.cp_per_100_rupees,
        levels: policy.levels,
      });
      setPolicy(result.policy);
      setNotice(`New configuration revision ${result.policy.revision} saved. Existing orders keep earlier rates.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save settings");
    } finally {
      setSaving(false);
    }
  };

  const viewMember = async (uid: string) => {
    setError("");
    try {
      const r = await associateFetch(`/react/api/admin/associates/members/${encodeURIComponent(uid)}/earnings`);
      setMemberDetail(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to show member earnings");
    }
  };

  const participate = async (uid: string, active: boolean) => {
    setError("");
    try {
      await associateFetch(`/react/api/admin/associates/members/${encodeURIComponent(uid)}/participation`, "POST", { enabled: active });
      setReload((x) => x + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to update participation");
    }
  };

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Admin · Associate Management</span>
          <h1>{tabs.find((x) => x[0] === section)?.[1] || "Overview"}</h1>
          <p>Manage cross-role referrals, frozen commission policies and CP reward expenditure.</p>
        </div>
      </section>

      <nav className="mr-admin-tabs" aria-label="Associate admin navigation">
        {tabs.map(([key, label]) => (
          <Link
            key={key}
            to={key === "overview" ? "/admin/associates" : `/admin/associates/${key}`}
            className={`mr-admin-tab ${section === key ? "is-active" : ""}`}
            style={{ display: "inline-flex", alignItems: "center" }}
          >
            {label}
          </Link>
        ))}
      </nav>

      {error && <div className="mr-admin-alert danger" role="alert">{error}</div>}
      {notice && <div className="mr-admin-alert success" role="status">{notice}</div>}

      {section === "overview" && (
        <>
          <div className="mr-admin-stat-strip">
            <div className="mr-admin-stat-tile"><span>Associate accounts</span><strong>{n(overview?.members)}</strong></div>
            <div className="mr-admin-stat-tile"><span>Active participants</span><strong>{n(overview?.active_members)}</strong></div>
            <div className="mr-admin-stat-tile is-red"><span>Credited CP points</span><strong>{n(overview?.credited_cp)}</strong></div>
            <div className="mr-admin-stat-tile"><span>Pending commissions</span><strong>{n(overview?.pending_cp)} CP</strong></div>
            <div className="mr-admin-stat-tile">
              <span>Customer CP redeemable value (₹ equivalent)</span>
              <strong>{(Number(overview?.credited_cp || 0) * 0.6).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong>
            </div>
            <div className="mr-admin-stat-tile"><span>Commission records</span><strong>{n(overview?.total_commissions)}</strong></div>
            <div className="mr-admin-stat-tile"><span>Active policy revision</span><strong>v{n(policy?.revision)}</strong></div>
          </div>
          <div className="mr-admin-card mr-admin-stack">
            <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
              <div>
                <h2>Commission configuration</h2>
                <p>
                  Status: {policy?.enabled ? "Enabled" : "Disabled"} · CP basis: {policy?.cp_basis} · Budget: {n(policy?.budget_percent)}% · Maximum level: {policy?.max_depth ?? "No cap (configured levels only)"}
                </p>
              </div>
              <Link className="mr-admin-btn primary sm" to="/admin/associates/settings">
                Manage commission settings
              </Link>
            </div>
          </div>
        </>
      )}

      {section === "members" && (
        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <h2>All participating account roles</h2>
            <div className="mr-admin-actions" style={{ alignItems: "flex-end" }}>
              <div className="mr-admin-field" style={{ minWidth: 240 }}>
                <label>Search code or member ID</label>
                <input className="mr-admin-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" />
              </div>
              <button
                type="button"
                className="mr-admin-btn secondary sm"
                disabled={items.length === 0}
                onClick={() =>
                  exportRowsToCsv(
                    "associate-members.csv",
                    [
                      { header: "Name", value: (r) => r.name },
                      { header: "User ID", value: (r) => r.user_id },
                      { header: "Role", value: (r) => r.role },
                      { header: "Referral Code", value: (r) => r.referral_code },
                      { header: "Direct Referrer", value: (r) => r.referrer_id || "" },
                      { header: "Status", value: (r) => (r.participation_enabled ? "Active" : "Disabled") },
                    ],
                    items,
                  )
                }
              >
                Export CSV
              </button>
            </div>
          </div>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Referral code</th>
                  <th>Direct referrer</th>
                  <th>Status</th>
                  <th>Manage</th>
                </tr>
              </thead>
              <tbody>
                {membersTable.pagedRows.map((r) => (
                  <tr key={r.user_id}>
                    <td>
                      <strong>{r.name}</strong>
                      <small>{r.user_id}</small>
                    </td>
                    <td>{r.role}</td>
                    <td><code>{r.referral_code}</code></td>
                    <td>{r.referrer_id || "—"}</td>
                    <td>
                      <span className={`mr-admin-pill ${r.participation_enabled ? "success" : "neutral"}`}>
                        {r.participation_enabled ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td>
                      <div className="mr-admin-actions">
                        <button type="button" className="mr-admin-btn secondary sm" onClick={() => void viewMember(r.user_id)}>
                          View earnings
                        </button>
                        <button type="button" className="mr-admin-btn secondary sm" onClick={() => void participate(r.user_id, !r.participation_enabled)}>
                          {r.participation_enabled ? "Disable" : "Enable"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {membersTable.totalItems > 0 && (
            <AdminPagination
              totalItems={membersTable.totalItems}
              page={membersTable.page}
              pageSize={membersTable.pageSize}
              onPageChange={membersTable.setPage}
              onPageSizeChange={membersTable.setPageSize}
              itemLabel="members"
            />
          )}
          {more && (
            <div>
              <button type="button" className="mr-admin-btn secondary" onClick={() => setOffset(offset + 80)}>
                Load more from server
              </button>
            </div>
          )}
          {memberDetail && (
            <div className="mr-admin-card mr-admin-stack" style={{ background: "var(--mr-grey)" }}>
              <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
                <h3>{memberDetail.member?.name} — Earnings</h3>
                <button type="button" className="mr-admin-btn secondary sm" onClick={() => setMemberDetail(null)}>
                  Close
                </button>
              </div>
              <div className="mr-admin-stat-strip">
                <div className="mr-admin-stat-tile"><span>Direct referrals</span><strong>{n(memberDetail.overview?.direct_referrals)}</strong></div>
                <div className="mr-admin-stat-tile"><span>Lifetime CP</span><strong>{n(memberDetail.overview?.lifetime_cp)}</strong></div>
                <div className="mr-admin-stat-tile is-red"><span>Credited CP</span><strong>{n(memberDetail.overview?.credited_cp)}</strong></div>
              </div>
            </div>
          )}
        </section>
      )}

      {section === "network" && (
        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>Referral hierarchy explorer</h2>
              <p>Enter any member ID from Associate Members to inspect their downstream referral tree. Direct members are level 0.</p>
            </div>
          </div>
          <div className="mr-admin-field" style={{ maxWidth: 450 }}>
            <label>Root member ID</label>
            <input className="mr-admin-input" value={root} onChange={(e) => setRoot(e.target.value)} placeholder="Member UUID" />
          </div>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Role</th>
                  <th>Level</th>
                  <th>Referred by</th>
                </tr>
              </thead>
              <tbody>
                {networkRows.map((r) => (
                  <tr key={r.user.user_id}>
                    <td>
                      <strong>{r.user.name || "Member"}</strong>
                      <small>{r.user.user_id}</small>
                    </td>
                    <td>{r.user.role || "—"}</td>
                    <td>{r.level === 0 ? "Direct" : r.level}</td>
                    <td>{r.parent_id || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {more && (
            <div>
              <button type="button" className="mr-admin-btn secondary" onClick={() => setOffset(offset + 80)}>
                Load more from server
              </button>
            </div>
          )}
        </section>
      )}

      {section === "settings" && policy && (
        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>Associate Commission Settings</h2>
              <p>Changes create a new immutable revision. Percentages are applied to each purchaser&apos;s referral ancestors; no registration or recruitment rewards are paid.</p>
            </div>
          </div>
          <div className="mr-admin-form-grid three">
            <div className="mr-admin-field">
              <label>Program active</label>
              <select className="mr-admin-select" value={policy.enabled ? "yes" : "no"} onChange={(e) => setPolicy({ ...policy, enabled: e.target.value === "yes" })}>
                <option value="no">Disabled</option>
                <option value="yes">Enabled</option>
              </select>
            </div>
            <div className="mr-admin-field">
              <label>Reward base</label>
              <select className="mr-admin-select" value={policy.cp_basis} onChange={(e) => setPolicy({ ...policy, cp_basis: e.target.value as Policy["cp_basis"] })}>
                <option value="product_cp">Product CP points</option>
                <option value="eligible_value">Eligible paid amount</option>
              </select>
            </div>
            <div className="mr-admin-field">
              <label>Reward budget (% of base)</label>
              <input className="mr-admin-input" type="number" min="0" max="100" step="0.01" value={policy.budget_percent} onChange={(e) => setPolicy({ ...policy, budget_percent: Number(e.target.value) })} />
            </div>
            <div className="mr-admin-field">
              <label>Maximum reward depth</label>
              <input className="mr-admin-input" type="number" min="0" placeholder="Blank = all configured levels" value={policy.max_depth ?? ""} onChange={(e) => setPolicy({ ...policy, max_depth: e.target.value === "" ? null : Number(e.target.value) })} />
            </div>
            <div className="mr-admin-field">
              <label>CP points per ₹100 (value-based only)</label>
              <input className="mr-admin-input" type="number" min="0" step="0.01" value={policy.cp_per_100_rupees} onChange={(e) => setPolicy({ ...policy, cp_per_100_rupees: Number(e.target.value) })} />
            </div>
          </div>

          <div>
            <h3 style={{ margin: "6px 0 4px", fontSize: 15, fontWeight: 600 }}>Level percentages</h3>
            <p className="mr-admin-hint" style={{ margin: 0 }}>
              Level 0 is the direct referrer, Level 1 is their parent, and so on. Direct percentage must be higher than indirect percentages, and the total cannot exceed the reward budget.
            </p>
          </div>

          <div className="mr-admin-list-rows">
            {levels.map((row) => (
              <div className="mr-admin-list-row" key={row.level}>
                <strong style={{ minWidth: 90, alignSelf: "center" }}>{row.level === 0 ? "Direct (0)" : `Level ${row.level}`}</strong>
                <div className="mr-admin-actions" style={{ flex: 1 }}>
                  <div className="mr-admin-field" style={{ minWidth: 140 }}>
                    <label>Percentage</label>
                    <input className="mr-admin-input" type="number" min="0" max="100" step="0.01" value={row.percentage} onChange={(e) => mutateLevel(row.level, "percentage", e.target.value)} />
                  </div>
                  <label className="mr-admin-checkbox-card">
                    <input type="checkbox" checked={row.enabled} onChange={(e) => mutateLevel(row.level, "enabled", e.target.checked)} />
                    <span>Enabled</span>
                  </label>
                  <button
                    type="button"
                    className="mr-admin-btn danger sm"
                    onClick={() => setPolicy((old) => (old ? { ...old, levels: old.levels.filter((x) => x.level !== row.level) } : old))}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mr-admin-actions">
            <button type="button" className="mr-admin-btn secondary" onClick={addLevel}>
              Add referral level
            </button>
            <button type="button" className="mr-admin-btn primary" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : "Save new configuration version"}
            </button>
          </div>
        </section>
      )}

      {section === "transactions" && (
        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Order-wise commission distribution</h2>
            <button
              type="button"
              className="mr-admin-btn secondary sm"
              disabled={items.length === 0}
              onClick={() =>
                exportRowsToCsv(
                  "associate-transactions.csv",
                  [
                    { header: "Order ID", value: (r) => r.order_id },
                    { header: "Buyer ID", value: (r) => r.purchaser_id },
                    { header: "Beneficiary ID", value: (r) => r.beneficiary_id },
                    { header: "Level", value: (r) => r.level },
                    { header: "Rate %", value: (r) => r.percentage },
                    { header: "Allocated CP", value: (r) => r.allocated_cp },
                    { header: "Credited CP", value: (r) => r.credited_cp },
                    { header: "Status", value: (r) => r.status },
                    { header: "Created", value: (r) => r.created_at },
                  ],
                  items,
                )
              }
            >
              Export CSV
            </button>
          </div>
          <div className="mr-admin-table-wrap">
            <table className="mr-admin-table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Buyer</th>
                  <th>Beneficiary</th>
                  <th>Level</th>
                  <th>Rate</th>
                  <th>Allocated CP</th>
                  <th>Credited CP</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {txTable.pagedRows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.order_id}</td>
                    <td>{r.purchaser_id}</td>
                    <td>{r.beneficiary_id}</td>
                    <td>{r.level}</td>
                    <td>{r.percentage}%</td>
                    <td>{n(r.allocated_cp)}</td>
                    <td>{n(r.credited_cp)}</td>
                    <td><span className="mr-admin-pill neutral">{r.status}</span></td>
                    <td>{xdate(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {txTable.totalItems > 0 && (
            <AdminPagination
              totalItems={txTable.totalItems}
              page={txTable.page}
              pageSize={txTable.pageSize}
              onPageChange={txTable.setPage}
              onPageSizeChange={txTable.setPageSize}
              itemLabel="commission entries"
            />
          )}
          {more && (
            <div>
              <button type="button" className="mr-admin-btn secondary" onClick={() => setOffset(offset + 80)}>
                Load more from server
              </button>
            </div>
          )}
        </section>
      )}

      {section === "reports" && (
        <>
          <section className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Commission expenditure by level</h2>
            {(report?.levels || []).length > 0 && (() => {
              const levelRows = report.levels as Array<{ level?: number; orders?: number; allocated_cp?: number; credited_cp?: number }>;
              const maxAllocated = Math.max(1, ...levelRows.map((x) => Number(x.allocated_cp || x.credited_cp || 0)));
              return (
                <div style={{ display: "grid", gap: 10 }} aria-label="Commission expenditure bars">
                  {levelRows.map((r) => {
                    const value = Number(r.allocated_cp || r.credited_cp || 0);
                    const pct = Math.max(4, Math.round((value / maxAllocated) * 100));
                    return (
                      <div key={`bar-${r.level}`} style={{ display: "grid", gridTemplateColumns: "90px minmax(0, 1fr) auto", alignItems: "center", gap: 12, fontSize: 13 }}>
                        <span style={{ fontWeight: 600 }}>{r.level === 0 ? "Direct" : `Level ${r.level}`}</span>
                        <div style={{ height: 10, borderRadius: 999, background: "#f3f3f5", border: "1px solid #e5e7eb", overflow: "hidden" }}>
                          <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: "#cf293d" }} />
                        </div>
                        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{n(r.credited_cp)} / {n(r.allocated_cp)} CP</span>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
            <div className="mr-admin-table-wrap">
              <table className="mr-admin-table">
                <thead>
                  <tr>
                    <th>Level</th>
                    <th>Records</th>
                    <th>Allocated CP</th>
                    <th>Credited CP</th>
                  </tr>
                </thead>
                <tbody>
                  {(report?.levels || []).map((r: any) => (
                    <tr key={r.level}>
                      <td>{r.level}</td>
                      <td>{r.orders}</td>
                      <td>{n(r.allocated_cp)}</td>
                      <td>{n(r.credited_cp)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Configuration revision summary</h2>
            <div className="mr-admin-list-rows">
              {(report?.policies || []).map((r: any) => (
                <div className="mr-admin-list-row" key={r.policy_id}>
                  <code>{r.policy_id}</code>
                  <span>{r.records} records · {n(r.credited_cp)} CP credited</span>
                </div>
              ))}
            </div>
          </section>

          <section className="mr-admin-card mr-admin-stack">
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Recent audit actions</h2>
            <div className="mr-admin-table-wrap">
              <table className="mr-admin-table">
                <thead>
                  <tr>
                    <th>Action</th>
                    <th>Actor</th>
                    <th>Subject</th>
                    <th>At</th>
                  </tr>
                </thead>
                <tbody>
                  {(report?.audit || []).map((r: any, i: number) => (
                    <tr key={i}>
                      <td>{r.action}</td>
                      <td>{r.actor}</td>
                      <td>{r.subject}</td>
                      <td>{xdate(r.at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
