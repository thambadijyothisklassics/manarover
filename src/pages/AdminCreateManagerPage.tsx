import {
  RegistrationReferralField,
  useRegistrationReferral,
} from "../components/RegistrationReferralField";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { UserCog } from "lucide-react";

import {
  AdminEmptyPanel,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminStatusBadge,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  createSellerDeliveryManager,
  isCoreAuthenticationError,
  isCoreCsrfError,
  loadManagerCreateSession,
  loadSellerDeliveryManagers,
  type CoreAccount,
} from "../services/coreCommerceApi";

export function AdminCreateManagerPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const referral = useRegistrationReferral(csrfToken, false);
  const [managers, setManagers] = useState<CoreAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [notice, setNotice] = useState<{
    type: "success" | "danger";
    text: string;
  } | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);

      try {
        const [session, managerList] = await Promise.all([
          loadManagerCreateSession(),
          loadSellerDeliveryManagers(),
        ]);

        setCsrfToken(String(session.csrf_token || ""));
        setManagers((managerList.managers || []) as CoreAccount[]);
      } catch (requestError) {
        if (isCoreAuthenticationError(requestError)) {
          navigate(`/react/login?next=${encodeURIComponent(location.pathname)}`, {
            replace: true,
          });
          return;
        }

        setNotice({
          type: "danger",
          text:
            requestError instanceof Error
              ? requestError.message
              : "Unable to load manager creation.",
        });
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [location.pathname, navigate],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!csrfToken || !fullName.trim() || !email.trim() || !phone.trim()) return;

    if (!referral.canSubmit) {
      setNotice({
        type: "danger",
        text: "Verify the referral code or remove it before creating the manager.",
      });
      return;
    }

    setSubmitting(true);
    setNotice(null);

    try {
      const response = await createSellerDeliveryManager(csrfToken, {
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        referral_code: referral.code,
      });

      setNotice({
        type: "success",
        text: response.message || "Seller Delivery Manager created.",
      });
      setFullName("");
      setEmail("");
      setPhone("");
      referral.change("");
      window.dispatchEvent(new Event("admin-dashboard-updated"));
      await load(true);
    } catch (requestError) {
      if (isCoreCsrfError(requestError)) {
        window.location.reload();
        return;
      }

      setNotice({
        type: "danger",
        text:
          requestError instanceof Error
            ? requestError.message
            : "Unable to create the manager account.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  const filteredManagers = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return managers;
    return managers.filter((m) =>
      `${m.full_name || ""} ${m.email || ""} ${m.phone || ""}`.toLowerCase().includes(q),
    );
  }, [debouncedSearch, managers]);

  const table = useTableControls<CoreAccount, "name">({
    rows: filteredManagers,
    getRowId: (m) => m.id,
    initialPageSize: 10,
    resetKey: debouncedSearch,
    sortAccessors: {
      name: (m) => m.full_name || m.email || "",
    },
  });

  if (loading && !csrfToken) {
    return <AdminLoadingSkeleton rows={3} />;
  }

  return (
    <div className="mr-admin-page">
      <AdminPageHeader
        eyebrow="Network · Delivery Management"
        title="Seller Delivery Managers"
        description="Create approved manager accounts for seller-response and delivery-dispatch coordination."
        backTo="/admin"
        backLabel="Dashboard"
      />

      <section className="mr-admin-split even">
        <form className="mr-admin-card mr-admin-form" onSubmit={(e) => void submit(e)}>
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <h2>Create Manager Account</h2>
              <p>Managers log in via OTP sent to their registered email address.</p>
            </div>
          </div>

          {notice && <div className={`mr-admin-alert ${notice.type}`}>{notice.text}</div>}

          <div className="mr-admin-field">
            <label htmlFor="mgr-name">Full name</label>
            <input
              id="mgr-name"
              className="mr-admin-input"
              type="text"
              minLength={2}
              maxLength={100}
              autoComplete="name"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              placeholder="Enter the manager's full name"
              required
            />
          </div>

          <div className="mr-admin-form-grid">
            <div className="mr-admin-field">
              <label htmlFor="mgr-email">Email</label>
              <input
                id="mgr-email"
                className="mr-admin-input"
                type="email"
                maxLength={150}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="manager@example.com"
                required
              />
            </div>

            <div className="mr-admin-field">
              <label htmlFor="mgr-phone">Phone number</label>
              <input
                id="mgr-phone"
                className="mr-admin-input"
                type="tel"
                minLength={8}
                maxLength={20}
                autoComplete="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="Enter phone number"
                required
              />
            </div>
          </div>

          <RegistrationReferralField referral={referral} disabled={submitting} />

          <div className="mr-admin-alert info">
            Approved immediately with email OTP authentication.
          </div>

          <button
            className="mr-admin-btn primary"
            type="submit"
            disabled={
              submitting ||
              !csrfToken ||
              !fullName.trim() ||
              !email.trim() ||
              !phone.trim()
            }
          >
            {submitting ? "Creating Account…" : "Create Manager Account"}
          </button>
        </form>

        <section className="mr-admin-card mr-admin-stack">
          <div className="mr-admin-card-head" style={{ marginBottom: 0 }}>
            <div>
              <span className="mr-admin-eyebrow">Active Directory</span>
              <h2>Current Managers ({managers.length})</h2>
            </div>
          </div>

          <AdminFilterToolbar
            searchId="mgr-search"
            searchLabel="Search managers"
            searchValue={searchInput}
            onSearchChange={setSearchInput}
            searchPlaceholder="Name, email, or phone…"
            hasActiveFilters={Boolean(searchInput.trim())}
            onReset={() => setSearchInput("")}
            onRefresh={() => void load(true)}
            refreshing={refreshing}
          />

          {table.pagedRows.length ? (
            <>
              <div className="mr-admin-list-rows">
                {table.pagedRows.map((manager) => (
                  <article className="mr-admin-list-row" key={manager.id}>
                    <div>
                      <h3>{manager.full_name}</h3>
                      <p>
                        {manager.email} · {manager.phone}
                      </p>
                    </div>
                    <div className="mr-admin-actions">
                      <AdminStatusBadge status="approved" label="Approved" />
                      <Link
                        className="mr-admin-btn secondary sm"
                        to={`/admin/accounts/${encodeURIComponent(manager.id)}`}
                      >
                        Open
                      </Link>
                    </div>
                  </article>
                ))}
              </div>

              <AdminPagination
                totalItems={table.totalItems}
                page={table.page}
                pageSize={table.pageSize}
                onPageChange={table.setPage}
                onPageSizeChange={table.setPageSize}
                itemLabel="managers"
              />
            </>
          ) : (
            <AdminEmptyPanel
              icon={<UserCog size={24} />}
              title={searchInput.trim() ? "No matching managers" : "No manager accounts yet"}
              description="Create a Seller Delivery Manager using the form."
            />
          )}
        </section>
      </section>
    </div>
  );
}
