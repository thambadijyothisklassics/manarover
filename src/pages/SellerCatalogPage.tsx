import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "react-router-dom";

import {
  clearSellerCatalog,
  isAuthenticationError,
  isCsrfError,
  loadSellerCatalog,
  type SellerCatalogCategory,
  type SellerCatalogPayload,
  updateSellerCatalog,
  toggleSellerSharedItem,
  toggleSellerSharedCategory,
} from "../services/sellerCatalogApi";
import "../styles/seller-catalog-react.css"; 

type NoticeKind = "success" | "error" | "info";

interface Notice {
  kind: NoticeKind;
  text: string;
}

type CatalogueMode = "quick" | "general" | "farmer";
const MODES: CatalogueMode[] = ["quick", "general", "farmer"];
const modeLabel = (mode: CatalogueMode): string => mode === "quick" ? "Quick Delivery" : mode === "general" ? "General Delivery" : "Farmer Products";
const categoryMode = (category: {delivery_type?: string; catalogue_channel?: string}): CatalogueMode =>
  category.catalogue_channel === "farmer" ? "farmer" :
  category.delivery_type === "instant_delivery" ? "quick" : "general";

type DeliveryTimeFilter = "" | "morning" | "evening" | "both";
type DeliveryTypeFilter =
  | ""
  | "instant_delivery"
  | "one_day_delivery";

interface CatalogFilterOption {
  value: string;
  label: string;
}

interface SellerCatalogFilterOptions {
  product_types?: string[];
  delivery_time_slots?: CatalogFilterOption[];
  delivery_types?: CatalogFilterOption[];
}

type FilterableSellerCatalogCategory = SellerCatalogCategory & {
  product_type?: string;
  delivery_time_slot?: Exclude<DeliveryTimeFilter, "">;
  delivery_type?: Exclude<DeliveryTypeFilter, "">;
  catalogue_channel?: "standard" | "farmer";
  catalogue_scope?: CatalogueMode;
};

type FilterableSellerCatalogPayload = SellerCatalogPayload & {
  filter_options?: SellerCatalogFilterOptions;
};

interface CategoryMasterCheckboxProps {
  checked: boolean;
  indeterminate: boolean;
  categoryId: string;
  onChange: (categoryId: string, checked: boolean) => void;
}

function CategoryMasterCheckbox({
  checked,
  indeterminate,
  categoryId,
  onChange,
}: CategoryMasterCheckboxProps) {
  const checkboxRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (checkboxRef.current) {
      checkboxRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <input
      ref={checkboxRef}
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(categoryId, event.target.checked)}
      aria-label={`Select all items in category ${categoryId}`}
    />
  );
}

