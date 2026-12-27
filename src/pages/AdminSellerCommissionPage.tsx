import { type FormEvent, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import {
  AdminFilterToolbar,
  AdminPagination,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  createSellerCommissionRule,
  deleteSellerCommissionRule,
  loadAdminSettlementSettings,
  loadSellerCommissionRules,
  saveAdminSettlementSettings,
  setSellerOrderAvailability,
  settlementErrorMessage,
  updateSellerCommissionRule,
  type SellerCommissionRule,
  type SellerCommissionSeller,
  type SettlementSettings,
} from "../services/settlementEarningsApi";

function commissionErrorMessage(error: unknown, fallback: string): string {
  const message = settlementErrorMessage(error, fallback);
  const code = String((error as any)?.code || "").trim();
  return code && !message.includes(code) ? `${message} (${code})` : message;
}

function authRedirect(
  error: unknown,
  navigate: ReturnType<typeof useNavigate>,
): boolean {
  const status = Number((error as any)?.status || 0);
  if (status === 401) {
    navigate("/", { replace: true });
    return true;
  }
  return false;
}

export function AdminSellerCommissionPage() {
  const navigate = useNavigate();
  const [rules, setRules] = useState<SellerCommissionRule[]>([]);
  const [sellers, setSellers] = useState<SellerCommissionSeller[]>([]);
  const [settings, setSettings] = useState<SettlementSettings | null>(null);
  const [csrfToken, setCsrfToken] = useState("");
  const [selectedSellerId, setSelectedSellerId] = useState("");
  const [newPercent, setNewPercent] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [editValues, setEditValues] = useState<
    Record<string, { commission_percent: string; notes: string; is_active: boolean }>
  >({});
  const [working, setWorking] = useState("");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [commissionPayload, settingsPayload] = await Promise.all([
        loadSellerCommissionRules(),
        loadAdminSettlementSettings(),
      ]);
      setRules(commissionPayload.rules || []);
      setSellers(commissionPayload.sellers || []);
      setSettings(settingsPayload.settings);
      setCsrfToken(
        commissionPayload.csrf_token || settingsPayload.csrf_token || "",
      );
      setEditValues(
        Object.fromEntries(
          (commissionPayload.rules || []).map((rule) => [
            rule.id,
            {
              commission_percent: String(rule.commission_percent ?? 0),
              notes: rule.notes || "",
              is_active: rule.is_active !== false,
            },
          ]),
        ),
      );
    } catch (requestError) {
      if (authRedirect(requestError, navigate)) return;
      setError(
        settlementErrorMessage(
          requestError,
          "Unable to load seller commission rules.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unconfiguredSellers = useMemo(
    () => sellers.filter((seller) => !seller.has_commission_rule),
    [sellers],
  );
  const [ruleSearch, setRuleSearch] = useState("");
  const debouncedRuleSearch = useDebouncedValue(ruleSearch, 200);
  const [ruleStatusFilter, setRuleStatusFilter] = useState<"all" | "active" | "inactive">("all");

  const filteredRules = useMemo(() => {
    const q = debouncedRuleSearch.trim().toLowerCase();
    return rules.filter((rule) => {
      if (ruleStatusFilter === "active" && rule.is_active === false) return false;
      if (ruleStatusFilter === "inactive" && rule.is_active !== false) return false;
      if (!q) return true;
      return `${rule.seller_name || ""} ${rule.seller_email || ""} ${rule.notes || ""} ${rule.id}`
        .toLowerCase()
        .includes(q);
    });
  }, [debouncedRuleSearch, ruleStatusFilter, rules]);

  const rulesTable = useTableControls({
    rows: filteredRules,
    getRowId: (r) => r.id,
    initialPageSize: 10,
    resetKey: `${debouncedRuleSearch}:${ruleStatusFilter}`,
  });

  async function createRule(event: FormEvent) {
    event.preventDefault();

    if (!csrfToken) {
      setError("Security token is missing. Refresh the page and try again.");
      return;
    }

    if (!selectedSellerId) {
      setError("Select a seller.");
      return;
    }

    if (newPercent.trim() === "") {
      setError("Commission percentage is required.");
      return;
    }

    const commissionPercent = Number(newPercent);
    if (
      !Number.isFinite(commissionPercent) ||
      commissionPercent < 0 ||
      commissionPercent > 100
    ) {
      setError("Commission percentage must be between 0 and 100.");
      return;
    }

    setWorking("create");
    setNotice("");
    setError("");
    try {
      const response = await createSellerCommissionRule(
        selectedSellerId,
        commissionPercent,
        newNotes,
        csrfToken,
      );
      setCsrfToken(response.csrf_token || csrfToken);
      setSelectedSellerId("");
      setNewPercent("");
      setNewNotes("");
      setNotice(response.message);
      await load();
    } catch (requestError) {
      setError(
        commissionErrorMessage(
          requestError,
          "Unable to create seller commission rule.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  async function updateRule(rule: SellerCommissionRule) {
    if (!csrfToken) return;
    const values = editValues[rule.id];
    if (!values || values.commission_percent.trim() === "") {
      setError("Commission percentage is required.");
      return;
    }

    const commissionPercent = Number(values.commission_percent);
    if (
      !Number.isFinite(commissionPercent) ||
      commissionPercent < 0 ||
      commissionPercent > 100
    ) {
      setError("Commission percentage must be between 0 and 100.");
      return;
    }

    setWorking(`update-${rule.id}`);
    setNotice("");
    setError("");
    try {
      const response = await updateSellerCommissionRule(
        rule.id,
        {
          commission_percent: commissionPercent,
          notes: values.notes,
          is_active: values.is_active,
        },
        csrfToken,
      );
      setCsrfToken(response.csrf_token || csrfToken);
      setNotice(response.message);
      await load();
    } catch (requestError) {
      setError(
        commissionErrorMessage(
          requestError,
          "Unable to update seller commission rule.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  async function deleteRule(rule: SellerCommissionRule) {
    if (!csrfToken) return;
    if (
      !window.confirm(
        `Delete the commission rule for ${rule.seller_name || "this seller"}? Future earnings will use the default seller commission percentage.`,
      )
    ) {
      return;
    }
    setWorking(`delete-${rule.id}`);
    setNotice("");
    setError("");
    try {
      const response = await deleteSellerCommissionRule(rule.id, csrfToken);
      setCsrfToken(response.csrf_token || csrfToken);
      setNotice(response.message);
      await load();
    } catch (requestError) {
      setError(
        settlementErrorMessage(
          requestError,
          "Unable to delete seller commission rule.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  async function saveDefaultCommission(event: FormEvent) {
    event.preventDefault();
    if (!settings || !csrfToken) return;
    setWorking("default");
    setNotice("");
    setError("");
    try {
      const response = await saveAdminSettlementSettings(csrfToken, settings);
      setSettings(response.settings);
      setCsrfToken(response.csrf_token || csrfToken);
      setNotice(
        "Default seller commission updated. It is used only when a seller has no dedicated commission rule.",
      );
      await load();
    } catch (requestError) {
      setError(
        settlementErrorMessage(
          requestError,
          "Unable to update the default seller commission.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  async function toggleSellerOrders(seller: SellerCommissionSeller) {
    if (!csrfToken) return;
    setWorking(`seller-${seller.id}`);
    setNotice("");
    setError("");
    try {
      const response = await setSellerOrderAvailability(
        seller.id,
        !seller.order_active,
        csrfToken,
      );
      setCsrfToken(response.csrf_token || csrfToken);
      setNotice(response.message);
      await load();
    } catch (requestError) {
      setError(
        settlementErrorMessage(
          requestError,
          "Unable to update seller order availability.",
        ),
      );
    } finally {
      setWorking("");
    }
  }

  return (
    <div className="mr-admin-page">
      <section className="mr-admin-page-head">
        <div>
          <span className="mr-admin-eyebrow">Admin configuration</span>
          <h1>Seller Commission Management</h1>
          <p>
            Keep seller-specific commission percentages here. Earnings and monthly settlements only read these values; commission editing is intentionally kept out of the earnings and settlement pages.
          </p>
        </div>
        <div className="mr-admin-actions">
          <Link className="mr-admin-btn secondary" to="/admin/earnings">Earnings</Link>
          <Link className="mr-admin-btn secondary" to="/admin/settlements/sellers">Seller Settlements</Link>
          <Link className="mr-admin-btn secondary" to="/admin">Admin Dashboard</Link>
        </div>
      </section>

      {notice && <div className="mr-admin-alert success">{notice}</div>}
      {error && <div className="mr-admin-alert danger">{error}</div>}

      {settings && (
        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>Default Seller Commission</h2>
              <p>This is only a fallback. A seller-specific rule always takes priority over this percentage.</p>
            </div>
          </div>
          <form className="mr-admin-toolbar-grid" onSubmit={saveDefaultCommission}>
            <div className="mr-admin-field">
              <label>Default seller commission %</label>
              <input
                className="mr-admin-input"
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={settings.seller_commission_percent}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    seller_commission_percent: Number(event.target.value),
                  })
                }
              />
            </div>
            <div>
              <button className="mr-admin-btn primary" disabled={working === "default"} type="submit">
                {working === "default" ? "Saving…" : "Save Default"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section className="mr-admin-card mr-admin-stack">
        <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
          <h2>Create Seller Commission Rule</h2>
        </div>
        <form className="mr-admin-toolbar-grid" onSubmit={createRule}>
          <div className="mr-admin-field">
            <label>Seller</label>
            <select className="mr-admin-select" required value={selectedSellerId} onChange={(event) => setSelectedSellerId(event.target.value)}>
              <option value="">Select seller</option>
              {unconfiguredSellers.map((seller) => (
                <option key={seller.id} value={seller.id}>
                  {seller.name} {seller.email ? `· ${seller.email}` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="mr-admin-field">
            <label>Commission %</label>
            <input className="mr-admin-input" required type="number" min={0} max={100} step="0.01" value={newPercent} onChange={(event) => setNewPercent(event.target.value)} />
          </div>
          <div className="mr-admin-field">
            <label>Notes</label>
            <input className="mr-admin-input" value={newNotes} placeholder="Optional agreement / reason" onChange={(event) => setNewNotes(event.target.value)} />
          </div>
          <div>
            <button className="mr-admin-btn primary" disabled={working === "create" || !unconfiguredSellers.length} type="submit">
              {working === "create" ? "Creating…" : "Create Rule"}
            </button>
          </div>
        </form>
        {!unconfiguredSellers.length && (
          <p className="mr-admin-hint" style={{ margin: 0 }}>Every seller already has a dedicated commission rule.</p>
        )}
      </section>

      <section className="mr-admin-card mr-admin-stack">
        <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
          <h2>Seller Commission Rules</h2>
        </div>
        <AdminFilterToolbar
          searchId="sc-rule-search"
          searchLabel="Search rules"
          searchValue={ruleSearch}
          onSearchChange={setRuleSearch}
          searchPlaceholder="Seller name, email, or note…"
          hasActiveFilters={Boolean(ruleSearch.trim() || ruleStatusFilter !== "all")}
          onReset={() => {
            setRuleSearch("");
            setRuleStatusFilter("all");
          }}
          summaryText={`Showing ${filteredRules.length} of ${rules.length} commission rule(s)`}
          filters={
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="sc-rule-status">Rule status</label>
              <select
                id="sc-rule-status"
                className="mr-admin-select"
                value={ruleStatusFilter}
                onChange={(e) => setRuleStatusFilter(e.target.value as "all" | "active" | "inactive")}
              >
                <option value="all">All rules</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          }
        />
        <div className="mr-admin-table-wrap">
          <table className="mr-admin-table">
            <thead>
              <tr>
                <th>Seller</th>
                <th>Commission %</th>
                <th>Notes</th>
                <th>Rule status</th>
                <th>Order intake</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rulesTable.pagedRows.map((rule) => {
                const values = editValues[rule.id] || {
                  commission_percent: String(rule.commission_percent ?? 0),
                  notes: rule.notes || "",
                  is_active: rule.is_active !== false,
                };
                const seller = sellers.find((row) => row.id === rule.seller_id);
                return (
                  <tr key={rule.id}>
                    <td>
                      <strong>{rule.seller_name || "Seller"}</strong>
                      <small>{rule.seller_email}</small>
                      <small>Rule: {rule.id}</small>
                    </td>
                    <td>
                      <input
                        className="mr-admin-input"
                        style={{ minWidth: 96 }}
                        type="number"
                        min={0}
                        max={100}
                        step="0.01"
                        value={values.commission_percent}
                        onChange={(event) =>
                          setEditValues((current) => ({
                            ...current,
                            [rule.id]: { ...values, commission_percent: event.target.value },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <input
                        className="mr-admin-input"
                        style={{ minWidth: 160 }}
                        value={values.notes}
                        placeholder="Optional notes"
                        onChange={(event) =>
                          setEditValues((current) => ({
                            ...current,
                            [rule.id]: { ...values, notes: event.target.value },
                          }))
                        }
                      />
                    </td>
                    <td>
                      <label className="mr-admin-checkbox-card" style={{ padding: "8px 10px" }}>
                        <input
                          type="checkbox"
                          checked={values.is_active}
                          onChange={(event) =>
                            setEditValues((current) => ({
                              ...current,
                              [rule.id]: { ...values, is_active: event.target.checked },
                            }))
                          }
                        />
                        <span>{values.is_active ? "Active" : "Inactive"}</span>
                      </label>
                    </td>
                    <td>
                      {seller ? (
                        <button
                          className={`mr-admin-btn sm ${seller.order_active ? "danger" : "primary"}`}
                          disabled={working === `seller-${seller.id}`}
                          onClick={() => void toggleSellerOrders(seller)}
                          type="button"
                        >
                          {seller.order_active ? "Pause Orders" : "Activate Orders"}
                        </button>
                      ) : "—"}
                    </td>
                    <td>
                      <div className="mr-admin-actions">
                        <button
                          className="mr-admin-btn primary sm"
                          disabled={working === `update-${rule.id}`}
                          onClick={() => void updateRule(rule)}
                          type="button"
                        >
                          {working === `update-${rule.id}` ? "Saving…" : "Save"}
                        </button>
                        <button
                          className="mr-admin-btn danger sm"
                          disabled={working === `delete-${rule.id}`}
                          onClick={() => void deleteRule(rule)}
                          type="button"
                        >
                          {working === `delete-${rule.id}` ? "Deleting…" : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && !filteredRules.length && (
                <tr>
                  <td colSpan={6}>No matching seller commission rules found.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {rulesTable.totalItems > 0 && (
          <AdminPagination
            totalItems={rulesTable.totalItems}
            page={rulesTable.page}
            pageSize={rulesTable.pageSize}
            onPageChange={rulesTable.setPage}
            onPageSizeChange={rulesTable.setPageSize}
            itemLabel="commission rules"
          />
        )}
        {loading && <div className="mr-admin-skeleton" />}
      </section>

      <section className="mr-admin-card mr-admin-stack">
        <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
          <h2>Sellers Using Default Commission</h2>
        </div>
        <div className="mr-admin-table-wrap">
          <table className="mr-admin-table">
            <thead>
              <tr>
                <th>Seller</th>
                <th>Effective commission</th>
                <th>Order intake</th>
              </tr>
            </thead>
            <tbody>
              {unconfiguredSellers.map((seller) => (
                <tr key={seller.id}>
                  <td>
                    <strong>{seller.name}</strong>
                    <small>{seller.email}</small>
                  </td>
                  <td>{Number(seller.effective_commission_percent || 0).toFixed(2)}%</td>
                  <td>
                    <button
                      className={`mr-admin-btn sm ${seller.order_active ? "danger" : "primary"}`}
                      disabled={working === `seller-${seller.id}`}
                      onClick={() => void toggleSellerOrders(seller)}
                      type="button"
                    >
                      {seller.order_active ? "Pause Orders" : "Activate Orders"}
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && !unconfiguredSellers.length && (
                <tr>
                  <td colSpan={3}>All sellers have dedicated commission rules.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
