import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import {
  AdminConfirmModal,
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminStatCard,
  AdminStatGrid,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  adminSubscriptionAssetUrl,
  deleteAdminSubscriptionCategory,
  deleteAdminSubscriptionItem,
  isAdminSubscriptionAuthenticationError,
  loadAdminSubscriptionCatalog,
  seedAdminSubscriptionCatalog,
  type AdminSubscriptionCatalogPayload,
  type AdminSubscriptionItem,
} from "../services/adminSubscriptionsApi";
import "../styles/admin-subscriptions.css";

type AdminCarouselSlide = {
  id: string;
  label: string;
  title: string;
  description: string;
  imageUrl: string;
};

type PendingDelete =
  | { kind: "category"; categoryId: string; name: string }
  | { kind: "item"; categoryId: string; itemId: string; name: string };

function readableDate(value: string): string {
  if (!value) return "Special date";
  const parsed = new Date(value + "T00:00:00");
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function subscriptionSlides(item: AdminSubscriptionItem): AdminCarouselSlide[] {
  const excludedWeekdays = new Set(
    (item.delivery_exclusions?.excluded_weekdays || []).map((weekday) =>
      String(weekday).toLowerCase(),
    ),
  );
  const excludedDates = new Set(
    (item.delivery_exclusions?.excluded_dates || []).map((row) => row.date),
  );
  const mainImage = item.image_url || "";
  const weekdaySlides = (
    item.content_schedule?.weekday_entries || []
  )
    .filter(
      (entry) =>
        entry.is_active &&
        !excludedWeekdays.has(String(entry.weekday || "").toLowerCase()),
    )
    .sort(
      (first, second) =>
        Number(first.weekday_index ?? 99) -
        Number(second.weekday_index ?? 99),
    )
    .map((entry) => ({
      id: entry.id,
      label: entry.weekday
        ? entry.weekday.charAt(0).toUpperCase() + entry.weekday.slice(1)
        : "Weekly",
      title: entry.title || item.name,
      description: entry.description || "",
      imageUrl: entry.image_url || mainImage,
    }));
  const dateSlides = (item.content_schedule?.date_entries || [])
    .filter(
      (entry) =>
        entry.is_active &&
        Boolean(entry.schedule_date) &&
        !excludedDates.has(String(entry.schedule_date)),
    )
    .sort((first, second) =>
      String(first.schedule_date || "").localeCompare(
        String(second.schedule_date || ""),
      ),
    )
    .map((entry) => ({
      id: entry.id,
      label: readableDate(String(entry.schedule_date || "")),
      title: entry.title || item.name,
      description: entry.description || "",
      imageUrl: entry.image_url || mainImage,
    }));
  const slides = [...weekdaySlides, ...dateSlides];
  if (slides.length) return slides;
  return [
    {
      id: "main-" + item.id,
      label: "Subscription",
      title: item.name,
      description: item.description || "",
      imageUrl: mainImage,
    },
  ];
}

function AdminSubscriptionCarousel({
  item,
}: {
  item: AdminSubscriptionItem;
}) {
  const slides = useMemo(() => subscriptionSlides(item), [item]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const resetTimer = window.setTimeout(() => setActiveIndex(0), 0);
    return () => window.clearTimeout(resetTimer);
  }, [item.id, slides.length]);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % slides.length);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [paused, slides.length]);

  const activeSlide = slides[activeIndex] || slides[0];

  function move(direction: number) {
    setActiveIndex(
      (current) => (current + direction + slides.length) % slides.length,
    );
  }

  return (
    <div
      className="sa-admin-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label={item.name + " schedule images"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
    >
      <div className="sa-admin-carousel-stage">
        {activeSlide.imageUrl ? (
          <img
            key={activeSlide.id}
            className="sa-admin-carousel-image"
            src={adminSubscriptionAssetUrl(activeSlide.imageUrl)}
            alt={activeSlide.title || item.name}
          />
        ) : (
          <div className="sa-image-placeholder">4:5</div>
        )}
        <div className="sa-admin-carousel-caption">
          <span>{activeSlide.label}</span>
          <strong>{activeSlide.title}</strong>
          {activeSlide.description && <small>{activeSlide.description}</small>}
        </div>
        {slides.length > 1 && (
          <>
            <button
              className="sa-admin-carousel-arrow previous"
              type="button"
              aria-label="Previous schedule image"
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <button
              className="sa-admin-carousel-arrow next"
              type="button"
              aria-label="Next schedule image"
              onClick={() => move(1)}
            >
              ›
            </button>
            <span className="sa-admin-carousel-count">
              {activeIndex + 1}/{slides.length}
            </span>
          </>
        )}
      </div>
      {slides.length > 1 && (
        <div className="sa-admin-carousel-dots" aria-label="Choose schedule image">
          {slides.map((slide, index) => (
            <button
              className={index === activeIndex ? "active" : ""}
              key={slide.id}
              type="button"
              aria-label={"Show slide " + (index + 1)}
              aria-current={index === activeIndex ? "true" : undefined}
              onClick={() => setActiveIndex(index)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function scheduleCount(payload: AdminSubscriptionCatalogPayload | null): number {
  return (payload?.categories || []).reduce(
    (total, category) =>
      total +
      (category.items || []).reduce(
        (count, item) =>
          count +
          (item.content_schedule?.weekday_entries || []).filter(
            (entry) => entry.is_active && entry.image_url,
          ).length +
          (item.content_schedule?.date_entries || []).filter(
            (entry) => entry.is_active && entry.image_url,
          ).length,
        0,
      ),
    0,
  );
}

export function AdminSubscriptionsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [payload, setPayload] =
    useState<AdminSubscriptionCatalogPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    String((location.state as { message?: string } | null)?.message || ""),
  );
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setPayload(await loadAdminSubscriptionCatalog());
    } catch (requestError) {
      if (isAdminSubscriptionAuthenticationError(requestError)) {
        navigate(
          `/react/login?next=${encodeURIComponent(location.pathname)}`,
          { replace: true },
        );
        return;
      }
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load subscriptions.",
      );
    } finally {
      setLoading(false);
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    const loadTimer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(loadTimer);
  }, [load]);

  const summary = useMemo(() => {
    const categories = payload?.categories || [];
    const items = categories.flatMap((category) => category.items || []);
    const holidays = items.reduce(
      (count, item) =>
        count + (item.delivery_exclusions?.excluded_dates || []).length,
      0,
    );
    return {
      categories: categories.length,
      activeCategories: categories.filter((category) => category.is_active).length,
      items: items.length,
      activeItems: items.filter((item) => item.is_active).length,
      scheduleImages: scheduleCount(payload),
      holidays,
    };
  }, [payload]);

  async function seed() {
    if (!payload || working) return;
    setWorking("seed");
    setError("");
    try {
      await seedAdminSubscriptionCatalog(payload.subscription_csrf_token);
      setNotice("Default subscription catalogue added.");
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to seed subscriptions.",
      );
    } finally {
      setWorking("");
    }
  }

  async function removeCategory(categoryId: string) {
    if (!payload || working) return;
    setWorking(categoryId);
    setError("");
    try {
      await deleteAdminSubscriptionCategory(
        categoryId,
        payload.subscription_csrf_token,
      );
      setNotice("Subscription category deleted.");
      setPendingDelete(null);
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Delete failed.",
      );
    } finally {
      setWorking("");
    }
  }

  async function removeItem(categoryId: string, itemId: string) {
    if (!payload || working) return;
    setWorking(itemId);
    setError("");
    try {
      await deleteAdminSubscriptionItem(
        categoryId,
        itemId,
        payload.subscription_csrf_token,
      );
      setNotice("Subscription item deleted.");
      setPendingDelete(null);
      await load();
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : "Delete failed.",
      );
    } finally {
      setWorking("");
    }
  }

  const filteredCategories = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return (payload?.categories || []).filter((category) => {
      if (statusFilter === "active" && !category.is_active) return false;
      if (statusFilter === "inactive" && category.is_active) return false;
      if (!q) return true;
      const catText = `${category.name} ${category.description || ""}`.toLowerCase();
      const itemMatch = (category.items || []).some((it) =>
        `${it.name} ${it.description || ""}`.toLowerCase().includes(q),
      );
      return catText.includes(q) || itemMatch;
    });
  }, [debouncedSearch, payload?.categories, statusFilter]);

  const catTable = useTableControls({
    rows: filteredCategories,
    getRowId: (c) => c.id,
    initialPageSize: 10,
    resetKey: `${debouncedSearch}:${statusFilter}`,
  });

  if (loading && !payload) {
    return (
      <div className="sa-page">
        <AdminLoadingSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="sa-page">
      <div className="sa-container">
        <AdminPageHeader
          eyebrow="Commerce · Subscription catalogue"
          title="Subscription Catalogue"
          description="Manage plans, 4:5 carousel slides, weekly schedules, exact-date overrides, Sunday delivery and festival holidays."
          actions={
            <>
            <Link className="sa-button ghost" to="/admin/dashboard">
              Dashboard
            </Link>
            <button
              className="sa-button secondary"
              type="button"
              disabled={Boolean(working)}
              onClick={() => void seed()}
            >
              {working === "seed" ? "Adding…" : "Add defaults"}
            </button>
            <Link
              className="sa-button primary"
              to="/admin/subscriptions/categories/new"
            >
              Add category
            </Link>
            </>
          }
        />

        <AdminErrorBanner message={error} onRetry={() => void load()} />
        {notice && (
          <div className="sa-alert success">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice("")}>×</button>
          </div>
        )}

        <AdminStatGrid>
          <AdminStatCard label="Categories" value={summary.categories} />
          <AdminStatCard label="Active categories" value={summary.activeCategories} />
          <AdminStatCard label="Subscription items" value={summary.items} />
          <AdminStatCard label="Active items" value={summary.activeItems} />
          <AdminStatCard label="Carousel images" value={summary.scheduleImages} accent />
          <AdminStatCard label="Holiday dates" value={summary.holidays} />
        </AdminStatGrid>

        <AdminFilterToolbar
          searchId="sub-search"
          searchLabel="Search subscription plans & categories"
          searchValue={searchInput}
          onSearchChange={setSearchInput}
          searchPlaceholder="Plan category or subscription item…"
          hasActiveFilters={Boolean(searchInput.trim() || statusFilter !== "all")}
          onReset={() => {
            setSearchInput("");
            setStatusFilter("all");
          }}
          onRefresh={() => void load()}
          summaryText={`Showing ${filteredCategories.length} of ${(payload?.categories || []).length} subscription category(s)`}
          filters={
            <div className="mr-admin-field" style={{ minWidth: 150 }}>
              <label htmlFor="sub-status">Status</label>
              <select
                id="sub-status"
                className="mr-admin-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as "all" | "active" | "inactive")}
              >
                <option value="all">All statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          }
        />

        {filteredCategories.length === 0 ? (
          <AdminEmptyPanel
            title="No subscription categories match"
            description="Adjust the current filters or add a subscription category."
            action={
              <Link className="sa-button primary" to="/admin/subscriptions/categories/new">
                Add category
              </Link>
            }
          />
        ) : (
          <div className="sa-category-list">
            {catTable.pagedRows.map((category) => (
              <section className="sa-panel" key={category.id}>
                <div className="sa-category-head">
                  <div className="sa-category-title">
                    {category.image_url ? (
                      <img
                        src={adminSubscriptionAssetUrl(category.image_url)}
                        alt=""
                      />
                    ) : (
                      <div className="sa-image-placeholder">SUB</div>
                    )}
                    <div>
                      <span className="sa-order">#{category.serial_number || 1}</span>
                      <h2>{category.name}</h2>
                      <p>{category.description || "No category description."}</p>
                    </div>
                  </div>
                  <div className="sa-actions">
                    <span
                      className={`sa-status ${category.is_active ? "active" : "inactive"}`}
                    >
                      {category.is_active ? "Active" : "Inactive"}
                    </span>
                    <Link
                      className="sa-button secondary small"
                      to={`/admin/subscriptions/categories/${category.id}/edit`}
                    >
                      Edit
                    </Link>
                    <Link
                      className="sa-button primary small"
                      to={`/admin/subscriptions/categories/${category.id}/items/new`}
                    >
                      Add item
                    </Link>
                    <button
                      className="sa-button danger small"
                      type="button"
                      disabled={working === category.id}
                      onClick={() => setPendingDelete({
                        kind: "category",
                        categoryId: category.id,
                        name: category.name,
                      })}
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <div className="sa-item-grid">
                  {(category.items || []).map((item) => {
                    const slides =
                      (item.content_schedule?.weekday_entries || []).filter(
                        (entry) => entry.is_active && entry.image_url,
                      ).length +
                      (item.content_schedule?.date_entries || []).filter(
                        (entry) => entry.is_active && entry.image_url,
                      ).length;
                    const holidays =
                      item.delivery_exclusions?.excluded_dates?.length || 0;
                    return (
                      <article className="sa-item-card" key={item.id}>
                        <div className="sa-item-media">
                          <AdminSubscriptionCarousel item={item} />
                          <span
                            className={`sa-status ${item.is_active ? "active" : "inactive"}`}
                          >
                            {item.is_active ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <div className="sa-item-body">
                          <span className="sa-order">#{item.serial_number || 1}</span>
                          <h3>{item.name}</h3>
                          <p>{item.description || "No description."}</p>
                          <div className="sa-item-meta">
                            <span>{slides} schedule slide(s)</span>
                            <span>{holidays} holiday(s)</span>
                            <span>
                              {(item.delivery_exclusions?.excluded_weekdays || [])
                                .map((day) => day.slice(0, 3))
                                .join(", ") || "No weekly exclusions"}
                            </span>
                          </div>
                          <div className="sa-actions">
                            <Link
                              className="sa-button primary small"
                              to={`/admin/subscriptions/categories/${category.id}/items/${item.id}/edit`}
                            >
                              Edit schedule
                            </Link>
                            <button
                              className="sa-button danger small"
                              type="button"
                              disabled={working === item.id}
                              onClick={() => setPendingDelete({
                                kind: "item",
                                categoryId: category.id,
                                itemId: item.id,
                                name: item.name,
                              })}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  {(category.items || []).length === 0 && (
                    <div className="sa-empty compact">No subscription items.</div>
                  )}
                </div>
              </section>
            ))}
            <AdminPagination
              totalItems={catTable.totalItems}
              page={catTable.page}
              pageSize={catTable.pageSize}
              onPageChange={catTable.setPage}
              onPageSizeChange={catTable.setPageSize}
              itemLabel="subscription categories"
            />
          </div>
        )}

        <AdminConfirmModal
          open={Boolean(pendingDelete)}
          title={pendingDelete?.kind === "category" ? "Delete subscription category?" : "Delete subscription item?"}
          description={
            pendingDelete?.kind === "category"
              ? `Delete “${pendingDelete.name}” and every subscription item inside it? This cannot be undone.`
              : `Delete subscription item “${pendingDelete?.name || ""}”? This cannot be undone.`
          }
          confirmLabel="Delete"
          busy={Boolean(working)}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => {
            if (!pendingDelete) return;
            if (pendingDelete.kind === "category") {
              void removeCategory(pendingDelete.categoryId);
            } else {
              void removeItem(
                pendingDelete.categoryId,
                pendingDelete.itemId,
              );
            }
          }}
        />
      </div>
    </div>
  );
}