function safeNumber(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function normalizedText(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

function deliveryTimeLabel(value: unknown): string {
  const normalized = normalizedText(value);
  if (normalized === "morning") return "Morning";
  if (normalized === "evening") return "Evening";
  return "Morning & Evening";
}

function deliveryTypeLabel(value: unknown): string {
  return normalizedText(value) === "instant_delivery"
    ? "Quick Delivery"
    : "General Delivery";
}

function getMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message.trim()
    ? error.message
    : fallback;
}

export function SellerCatalogPage() {
  const [payload, setPayload] =
    useState<FilterableSellerCatalogPayload | null>(null);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [search, setSearch] = useState("");
  const [requestedMode, setRequestedMode] = useState<CatalogueMode | "">("");
  const [productTypeFilter, setProductTypeFilter] = useState("");
  const [deliveryTimeFilter, setDeliveryTimeFilter] =
    useState<DeliveryTimeFilter>("");
  const [deliveryTypeFilter, setDeliveryTypeFilter] =
    useState<DeliveryTypeFilter>("");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [togglingId, setTogglingId] = useState("");

  const assignedModes: CatalogueMode[] = (payload?.permitted_channels || [])
    .filter((value): value is CatalogueMode => MODES.includes(value as CatalogueMode));
  const activeMode = assignedModes.includes(requestedMode as CatalogueMode)
    ? requestedMode as CatalogueMode : assignedModes[0] || "";
  const allCategories = (payload?.active_categories || []) as FilterableSellerCatalogCategory[];
  // Server filters the response; the client also hides every nonassigned catalogue.
  const categories = allCategories.filter(category =>
    assignedModes.includes(categoryMode(category)) && categoryMode(category) === activeMode);

  const csrfToken = payload?.csrf_token || "";
  const currencySymbol = payload?.currency_symbol || "₹";

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setNotice(null);

      try {
        const response = await loadSellerCatalog();

        if (cancelled) return;

        setPayload(response);
        setSelectedItemIds(
          new Set(response.selection?.selected_item_ids || []),
        );
      } catch (error) {
        if (cancelled) return;

        if (isAuthenticationError(error)) {
          window.location.assign(
            "/react/login?next=/seller/catalog-selection",
          );
          return;
        }

        setNotice({
          kind: "error",
          text: getMessage(error, "Unable to load the seller catalogue."),
        });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  const productTypeOptions = useMemo(() => {
    const values = new Set<string>();

    (payload?.filter_options?.product_types || []).forEach((value) => {
      const clean = String(value || "").trim();
      if (clean) values.add(clean);
    });

    categories.forEach((category) => {
      const clean = String(category.product_type || "").trim();
      if (clean) values.add(clean);
    });

    return Array.from(values).sort((left, right) =>
      left.localeCompare(right),
    );
  }, [categories, payload?.filter_options?.product_types]);

  const visibleCategories = useMemo(() => {
    const query = normalizedText(search);

    return categories.filter((category) => {
      const categoryProductType = normalizedText(
        category.product_type,
      );
      const categoryDeliveryTime = normalizedText(
        category.delivery_time_slot || "both",
      );
      const categoryDeliveryType = normalizedText(
        category.delivery_type || "one_day_delivery",
      );

      if (
        productTypeFilter &&
        categoryProductType !== normalizedText(productTypeFilter)
      ) {
        return false;
      }

      if (deliveryTimeFilter) {
        const matchesDeliveryTime =
          deliveryTimeFilter === "both"
            ? categoryDeliveryTime === "both"
            : categoryDeliveryTime === deliveryTimeFilter ||
              categoryDeliveryTime === "both";

        if (!matchesDeliveryTime) return false;
      }

      if (
        deliveryTypeFilter &&
        categoryDeliveryType !== deliveryTypeFilter
      ) {
        return false;
      }

      if (!query) return true;

      const categoryText = [
        category.name,
        category.description,
        category.product_type,
        deliveryTimeLabel(category.delivery_time_slot),
        deliveryTypeLabel(category.delivery_type),
        ...category.items.flatMap((item) => [
          item.name,
          item.description,
          item.group_name,
          item.size,
          item.unit_label,
        ]),
      ]
        .map(normalizedText)
        .join(" ");

      return categoryText.includes(query);
    });
  }, [
    categories,
    deliveryTimeFilter,
    deliveryTypeFilter,
    productTypeFilter,
    search,
  ]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      productTypeFilter ||
      deliveryTimeFilter ||
      deliveryTypeFilter,
  );

  function clearFilters() {
    setSearch("");
    setProductTypeFilter("");
    setDeliveryTimeFilter("");
    setDeliveryTypeFilter("");
  }

  const selectionSummary = useMemo(() => {
    const categoryIds = new Set<string>();

    categories.forEach((category) => {
      if (
        category.items.some((item) => selectedItemIds.has(item.id))
      ) {
        categoryIds.add(category.id);
      }
    });

    return {
      categoryCount: categoryIds.size,
      itemCount: categories.reduce((total, category) => total +
        category.items.filter(item => selectedItemIds.has(item.id)).length, 0),
    };
  }, [categories, selectedItemIds]);

  function categorySelection(category: SellerCatalogCategory) {
    const itemIds = category.items.map((item) => item.id);
    const selectedCount = itemIds.filter((id) =>
      selectedItemIds.has(id),
    ).length;

    return {
      checked: itemIds.length > 0 && selectedCount === itemIds.length,
      indeterminate:
        selectedCount > 0 && selectedCount < itemIds.length,
    };
  }

  function setCategory(categoryId: string, checked: boolean) {
    const category = categories.find(
      (entry) => entry.id === categoryId,
    );

    if (!category) return;

    setSelectedItemIds((current) => {
      const next = new Set(current);

      category.items.forEach((item) => {
        if (checked) {
          next.add(item.id);
        } else {
          next.delete(item.id);
        }
      });

      return next;
    });
  }

  function toggleItem(
    itemId: string,
    event: ChangeEvent<HTMLInputElement>,
  ) {
    const checked = event.target.checked;

    setSelectedItemIds((current) => {
      const next = new Set(current);

      if (checked) {
        next.add(itemId);
      } else {
        next.delete(itemId);
      }

      return next;
    });
  }

  function selectAllItems() {
    // Keep selections in OTHER assigned channels when changing this tab.
    setSelectedItemIds(current => new Set([...current, ...categories.flatMap(
      category => category.items.map(item => item.id))]));
  }

  function unselectAllItems() {
    const visibleIds = new Set(categories.flatMap(category => category.items.map(item => item.id)));
    setSelectedItemIds(current => new Set([...current].filter(id => !visibleIds.has(id))));
  }

  function getFullySelectedCategoryIds(): string[] {
    // Preserve other allowed modes, whose selected item IDs remain in the payload.
    return allCategories.filter(category => assignedModes.includes(categoryMode(category)) &&
      category.items.length > 0 && category.items.every(item => selectedItemIds.has(item.id)))
      .map(category => category.id);
  }

  async function submitSelection(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!csrfToken) {
      setNotice({
        kind: "error",
        text: "The security token is unavailable. Refresh the page.",
      });
      return;
    }

    setSaving(true);
    setNotice(null);

    try {
      const response = await updateSellerCatalog(
        csrfToken,
        Array.from(selectedItemIds),
        getFullySelectedCategoryIds(),
      );

      setPayload(response);
      setSelectedItemIds(
        new Set(response.selection?.selected_item_ids || []),
      );
      setNotice({
        kind: "success",
        text:
          response.message ||
          "Seller catalogue updated successfully.",
      });
    } catch (error) {
      if (isCsrfError(error)) {
        window.location.reload();
        return;
      }

      if (isAuthenticationError(error)) {
        window.location.assign(
          "/react/login?next=/seller/catalog-selection",
        );
        return;
      }

      setNotice({
        kind: "error",
        text: getMessage(
          error,
          "Unable to update the seller catalogue.",
        ),
      });
    } finally {
      setSaving(false);
    }
  }

  async function toggleSharedCategory(categoryId: string, name: string, enabled: boolean) {
    if (!csrfToken || saving || clearing || togglingId) return;
    const savedIds = new Set(payload?.selection?.selected_item_ids || []);
    const hasUnappliedSelections = savedIds.size !== selectedItemIds.size ||
      [...savedIds].some(id => !selectedItemIds.has(id));
    if (hasUnappliedSelections && !window.confirm(
      "Unsaved checkbox changes will be discarded by this immediate action. Continue?")) return;
    setTogglingId(`category:${categoryId}`); setNotice(null);
    try {
      const response = await toggleSellerSharedCategory(csrfToken, categoryId, enabled);
      setPayload(response);
      setSelectedItemIds(new Set(response.selection?.selected_item_ids || []));
      setNotice({kind: "success", text: `${name} ${enabled ? "activated" : "deactivated"} for your shop only. Admin category unchanged.`});
    } catch (error) {
      if (isCsrfError(error)) { window.location.reload(); return; }
      setNotice({kind: "error", text: getMessage(error, "Unable to update your category selection.")});
    } finally { setTogglingId(""); }
  }

  async function toggleSharedItem(itemId: string, name: string) {
    if (!csrfToken || saving || clearing || togglingId) return;
    const savedIds = new Set(payload?.selection?.selected_item_ids || []);
    const hasUnappliedSelections = savedIds.size !== selectedItemIds.size ||
      [...savedIds].some(id => !selectedItemIds.has(id));
    if (hasUnappliedSelections && !window.confirm(
      "You have unsaved checkbox changes. This quick action saves one item's status " +
      "and reloads your saved selection, discarding unsaved changes. Continue?")) return;
    const enabled = !savedIds.has(itemId);
    setTogglingId(itemId); setNotice(null);
    try {
      const response = await toggleSellerSharedItem(csrfToken, itemId, enabled);
      setPayload(response);
      setSelectedItemIds(new Set(response.selection?.selected_item_ids || []));
      setNotice({kind: "success", text: `${name} ${enabled ? "activated" : "deactivated"} for your shop only. Admin catalogue unchanged.`});
    } catch (error) {
      if (isCsrfError(error)) { window.location.reload(); return; }
      setNotice({kind: "error", text: getMessage(error, "Unable to update this shared item.")});
    } finally { setTogglingId(""); }
  }

  async function clearSelection() {
    if (
      !window.confirm(
        "Unselect all categories and items?",
      )
    ) {
      return;
    }

    if (!csrfToken) {
      setNotice({
        kind: "error",
        text: "The security token is unavailable. Refresh the page.",
      });
      return;
    }

    setClearing(true);
    setNotice(null);

    try {
      const response = await clearSellerCatalog(csrfToken);

      setPayload(response);
      setSelectedItemIds(new Set());
      setNotice({
        kind: "success",
        text:
          response.message ||
          "All seller catalogue selections were cleared.",
      });
    } catch (error) {
      if (isCsrfError(error)) {
        window.location.reload();
        return;
      }

      if (isAuthenticationError(error)) {
        window.location.assign(
          "/react/login?next=/seller/catalog-selection",
        );
        return;
      }

      setNotice({
        kind: "error",
        text: getMessage(
          error,
          "Unable to clear the seller catalogue.",
        ),
      });
    } finally {
      setClearing(false);
    }
  }

  if (loading) {
    return (
      <main className="seller-catalog-react-page">
        <section
          className="seller-catalog-loading"
          aria-busy="true"
        >
          <div className="seller-catalog-spinner" />
          <p>Loading seller catalogue…</p>
        </section>
      </main>
    );
  }

  return (
    <main className="seller-catalog-react-page">
      <div className="seller-catalog-container">
      <section className="seller-catalog-heading">
        <div>
          <span className="eyebrow">
            Seller catalogue management
          </span>
          <h1>Select Categories and Sub-items</h1>
          <p>
            Shared admin products are selected separately from your own custom items.
            Activate or deactivate a shared product for your shop only; you cannot edit the admin's product details.
          </p>
        </div>

        <Link className="button primary" to="/seller/custom-catalogues">Custom Catalogues (My Created Items)</Link>
        <Link className="button" to="/seller/catalog-proposals">Submit Category / Item for Approval</Link>
        <Link className="button secondary" to="/dashboard">
          Back to Dashboard
        </Link>
      </section>

      {notice && (
        <div
          className={`seller-catalog-notice ${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          {notice.text}
        </div>
      )}

      {assignedModes.length > 0 && <nav className="seller-catalog-role-tabs" aria-label="Assigned seller catalogues">
        {assignedModes.map(mode => <button key={mode} type="button"
          className={activeMode === mode ? "active" : ""} aria-pressed={activeMode === mode}
          onClick={() => {setRequestedMode(mode); setSearch(""); setProductTypeFilter(""); setDeliveryTimeFilter(""); setDeliveryTypeFilter("");}}>
          {mode === "farmer" ? "🌾" : mode === "quick" ? "⚡" : "📅"} {modeLabel(mode)}
        </button>)}
      </nav>}
      {payload && !assignedModes.length && <section className="seller-catalog-notice info" role="status">
        You do not have any assigned seller catalogue roles. Contact your administrator.
      </section>}
      <section className="seller-selection-summary">
        <article>
          <strong>{selectionSummary.categoryCount}</strong>
          <span>Selected categories</span>
        </article>
        <article>
          <strong>{selectionSummary.itemCount}</strong>
          <span>Selected items</span>
        </article>
        <article>
          <strong>{categories.length}</strong>
          <span>Active admin categories</span>
        </article>
        <article>
          <strong>
            {categories.reduce(
                (total, category) =>
                  total + category.items.length,
                0,
              )}
          </strong>
          <span>Active admin items</span>
        </article>
      </section>

      <section className="seller-catalog-toolbar">
        <div className="seller-catalog-filter-grid">
          <label className="seller-catalog-filter-field">
            <span>Search</span>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search categories or items..."
              aria-label="Search seller catalogue"
            />
          </label>

          <label className="seller-catalog-filter-field">
            <span>Product type</span>
            <select
              value={productTypeFilter}
              onChange={(event) =>
                setProductTypeFilter(event.target.value)
              }
            >
              <option value="">All product types</option>
              {productTypeOptions.map((productType) => (
                <option key={productType} value={productType}>
                  {productType}
                </option>
              ))}
            </select>
          </label>

          <label className="seller-catalog-filter-field">
            <span>Delivery time</span>
            <select
              value={deliveryTimeFilter}
              onChange={(event) =>
                setDeliveryTimeFilter(
                  event.target.value as DeliveryTimeFilter,
                )
              }
            >
              <option value="">All delivery times</option>
              <option value="morning">Morning</option>
              <option value="evening">Evening</option>
              <option value="both">Morning & Evening (Both)</option>
            </select>
          </label>

          {activeMode !== "farmer" && <label className="seller-catalog-filter-field">
            <span>Delivery type</span>
            <select
              value={deliveryTypeFilter}
              onChange={(event) =>
                setDeliveryTypeFilter(
                  event.target.value as DeliveryTypeFilter,
                )
              }
            >
              <option value="">All delivery types</option>
              {assignedModes.includes("quick") && <option value="instant_delivery">Quick Delivery</option>}
              {assignedModes.includes("general") && <option value="one_day_delivery">General Delivery</option>}
            </select>
          </label>}
        </div>

        <div className="seller-toolbar-actions">
          {hasActiveFilters && (
            <button
              className="button secondary"
              type="button"
              onClick={clearFilters}
            >
              Clear Filters
            </button>
          )}
          <button
            className="button secondary"
            type="button"
            onClick={selectAllItems}
            disabled={!categories.length}
          >
            Select All
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={unselectAllItems}
            disabled={!selectedItemIds.size}
          >
            Unselect All
          </button>
        </div>

        <small className="seller-catalog-result-count" aria-live="polite">
          Showing {visibleCategories.length} of {categories.length} categories
        </small>
      </section>

      {categories.length ? (
        <>
          <form onSubmit={submitSelection}>
            <div className="seller-category-list">
              {visibleCategories.map((category) => {
                const categoryState =
                  categorySelection(category);

                return (
                  <section
                    className="seller-category-card"
                    key={category.id}
                  >
                    <div className="seller-category-header">
                      <label className="seller-category-checkbox">
                        <CategoryMasterCheckbox
                          categoryId={category.id}
                          checked={categoryState.checked}
                          indeterminate={
                            categoryState.indeterminate
                          }
                          onChange={setCategory}
                        />

                        <span>
                          <strong>{category.name}</strong>
                          <small>
                            {category.items.length} active item
                            {category.items.length === 1
                              ? ""
                              : "s"}
                          </small>
                        </span>
                      </label>

                      <div className="seller-category-actions">
                        <button
                          type="button"
                          className="seller-text-button"
                          onClick={() =>
                            setCategory(category.id, true)
                          }
                        >
                          Select category
                        </button>
                        <button
                          type="button"
                          className="seller-text-button danger"
                          onClick={() =>
                            setCategory(category.id, false)
                          }
                        >
                          Unselect category
                        </button>
                        <button type="button" className="seller-text-button"
                          disabled={saving || clearing || !!togglingId || !csrfToken}
                          onClick={() => void toggleSharedCategory(category.id, category.name, !category.items.every(item =>
                            (payload?.selection?.selected_item_ids || []).includes(item.id)))}>
                          {togglingId === `category:${category.id}` ? "Updating…" :
                            category.items.every(item => (payload?.selection?.selected_item_ids || []).includes(item.id))
                              ? "Deactivate category for my shop" : "Activate category for my shop"}
                        </button>
                      </div>
                    </div>

                    {category.description && (
                      <p className="seller-category-description">
                        {category.description}
                      </p>
                    )}

                    <div className="seller-category-filter-meta">
                      <span>{category.product_type || "Juices"}</span>
                      <span>
                        {deliveryTimeLabel(category.delivery_time_slot)}
                      </span>
                      <span>
                        {deliveryTypeLabel(category.delivery_type)}
                      </span>
                    </div>

                    <div className="seller-item-grid">
                      {category.items.map((item) => (
                        <div className="seller-shared-entry" key={item.id}>
                        <label className="seller-item-card">
                          <input
                            type="checkbox"
                            checked={selectedItemIds.has(item.id)}
                            onChange={(event) =>
                              toggleItem(item.id, event)
                            }
                          />

                          <div className="seller-item-checkmark">
                            ✓
                          </div>

                          <div className="seller-item-image">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={item.name}
                                loading="lazy"
                              />
                            ) : (
                              <span aria-hidden="true">🛍️</span>
                            )}
                          </div>

                          <div className="seller-item-content">
                            <span className="seller-item-group">
                              {item.group_name ||
                                "Available Items"}
                            </span>

                            <h3>{item.name}</h3>

                            {item.description && (
                              <p>{item.description}</p>
                            )}

                            <div className="seller-item-meta">
                              <span>
                                {item.size ||
                                  item.unit_label ||
                                  "Fresh serving"}
                              </span>

                              {safeNumber(item.price) > 0 && (
                                <strong>
                                  {currencySymbol}
                                  {safeNumber(item.price).toFixed(2)}
                                </strong>
                              )}
                            </div>
                          </div>
                        </label>
                        <div className="seller-shared-status">
                          <span className={selectedItemIds.has(item.id) ? "enabled" : "disabled"}>
                            {selectedItemIds.has(item.id) ? "Selected for my shop" : "Not selected for my shop"}
                          </span>
                          <button type="button" className="button secondary"
                            disabled={saving || clearing || !!togglingId || !csrfToken}
                            onClick={() => void toggleSharedItem(item.id, item.name)}>
                            {togglingId === item.id ? "Updating…" :
                              (payload?.selection?.selected_item_ids || []).includes(item.id) ? "Deactivate for my shop" : "Activate for my shop"}
                          </button>
                        </div>
                        </div>
                      ))}
                    </div>
                  </section>
                );
              })}
            </div>

            {!visibleCategories.length && (
              <section className="seller-catalog-empty">
                <div aria-hidden="true">⌕</div>
                <h2>No matching categories or items</h2>
                <p>Try changing the search or clearing the filters.</p>
              </section>
            )}

            <div className="seller-catalog-savebar">
              <div>
                <strong>
                  {selectionSummary.itemCount} item(s) selected
                </strong>
                <small>
                  This selection affects only your shop, not the admin catalogue.
                  Save checkbox changes here, or use each item's Activate/Deactivate button.
                </small>
              </div>

              <button
                className="button primary"
                type="submit"
                disabled={saving || clearing || !csrfToken}
              >
                {saving ? "Updating…" : "Update Selection"}
              </button>
            </div>
          </form>

          <div className="seller-clear-form">
            <button
              className="button danger"
              type="button"
              onClick={clearSelection}
              disabled={
                clearing ||
                saving ||
                !selectedItemIds.size ||
                !csrfToken
              }
            >
              {clearing
                ? "Clearing…"
                : "Clear Complete Selection"}
            </button>
          </div>
        </>
      ) : (
        <section className="seller-catalog-empty">
          <div aria-hidden="true">🛍️</div>
          <h2>No active categories are available</h2>
          <p>
            The administrator must activate at least one category
            and one sub-item.
          </p>
        </section>
      )}
      </div>
    </main>
  );
}
