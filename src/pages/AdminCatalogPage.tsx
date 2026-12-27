import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  ChevronRight,
  Edit3,
  FolderPlus,
  FolderTree,
  Layers,
  Package,
  Plus,
  Sprout,
  Trash2,
  Truck,
  Zap,
} from "lucide-react";

import {
  AdminConfirmModal,
  AdminEmptyPanel,
  AdminErrorBanner,
  AdminFilterToolbar,
  AdminLoadingSkeleton,
  AdminPageHeader,
  AdminPagination,
  AdminRowActionMenu,
  AdminSortButton,
  AdminStatusBadge,
  exportRowsToCsv,
  formatInr,
  useDebouncedValue,
  useTableControls,
} from "../components/AdminUi";
import {
  buildCategoryTree,
  categoryAdminMode,
  collectCategoryIdsInSubtree,
  type AdminCatalogMode,
} from "../lib/categoryTree";
import {
  deleteAdminCategory,
  deleteAdminItem,
  isCoreAuthenticationError,
  isCoreCsrfError,
  loadAdminCatalog,
  loadDefaultCatalog,
  type CatalogCategory,
  type CatalogItem,
  type CoreApiResponse,
} from "../services/coreCommerceApi";

type RightTab = "products" | "subcategories" | "details";
type ProductSortKey = "name" | "category" | "price" | "stock" | "eta" | "status";
type CategorySortKey = "serial" | "name" | "level" | "children" | "items" | "status";

interface FlattenedProductRow {
  item: CatalogItem;
  category: CatalogCategory;
  categoryPath: string;
}

type ConfirmTarget =
  | { kind: "defaults" }
  | { kind: "category"; category: CatalogCategory }
  | { kind: "item"; category: CatalogCategory; itemId: string; itemName: string }
  | null;

export function AdminCatalogPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const searchParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const deliveryParam = searchParams.get("delivery");
  const selectedCategoryId = searchParams.get("category") || null;

  const selectedDelivery: Exclude<AdminCatalogMode, "all"> =
    deliveryParam === "quick"
      ? "quick"
      : deliveryParam === "farmer"
        ? "farmer"
        : "general";

  const selectedDeliveryLabel =
    selectedDelivery === "quick"
      ? "Quick Commerce"
      : selectedDelivery === "farmer"
        ? "Farm Direct"
        : "RoverMart";

  const catalogQuery = `?delivery=${selectedDelivery}`;

  const [data, setData] = useState<CoreApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{
    type: "success" | "warning" | "danger";
    text: string;
  } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ConfirmTarget>(null);

  const [rightTab, setRightTab] = useState<RightTab>("products");
  const [includeDescendants, setIncludeDescendants] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [stockFilter, setStockFilter] = useState<"all" | "in_stock" | "low_stock" | "out_of_stock">(
    "all",
  );
  const [serialStart, setSerialStart] = useState("");
  const [serialEnd, setSerialEnd] = useState("");

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError("");

      try {
        const response = await loadAdminCatalog();
        setData(response);
      } catch (requestError) {
        if (isCoreAuthenticationError(requestError)) {
          navigate(`/react/login?next=${encodeURIComponent(location.pathname + location.search)}`, {
            replace: true,
          });
          return;
        }
        setError(
          requestError instanceof Error ? requestError.message : "Unable to load the catalogue.",
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [location.pathname, location.search, navigate],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const allCategories = useMemo(
    () => (data?.categories || []) as CatalogCategory[],
    [data?.categories],
  );

  const allById = useMemo(
    () => new Map(allCategories.map((cat) => [cat.id, cat])),
    [allCategories],
  );

  // Delivery channel counts across the full recursive catalogue.
  const deliveryCounts = useMemo(() => {
    const counts = {
      quick: { categories: 0, items: 0 },
      general: { categories: 0, items: 0 },
      farmer: { categories: 0, items: 0 },
    };
    allCategories.forEach((cat) => {
      const ch = categoryAdminMode(cat, allById);
      counts[ch].categories += 1;
      counts[ch].items += cat.items?.length || 0;
    });
    return counts;
  }, [allCategories, allById]);

  // Build recursive tree for current mode.
  const modeTree = useMemo(
    () => buildCategoryTree(allCategories, selectedDelivery, allCategories),
    [allCategories, selectedDelivery],
  );

  const selectedNode = useMemo(
    () => (selectedCategoryId ? modeTree.nodeById.get(selectedCategoryId) || null : null),
    [modeTree, selectedCategoryId],
  );

  const selectedAncestors = useMemo(
    () => (selectedNode ? modeTree.ancestorsOf(selectedNode.category.id) : []),
    [modeTree, selectedNode],
  );

  // Keep right tab sensible when navigating between nodes.
  useEffect(() => {
    if (!selectedNode && rightTab === "details") {
      setRightTab("products");
    }
  }, [selectedNode, rightTab]);

  function selectTreeCategory(categoryId: string | null) {
    if (!categoryId) {
      navigate(`/admin/catalog${catalogQuery}`);
      return;
    }
    navigate(`/admin/catalog${catalogQuery}&category=${encodeURIComponent(categoryId)}`);
  }

  function switchMode(mode: Exclude<AdminCatalogMode, "all">) {
    setSearchInput("");
    setStatusFilter("all");
    setStockFilter("all");
    setSerialStart("");
    setSerialEnd("");
    navigate(`/admin/catalog?delivery=${mode}`);
  }

  const serialRangeInvalid = useMemo(() => {
    if (!serialStart.trim() || !serialEnd.trim()) return false;
    const s = Number(serialStart);
    const e = Number(serialEnd);
    return Number.isFinite(s) && Number.isFinite(e) && s > e;
  }, [serialStart, serialEnd]);

  // Determine which category IDs are in scope on the right pane.
  const scopedCategoryIds = useMemo(() => {
    if (!selectedNode) return null;
    if (!includeDescendants) return new Set([selectedNode.category.id]);
    return new Set(collectCategoryIdsInSubtree(selectedNode));
  }, [selectedNode, includeDescendants]);

  const queryNorm = debouncedSearch.trim().toLowerCase();
  const sStartNum = serialStart.trim() ? Number(serialStart) : null;
  const sEndNum = serialEnd.trim() ? Number(serialEnd) : null;

  // Filtered category list (either direct children/descendants of selected node OR all mode categories).
  const visibleCategoryNodes = useMemo(() => {
    const baseNodes = selectedNode
      ? modeTree.orderedNodes.filter((node) => {
          if (node.category.id === selectedNode.category.id) return false;
          if (!includeDescendants) {
            return node.parentId === selectedNode.category.id;
          }
          return scopedCategoryIds?.has(node.category.id);
        })
      : modeTree.orderedNodes;

    return baseNodes.filter((node) => {
      const cat = node.category;
      if (statusFilter === "active" && cat.is_active === false) return false;
      if (statusFilter === "inactive" && cat.is_active !== false) return false;
      const serial = Number(cat.serial_number || 0);
      if (sStartNum !== null && Number.isFinite(sStartNum) && serial < sStartNum) return false;
      if (sEndNum !== null && Number.isFinite(sEndNum) && serial > sEndNum) return false;
      if (!queryNorm) return true;
      return [cat.name, cat.slug, cat.description, cat.product_type, cat.serial_number]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(queryNorm);
    });
  }, [
    includeDescendants,
    modeTree.orderedNodes,
    queryNorm,
    sEndNum,
    sStartNum,
    scopedCategoryIds,
    selectedNode,
    statusFilter,
  ]);

  // Flattened product list within selected category/subtree (or whole mode).
  const visibleProducts = useMemo<FlattenedProductRow[]>(() => {
    const rows: FlattenedProductRow[] = [];

    modeTree.orderedNodes.forEach((node) => {
      if (scopedCategoryIds && !scopedCategoryIds.has(node.category.id)) return;
      const serial = Number(node.category.serial_number || 0);
      if (sStartNum !== null && Number.isFinite(sStartNum) && serial < sStartNum) return;
      if (sEndNum !== null && Number.isFinite(sEndNum) && serial > sEndNum) return;

      const chain = modeTree
        .ancestorsOf(node.category.id)
        .map((c) => c.name)
        .join(" / ");

      (node.category.items || []).forEach((item) => {
        if (statusFilter === "active" && item.is_active === false) return;
        if (statusFilter === "inactive" && item.is_active !== false) return;

        const qty = Number(item.stock_quantity || 0);
        if (stockFilter === "in_stock" && qty <= 0) return;
        if (stockFilter === "low_stock" && (qty <= 0 || qty > 5)) return;
        if (stockFilter === "out_of_stock" && qty > 0) return;

        if (queryNorm) {
          const haystack = [
            item.name,
            item.sku,
            item.slug,
            item.group_name,
            item.brand,
            item.size,
            item.unit_label,
            node.category.name,
            chain,
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(queryNorm)) return;
        }

        rows.push({
          item,
          category: node.category,
          categoryPath: chain || node.category.name,
        });
      });
    });

    return rows;
  }, [modeTree, queryNorm, sEndNum, sStartNum, scopedCategoryIds, statusFilter, stockFilter]);

  const summary = useMemo(() => {
    const modeCats = modeTree.orderedNodes.map((n) => n.category);
    const items = modeCats.flatMap((c) => c.items || []);
    return {
      category_count: modeCats.length,
      active_category_count: modeCats.filter((c) => c.is_active !== false).length,
      max_depth: modeTree.maxDepth + (modeCats.length ? 1 : 0),
      item_count: items.length,
      low_stock_count: items.filter(
        (i) => i.is_active !== false && Number(i.stock_quantity || 0) <= 5,
      ).length,
    };
  }, [modeTree]);

  const filterResetKey = `${selectedDelivery}:${selectedCategoryId || "root"}:${debouncedSearch}:${statusFilter}:${stockFilter}:${serialStart}:${serialEnd}:${includeDescendants}`;

  const productTable = useTableControls<FlattenedProductRow, ProductSortKey>({
    rows: visibleProducts,
    getRowId: (row) => `${row.category.id}:${row.item.id}`,
    initialPageSize: 10,
    resetKey: filterResetKey,
    sortAccessors: {
      name: (row) => row.item.name,
      category: (row) => row.categoryPath,
      price: (row) => Number(row.item.price || 0),
      stock: (row) => Number(row.item.stock_quantity || 0),
      eta: (row) =>
        selectedDelivery === "quick"
          ? Number(row.item.quick_delivery_minutes || 60)
          : Number(row.item.delivery_days || 2),
      status: (row) => (row.item.is_active !== false ? 1 : 0),
    },
  });

  const categoryTable = useTableControls<
    (typeof visibleCategoryNodes)[number],
    CategorySortKey
  >({
    rows: visibleCategoryNodes,
    getRowId: (node) => node.category.id,
    initialPageSize: 10,
    resetKey: filterResetKey,
    sortAccessors: {
      serial: (node) => Number(node.category.serial_number || 0),
      name: (node) => node.category.name,
      level: (node) => node.depth,
      children: (node) => node.children.length,
      items: (node) => node.totalItemCount,
      status: (node) => (node.category.is_active !== false ? 1 : 0),
    },
  });

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      statusFilter !== "all" ||
      stockFilter !== "all" ||
      serialStart.trim() ||
      serialEnd.trim(),
  );

  function clearAllFilters() {
    setSearchInput("");
    setStatusFilter("all");
    setStockFilter("all");
    setSerialStart("");
    setSerialEnd("");
  }

  async function executeConfirmedAction() {
    if (!confirmTarget || !data?.csrf_token) return;

    if (confirmTarget.kind === "defaults") {
      setWorking("defaults");
      setNotice(null);
      try {
        const res = await loadDefaultCatalog(data.csrf_token);
        setNotice({ type: "success", text: res.message || "Default catalogue updated." });
        window.dispatchEvent(new Event("admin-dashboard-updated"));
        await load(true);
        navigate("/admin/catalog?delivery=general");
      } catch (err) {
        if (isCoreCsrfError(err)) {
          window.location.reload();
          return;
        }
        setNotice({
          type: "danger",
          text: err instanceof Error ? err.message : "Unable to add default catalogue.",
        });
      } finally {
        setWorking("");
        setConfirmTarget(null);
      }
      return;
    }

    if (confirmTarget.kind === "category") {
      const category = confirmTarget.category;
      setWorking(`category-${category.id}`);
      setNotice(null);
      try {
        const res = await deleteAdminCategory(category.id, data.csrf_token);
        setNotice({ type: "success", text: res.message || `Deleted "${category.name}".` });
        window.dispatchEvent(new Event("admin-dashboard-updated"));
        if (selectedCategoryId === category.id) {
          navigate(`/admin/catalog${catalogQuery}`, { replace: true });
        }
        await load(true);
      } catch (err) {
        if (isCoreCsrfError(err)) {
          window.location.reload();
          return;
        }
        setNotice({
          type: "danger",
          text: err instanceof Error ? err.message : "Unable to delete category.",
        });
      } finally {
        setWorking("");
        setConfirmTarget(null);
      }
      return;
    }

    if (confirmTarget.kind === "item") {
      const { category, itemId, itemName } = confirmTarget;
      setWorking(`item-${itemId}`);
      setNotice(null);
      try {
        const res = await deleteAdminItem(category.id, itemId, data.csrf_token);
        setNotice({ type: "success", text: res.message || `Deleted "${itemName}".` });
        window.dispatchEvent(new Event("admin-dashboard-updated"));
        await load(true);
      } catch (err) {
        if (isCoreCsrfError(err)) {
          window.location.reload();
          return;
        }
        setNotice({
          type: "danger",
          text: err instanceof Error ? err.message : "Unable to delete product.",
        });
      } finally {
        setWorking("");
        setConfirmTarget(null);
      }
    }
  }

  function handleExportCsv(selectedOnly = false) {
    if (rightTab === "subcategories") {
      const source = selectedOnly
        ? categoryTable.sortedRows.filter((n) => categoryTable.selectedSet.has(n.category.id))
        : categoryTable.sortedRows;
      exportRowsToCsv(
        `categories-${selectedDelivery}.csv`,
        [
          { header: "Category Name", value: (n) => n.category.name },
          { header: "Slug", value: (n) => n.category.slug },
          { header: "Parent ID", value: (n) => n.category.parent_id || "" },
          { header: "Hierarchy Level", value: (n) => `Level ${n.depth + 1}` },
          { header: "Serial", value: (n) => n.category.serial_number ?? "" },
          { header: "Direct Children", value: (n) => n.children.length },
          { header: "Total Products", value: (n) => n.totalItemCount },
          { header: "Status", value: (n) => (n.category.is_active !== false ? "Active" : "Inactive") },
        ],
        source,
      );
      return;
    }

    const source = selectedOnly
      ? productTable.sortedRows.filter((row) =>
          productTable.selectedSet.has(`${row.category.id}:${row.item.id}`),
        )
      : productTable.sortedRows;

    exportRowsToCsv(
      `products-${selectedDelivery}.csv`,
      [
        { header: "Product Name", value: (r) => r.item.name },
        { header: "Category Path", value: (r) => r.categoryPath },
        { header: "SKU", value: (r) => r.item.sku || "" },
        { header: "Size", value: (r) => r.item.size || "" },
        { header: "Unit", value: (r) => r.item.unit_label || "" },
        { header: "Price (INR)", value: (r) => Number(r.item.price || 0) },
        { header: "Stock", value: (r) => Number(r.item.stock_quantity || 0) },
        {
          header: "ETA",
          value: (r) =>
            selectedDelivery === "quick"
              ? `${Number(r.item.quick_delivery_minutes || 60)} min`
              : `${Number(r.item.delivery_days || 2)} day(s)`,
        },
        { header: "Status", value: (r) => (r.item.is_active !== false ? "Active" : "Inactive") },
      ],
      source,
    );
  }

  if (loading && !data) {
    return <AdminLoadingSkeleton rows={4} />;
  }

  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  if (searchInput.trim()) {
    activeChips.push({
      key: "q",
      label: `Search: "${searchInput.trim()}"`,
      onClear: () => setSearchInput(""),
    });
  }
  if (statusFilter !== "all") {
    activeChips.push({
      key: "status",
      label: `Status: ${statusFilter === "active" ? "Active" : "Inactive"}`,
      onClear: () => setStatusFilter("all"),
    });
  }
  if (stockFilter !== "all") {
    activeChips.push({
      key: "stock",
      label: `Stock: ${stockFilter.replace(/_/g, " ")}`,
      onClear: () => setStockFilter("all"),
    });
  }
  if (serialStart.trim() || serialEnd.trim()) {
    activeChips.push({
      key: "serial",
      label: `Serial: ${serialStart || "1"}–${serialEnd || "∞"}`,
      onClear: () => {
        setSerialStart("");
        setSerialEnd("");
      },
    });
  }

  return (
    <>
      <AdminPageHeader
        eyebrow="Commerce · Catalogue Hierarchy"
        title={`${selectedDeliveryLabel} — Catalogue & Categories`}
        description="Browse parent categories, nested subcategories, and associated products with structured hierarchy controls."
        actions={
          <>
            <button
              className="mr-admin-btn secondary sm"
              type="button"
              onClick={() => setConfirmTarget({ kind: "defaults" })}
              disabled={working === "defaults"}
            >
              {working === "defaults" ? "Adding Defaults…" : "Add Default Catalogue"}
            </button>
            <Link className="mr-admin-btn secondary sm" to="/admin/seller-catalog-approvals">
              Seller Proposals
            </Link>
            <Link
              className="mr-admin-btn primary"
              to={`/admin/catalog/categories/new${catalogQuery}${
                selectedNode ? `&parent=${encodeURIComponent(selectedNode.category.id)}` : ""
              }`}
            >
              <Plus size={15} />
              <span>{selectedNode ? "Create Child Category" : "Create Category"}</span>
            </Link>
          </>
        }
      />

      <nav className="mr-cat-channel-tabs" aria-label="Choose commerce mode">
        <button
          type="button"
          onClick={() => switchMode("quick")}
          aria-current={selectedDelivery === "quick" ? "page" : undefined}
          className={`mr-cat-channel-tab ${selectedDelivery === "quick" ? "is-active" : ""}`}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Zap size={18} style={{ color: "var(--mr-red)" }} />
            <div style={{ textAlign: "left" }}>
              <strong>Quick Commerce</strong>
              <small>Express minutes-delivery</small>
            </div>
          </div>
          <span className="mr-admin-pill neutral">
            {deliveryCounts.quick.categories} cat · {deliveryCounts.quick.items}
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchMode("general")}
          aria-current={selectedDelivery === "general" ? "page" : undefined}
          className={`mr-cat-channel-tab ${selectedDelivery === "general" ? "is-active" : ""}`}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Truck size={18} style={{ color: "var(--mr-red)" }} />
            <div style={{ textAlign: "left" }}>
              <strong>RoverMart</strong>
              <small>Scheduled multi-day delivery</small>
            </div>
          </div>
          <span className="mr-admin-pill neutral">
            {deliveryCounts.general.categories} cat · {deliveryCounts.general.items}
          </span>
        </button>

        <button
          type="button"
          onClick={() => switchMode("farmer")}
          aria-current={selectedDelivery === "farmer" ? "page" : undefined}
          className={`mr-cat-channel-tab ${selectedDelivery === "farmer" ? "is-active" : ""}`}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Sprout size={18} style={{ color: "var(--mr-red)" }} />
            <div style={{ textAlign: "left" }}>
              <strong>Farm Direct</strong>
              <small>Farm-direct harvest products</small>
            </div>
          </div>
          <span className="mr-admin-pill neutral">
            {deliveryCounts.farmer.categories} cat · {deliveryCounts.farmer.items}
          </span>
        </button>
      </nav>

      <AdminErrorBanner message={error} onRetry={() => void load()} />
      {notice && <div className={`mr-admin-alert ${notice.type}`}>{notice.text}</div>}

      <div className="mr-admin-stat-strip">
        <div className="mr-admin-stat-tile">
          <span>Total Categories</span>
          <strong>{summary.category_count}</strong>
        </div>
        <div className="mr-admin-stat-tile">
          <span>Active Categories</span>
          <strong>{summary.active_category_count}</strong>
        </div>
        <div className="mr-admin-stat-tile">
          <span>Hierarchy Depth</span>
          <strong>
            {summary.max_depth} {summary.max_depth === 1 ? "Level" : "Levels"}
          </strong>
        </div>
        <div className="mr-admin-stat-tile">
          <span>Total Products</span>
          <strong>{summary.item_count}</strong>
        </div>
        <div className="mr-admin-stat-tile is-red">
          <span>Low-Stock Items</span>
          <strong>{summary.low_stock_count}</strong>
        </div>
      </div>

      {modeTree.orderedNodes.length === 0 ? (
        <AdminEmptyPanel
          icon={<Package size={26} />}
          title={`No ${selectedDeliveryLabel} categories yet`}
          description="Create your first parent category or populate default starter items."
          action={
            <>
              {selectedDelivery === "general" && (
                <button
                  className="mr-admin-btn secondary"
                  type="button"
                  onClick={() => setConfirmTarget({ kind: "defaults" })}
                >
                  Add Default Catalogue
                </button>
              )}
              <Link
                className="mr-admin-btn primary"
                to={`/admin/catalog/categories/new${catalogQuery}`}
              >
                Create First Category
              </Link>
            </>
          }
        />
      ) : (
        <div className="mr-catalog-workspace">
          <div className="mr-catalog-detail-pane">
            <section className="mr-catalog-context" aria-labelledby="catalog-context-title">
              <div className="mr-catalog-context-copy">
                <span className="mr-admin-eyebrow">Contextual category navigation</span>
                <h2 id="catalog-context-title">Choose a category</h2>
                <p>Use the compact selector to move through the existing hierarchy without reducing the table workspace.</p>
              </div>
              <div className="mr-catalog-context-control">
                <label htmlFor="catalog-category-selector">Category hierarchy</label>
                <select
                  id="catalog-category-selector"
                  className="mr-admin-select"
                  value={selectedNode?.category.id || ""}
                  onChange={(event) => selectTreeCategory(event.target.value || null)}
                >
                  <option value="">All {selectedDeliveryLabel}</option>
                  {modeTree.orderedNodes.map((node) => (
                    <option key={node.category.id} value={node.category.id}>
                      {`${"— ".repeat(node.depth)}${node.category.name} (${node.totalItemCount})`}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mr-catalog-root-chips" aria-label={`${selectedDeliveryLabel} root categories`}>
                <button
                  type="button"
                  className={`mr-catalog-root-chip ${selectedNode ? "" : "is-active"}`}
                  onClick={() => selectTreeCategory(null)}
                >
                  All categories
                </button>
                {modeTree.roots.map((root) => (
                  <button
                    type="button"
                    key={root.category.id}
                    className={`mr-catalog-root-chip ${
                      selectedAncestors.some((category) => category.id === root.category.id)
                        ? "is-active"
                        : ""
                    }`}
                    onClick={() => selectTreeCategory(root.category.id)}
                  >
                    {root.category.name}
                    <span>{root.totalItemCount}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Selected node summary & interactive breadcrumb */}
            <section className="mr-admin-card" style={{ display: "grid", gap: 14 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                  fontSize: 12.5,
                  color: "var(--mr-muted)",
                }}
                aria-label="Category hierarchy path"
              >
                <button
                  type="button"
                  style={{
                    border: 0,
                    background: "transparent",
                    padding: 0,
                    color: selectedNode ? "var(--mr-red)" : "var(--mr-ink)",
                    fontWeight: selectedNode ? 500 : 600,
                    cursor: "pointer",
                  }}
                  onClick={() => selectTreeCategory(null)}
                >
                  {selectedDeliveryLabel}
                </button>
                {selectedAncestors.map((ancestor, idx) => {
                  const isCurrent = idx === selectedAncestors.length - 1;
                  return (
                    <span
                      key={ancestor.id}
                      style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <ChevronRight size={13} />
                      {isCurrent ? (
                        <strong style={{ color: "var(--mr-ink)" }}>{ancestor.name}</strong>
                      ) : (
                        <button
                          type="button"
                          style={{
                            border: 0,
                            background: "transparent",
                            padding: 0,
                            color: "var(--mr-red)",
                            cursor: "pointer",
                            fontWeight: 500,
                          }}
                          onClick={() => selectTreeCategory(ancestor.id)}
                        >
                          {ancestor.name}
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>

              {selectedNode ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    justifyContent: "space-between",
                    gap: 16,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
                    {selectedNode.category.image_url ? (
                      <img
                        className="mr-thumb lg"
                        src={selectedNode.category.image_url}
                        alt={selectedNode.category.name}
                      />
                    ) : (
                      <div className="mr-thumb lg">
                        {selectedNode.category.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                          {selectedNode.category.name}
                        </h2>
                        <AdminStatusBadge
                          status={selectedNode.category.is_active !== false ? "active" : "inactive"}
                        />
                        <span className="mr-admin-pill neutral">
                          Level {selectedNode.depth + 1}
                        </span>
                        <span className="mr-admin-pill red">
                          {selectedNode.children.length} direct child(ren) · {selectedNode.totalItemCount} product(s)
                        </span>
                      </div>
                      <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--mr-muted)" }}>
                        {selectedNode.category.description || "No description provided."}
                      </p>
                    </div>
                  </div>

                  <div className="mr-admin-actions">
                    <Link
                      className="mr-admin-btn primary sm"
                      to={`/admin/catalog/categories/${encodeURIComponent(
                        selectedNode.category.id,
                      )}/items/new${catalogQuery}`}
                    >
                      <Plus size={14} />
                      <span>Add Product</span>
                    </Link>
                    <Link
                      className="mr-admin-btn secondary sm"
                      to={`/admin/catalog/categories/new${catalogQuery}&parent=${encodeURIComponent(
                        selectedNode.category.id,
                      )}`}
                    >
                      <FolderPlus size={14} />
                      <span>Add Subcategory</span>
                    </Link>
                    <Link
                      className="mr-admin-btn secondary sm"
                      to={`/admin/catalog/categories/${encodeURIComponent(
                        selectedNode.category.id,
                      )}/edit${catalogQuery}`}
                    >
                      <Edit3 size={14} />
                      <span>Edit</span>
                    </Link>
                    <button
                      type="button"
                      className="mr-admin-btn danger sm"
                      disabled={working === `category-${selectedNode.category.id}`}
                      onClick={() =>
                        setConfirmTarget({ kind: "category", category: selectedNode.category })
                      }
                    >
                      <Trash2 size={14} />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div>
                    <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                      All {selectedDeliveryLabel} Categories &amp; Products
                    </h2>
                    <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--mr-muted)" }}>
                      Choose a category above to inspect its nested subcategories and associated products.
                    </p>
                  </div>
                  <div className="mr-admin-actions">
                    <Link
                      className="mr-admin-btn primary sm"
                      to={`/admin/catalog/categories/new${catalogQuery}`}
                    >
                      <Plus size={14} />
                      <span>New Root Category</span>
                    </Link>
                  </div>
                </div>
              )}

              {/* Organized Right-Pane Tabs */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div className="mr-admin-tabs" role="tablist" aria-label="Catalogue views">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === "products"}
                    className={`mr-admin-tab ${rightTab === "products" ? "is-active" : ""}`}
                    onClick={() => setRightTab("products")}
                  >
                    Products ({visibleProducts.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={rightTab === "subcategories"}
                    className={`mr-admin-tab ${rightTab === "subcategories" ? "is-active" : ""}`}
                    onClick={() => setRightTab("subcategories")}
                  >
                    {selectedNode ? "Child Categories" : "Categories"} ({visibleCategoryNodes.length})
                  </button>
                  {selectedNode && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={rightTab === "details"}
                      className={`mr-admin-tab ${rightTab === "details" ? "is-active" : ""}`}
                      onClick={() => setRightTab("details")}
                    >
                      Category Details
                    </button>
                  )}
                </div>

                {selectedNode && (
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 7,
                      fontSize: 12.5,
                      color: "var(--mr-charcoal)",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={includeDescendants}
                      onChange={(e) => setIncludeDescendants(e.target.checked)}
                    />
                    <span>Include nested subcategories</span>
                  </label>
                )}
              </div>
            </section>

            {/* Unified Search, Filters, Export & Refresh Bar */}
            {rightTab !== "details" && (
              <AdminFilterToolbar
                searchId="cat-catalog-search"
                searchLabel="Search tree, category, product, or SKU"
                searchValue={searchInput}
                onSearchChange={setSearchInput}
                searchPlaceholder="Name, SKU, slug, brand…"
                hasActiveFilters={hasActiveFilters}
                onReset={clearAllFilters}
                activeChips={activeChips}
                onRefresh={() => void load(true)}
                refreshing={refreshing}
                onExportCsv={() => handleExportCsv(false)}
                exportLabel="Export CSV"
                exportDisabled={
                  rightTab === "products"
                    ? visibleProducts.length === 0
                    : visibleCategoryNodes.length === 0
                }
                summaryText={
                  !modeTree.hasHierarchy
                    ? "Backend returned root-level categories only (parent_id unassigned)."
                    : `Max depth: ${modeTree.maxDepth + 1} levels`
                }
                filters={
                  <>
                    <div className="mr-admin-field" style={{ minWidth: 135 }}>
                      <label htmlFor="cat-status-filter">Status</label>
                      <select
                        id="cat-status-filter"
                        className="mr-admin-select"
                        value={statusFilter}
                        onChange={(e) =>
                          setStatusFilter(e.target.value as "all" | "active" | "inactive")
                        }
                      >
                        <option value="all">All statuses</option>
                        <option value="active">Active only</option>
                        <option value="inactive">Inactive only</option>
                      </select>
                    </div>

                    {rightTab === "products" ? (
                      <div className="mr-admin-field" style={{ minWidth: 145 }}>
                        <label htmlFor="cat-stock-filter">Stock level</label>
                        <select
                          id="cat-stock-filter"
                          className="mr-admin-select"
                          value={stockFilter}
                          onChange={(e) =>
                            setStockFilter(
                              e.target.value as
                                | "all"
                                | "in_stock"
                                | "low_stock"
                                | "out_of_stock",
                            )
                          }
                        >
                          <option value="all">All stock</option>
                          <option value="in_stock">In stock (&gt;0)</option>
                          <option value="low_stock">Low stock (1–5)</option>
                          <option value="out_of_stock">Out of stock (0)</option>
                        </select>
                      </div>
                    ) : (
                      <>
                        <div className="mr-admin-field" style={{ width: 95 }}>
                          <label htmlFor="cat-sstart">Start serial</label>
                          <input
                            id="cat-sstart"
                            className="mr-admin-input"
                            type="number"
                            min="0"
                            value={serialStart}
                            onChange={(e) => setSerialStart(e.target.value)}
                            placeholder="1"
                          />
                        </div>
                        <div className="mr-admin-field" style={{ width: 95 }}>
                          <label htmlFor="cat-send">End serial</label>
                          <input
                            id="cat-send"
                            className="mr-admin-input"
                            type="number"
                            min="0"
                            value={serialEnd}
                            onChange={(e) => setSerialEnd(e.target.value)}
                            placeholder="50"
                          />
                        </div>
                      </>
                    )}
                  </>
                }
              />
            )}

            {serialRangeInvalid && (
              <div className="mr-admin-alert warning">
                Start serial must be less than or equal to end serial.
              </div>
            )}

            {/* TAB 1: ASSOCIATED PRODUCTS TABLE */}
            {rightTab === "products" && !serialRangeInvalid && (
              <>
                {productTable.selectedIds.length > 0 && (
                  <div className="mr-bulk-bar">
                    <span>
                      <strong>{productTable.selectedIds.length}</strong> product(s) selected
                    </span>
                    <div className="mr-admin-actions">
                      <button
                        type="button"
                        className="mr-admin-btn secondary sm"
                        onClick={() => handleExportCsv(true)}
                      >
                        Export Selected CSV
                      </button>
                      <button
                        type="button"
                        className="mr-admin-btn secondary sm"
                        onClick={productTable.clearSelection}
                      >
                        Clear Selection
                      </button>
                    </div>
                  </div>
                )}

                {productTable.pagedRows.length ? (
                  <>
                    <div className="mr-admin-table-wrap">
                      <table className="mr-admin-table">
                        <thead>
                          <tr>
                            <th style={{ width: 38 }}>
                              <input
                                type="checkbox"
                                aria-label="Select all visible products"
                                checked={productTable.allPageSelected}
                                ref={(el) => {
                                  if (el) el.indeterminate = productTable.somePageSelected;
                                }}
                                onChange={productTable.togglePageSelection}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Product"
                                column="name"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Category Path"
                                column="category"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>SKU / Unit</th>
                            <th>
                              <AdminSortButton
                                label="Price"
                                column="price"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Stock"
                                column="stock"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="ETA"
                                column="eta"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Status"
                                column="status"
                                sort={productTable.sort}
                                onSort={productTable.toggleSort}
                              />
                            </th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {productTable.pagedRows.map(({ item, category, categoryPath }) => {
                            const rowKey = `${category.id}:${item.id}`;
                            const qty = Number(item.stock_quantity || 0);
                            return (
                              <tr key={rowKey}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${item.name}`}
                                    checked={productTable.selectedSet.has(rowKey)}
                                    onChange={() => productTable.toggleRow(rowKey)}
                                  />
                                </td>
                                <td>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    {item.image_url ? (
                                      <img
                                        className="mr-thumb"
                                        src={item.image_url}
                                        alt={item.name}
                                      />
                                    ) : (
                                      <div className="mr-thumb">
                                        {item.name.charAt(0).toUpperCase()}
                                      </div>
                                    )}
                                    <div>
                                      <strong>{item.name}</strong>
                                      <small>
                                        {item.group_name ? `${item.group_name} · ` : ""}/{item.slug}
                                      </small>
                                      {item.is_featured && (
                                        <span className="mr-admin-pill red" style={{ marginTop: 3 }}>
                                          Featured
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <button
                                    type="button"
                                    style={{
                                      border: 0,
                                      background: "transparent",
                                      padding: 0,
                                      color: "var(--mr-charcoal)",
                                      fontSize: 12.5,
                                      textAlign: "left",
                                      cursor: "pointer",
                                    }}
                                    onClick={() => selectTreeCategory(category.id)}
                                  >
                                    {categoryPath}
                                  </button>
                                </td>
                                <td>
                                  <strong>{item.sku || "—"}</strong>
                                  <small>
                                    {item.size || "—"}
                                    {item.unit_label ? ` / ${item.unit_label}` : ""}
                                  </small>
                                </td>
                                <td>
                                  <strong style={{ fontVariantNumeric: "tabular-nums" }}>
                                    {formatInr(item.price)}
                                  </strong>
                                  {item.compare_price ? (
                                    <small>
                                      <s>{formatInr(item.compare_price)}</s>
                                    </small>
                                  ) : null}
                                </td>
                                <td>
                                  <AdminStatusBadge
                                    tone={qty <= 5 ? "danger" : "neutral"}
                                    label={String(qty)}
                                  />
                                </td>
                                <td>
                                  {selectedDelivery === "quick"
                                    ? `${Number(item.quick_delivery_minutes || 60)} min`
                                    : `${Number(item.delivery_days || 2)} day(s)`}
                                </td>
                                <td>
                                  <AdminStatusBadge
                                    status={item.is_active !== false ? "active" : "inactive"}
                                  />
                                </td>
                                <td>
                                  <AdminRowActionMenu
                                    primaryAction={{
                                      label: "Edit",
                                      to: `/admin/catalog/categories/${encodeURIComponent(
                                        category.id,
                                      )}/items/${encodeURIComponent(item.id)}/edit${catalogQuery}`,
                                    }}
                                    items={[
                                      {
                                        id: "open-cat",
                                        label: "Inspect Category",
                                        icon: <FolderTree size={14} />,
                                        onClick: () => selectTreeCategory(category.id),
                                      },
                                      {
                                        id: "delete-item",
                                        label: "Delete Product",
                                        danger: true,
                                        icon: <Trash2 size={14} />,
                                        disabled: working === `item-${item.id}`,
                                        onClick: () =>
                                          setConfirmTarget({
                                            kind: "item",
                                            category,
                                            itemId: item.id,
                                            itemName: item.name,
                                          }),
                                      },
                                    ]}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <AdminPagination
                      totalItems={productTable.totalItems}
                      page={productTable.page}
                      pageSize={productTable.pageSize}
                      onPageChange={productTable.setPage}
                      onPageSizeChange={productTable.setPageSize}
                      itemLabel="products"
                    />
                  </>
                ) : (
                  <AdminEmptyPanel
                    icon={<Package size={24} />}
                    title={
                      hasActiveFilters
                        ? "No matching products"
                        : "No products in this selection"
                    }
                    description={
                      hasActiveFilters
                        ? "Try loosening your search term or status/stock filters."
                        : selectedNode
                          ? `Add a product directly to "${selectedNode.category.name}".`
                          : "Select a category on the left tree and add its first product."
                    }
                    action={
                      <>
                        {hasActiveFilters && (
                          <button
                            type="button"
                            className="mr-admin-btn secondary sm"
                            onClick={clearAllFilters}
                          >
                            Reset Filters
                          </button>
                        )}
                        {selectedNode && (
                          <Link
                            className="mr-admin-btn primary sm"
                            to={`/admin/catalog/categories/${encodeURIComponent(
                              selectedNode.category.id,
                            )}/items/new${catalogQuery}`}
                          >
                            <Plus size={14} />
                            <span>Add First Product</span>
                          </Link>
                        )}
                      </>
                    }
                  />
                )}
              </>
            )}

            {/* TAB 2: CATEGORIES / SUBCATEGORIES TABLE */}
            {rightTab === "subcategories" && !serialRangeInvalid && (
              <>
                {categoryTable.selectedIds.length > 0 && (
                  <div className="mr-bulk-bar">
                    <span>
                      <strong>{categoryTable.selectedIds.length}</strong> category(s) selected
                    </span>
                    <div className="mr-admin-actions">
                      <button
                        type="button"
                        className="mr-admin-btn secondary sm"
                        onClick={() => handleExportCsv(true)}
                      >
                        Export Selected CSV
                      </button>
                      <button
                        type="button"
                        className="mr-admin-btn secondary sm"
                        onClick={categoryTable.clearSelection}
                      >
                        Clear Selection
                      </button>
                    </div>
                  </div>
                )}

                {categoryTable.pagedRows.length ? (
                  <>
                    <div className="mr-admin-table-wrap">
                      <table className="mr-admin-table">
                        <thead>
                          <tr>
                            <th style={{ width: 38 }}>
                              <input
                                type="checkbox"
                                aria-label="Select all visible categories"
                                checked={categoryTable.allPageSelected}
                                ref={(el) => {
                                  if (el) el.indeterminate = categoryTable.somePageSelected;
                                }}
                                onChange={categoryTable.togglePageSelection}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Serial"
                                column="serial"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Category & Hierarchy Path"
                                column="name"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Level"
                                column="level"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Children"
                                column="children"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Products"
                                column="items"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>
                              <AdminSortButton
                                label="Status"
                                column="status"
                                sort={categoryTable.sort}
                                onSort={categoryTable.toggleSort}
                              />
                            </th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {categoryTable.pagedRows.map((node) => {
                            const cat = node.category;
                            const chain = modeTree
                              .ancestorsOf(cat.id)
                              .map((a) => a.name)
                              .join(" / ");
                            return (
                              <tr key={cat.id}>
                                <td>
                                  <input
                                    type="checkbox"
                                    aria-label={`Select ${cat.name}`}
                                    checked={categoryTable.selectedSet.has(cat.id)}
                                    onChange={() => categoryTable.toggleRow(cat.id)}
                                  />
                                </td>
                                <td>#{Number(cat.serial_number || 0) || "—"}</td>
                                <td>
                                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                    {cat.image_url ? (
                                      <img
                                        className="mr-thumb"
                                        src={cat.image_url}
                                        alt={cat.name}
                                      />
                                    ) : (
                                      <div className="mr-thumb">
                                        {cat.name.charAt(0).toUpperCase()}
                                      </div>
                                    )}
                                    <div>
                                      <button
                                        type="button"
                                        style={{
                                          border: 0,
                                          background: "transparent",
                                          padding: 0,
                                          fontWeight: 600,
                                          color: "var(--mr-ink)",
                                          cursor: "pointer",
                                          textAlign: "left",
                                        }}
                                        onClick={() => selectTreeCategory(cat.id)}
                                      >
                                        {cat.name}
                                      </button>
                                      <small>{chain} · /{cat.slug}</small>
                                    </div>
                                  </div>
                                </td>
                                <td>
                                  <span className="mr-admin-pill neutral">
                                    Level {node.depth + 1}
                                  </span>
                                </td>
                                <td>{node.children.length}</td>
                                <td>
                                  <strong>{node.totalItemCount}</strong>
                                  {node.totalItemCount !== node.directItemCount && (
                                    <small>{node.directItemCount} direct</small>
                                  )}
                                </td>
                                <td>
                                  <AdminStatusBadge
                                    status={cat.is_active !== false ? "active" : "inactive"}
                                  />
                                </td>
                                <td>
                                  <AdminRowActionMenu
                                    primaryAction={{
                                      label: "Open",
                                      onClick: () => selectTreeCategory(cat.id),
                                    }}
                                    items={[
                                      {
                                        id: "add-item",
                                        label: "Add Product",
                                        icon: <Plus size={14} />,
                                        to: `/admin/catalog/categories/${encodeURIComponent(
                                          cat.id,
                                        )}/items/new${catalogQuery}`,
                                      },
                                      {
                                        id: "add-child",
                                        label: "Add Child Category",
                                        icon: <FolderPlus size={14} />,
                                        to: `/admin/catalog/categories/new${catalogQuery}&parent=${encodeURIComponent(
                                          cat.id,
                                        )}`,
                                      },
                                      {
                                        id: "edit-cat",
                                        label: "Edit Category",
                                        icon: <Edit3 size={14} />,
                                        to: `/admin/catalog/categories/${encodeURIComponent(
                                          cat.id,
                                        )}/edit${catalogQuery}`,
                                      },
                                      {
                                        id: "delete-cat",
                                        label: "Delete Category",
                                        danger: true,
                                        icon: <Trash2 size={14} />,
                                        disabled: working === `category-${cat.id}`,
                                        onClick: () =>
                                          setConfirmTarget({ kind: "category", category: cat }),
                                      },
                                    ]}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <AdminPagination
                      totalItems={categoryTable.totalItems}
                      page={categoryTable.page}
                      pageSize={categoryTable.pageSize}
                      onPageChange={categoryTable.setPage}
                      onPageSizeChange={categoryTable.setPageSize}
                      itemLabel="categories"
                    />
                  </>
                ) : (
                  <AdminEmptyPanel
                    icon={<Layers size={24} />}
                    title={
                      selectedNode
                        ? `No child categories inside "${selectedNode.category.name}"`
                        : "No matching categories"
                    }
                    description={
                      selectedNode
                        ? "Create a subcategory or nested category under this node."
                        : "Adjust filters or create a category."
                    }
                    action={
                      selectedNode ? (
                        <Link
                          className="mr-admin-btn primary sm"
                          to={`/admin/catalog/categories/new${catalogQuery}&parent=${encodeURIComponent(
                            selectedNode.category.id,
                          )}`}
                        >
                          <FolderPlus size={14} />
                          <span>Create Child Category</span>
                        </Link>
                      ) : undefined
                    }
                  />
                )}
              </>
            )}

            {/* TAB 3: SELECTED CATEGORY METADATA DETAILS */}
            {rightTab === "details" && selectedNode && (
              <section className="mr-admin-card" style={{ display: "grid", gap: 16 }}>
                <div className="mr-admin-card-head">
                  <div>
                    <h3>Category Configuration</h3>
                    <p>Hierarchy placement, shipping rules, variation options, and reward settings.</p>
                  </div>
                  <Link
                    className="mr-admin-btn secondary sm"
                    to={`/admin/catalog/categories/${encodeURIComponent(
                      selectedNode.category.id,
                    )}/edit${catalogQuery}`}
                  >
                    Edit Category
                  </Link>
                </div>

                <div className="mr-admin-kv">
                  <div>
                    <span>Category ID</span>
                    <strong>{selectedNode.category.id}</strong>
                  </div>
                  <div>
                    <span>Slug</span>
                    <strong>/{selectedNode.category.slug}</strong>
                  </div>
                  <div>
                    <span>Hierarchy Level</span>
                    <strong>Level {selectedNode.depth + 1}</strong>
                  </div>
                  <div>
                    <span>Parent Category</span>
                    <strong>
                      {selectedNode.parentId
                        ? allById.get(selectedNode.parentId)?.name || selectedNode.parentId
                        : "Top-level Root"}
                    </strong>
                  </div>
                  <div>
                    <span>Product Type</span>
                    <strong>{selectedNode.category.product_type || "—"}</strong>
                  </div>
                  <div>
                    <span>Serial / Sort Order</span>
                    <strong>
                      #{Number(selectedNode.category.serial_number || 0) || "—"} · Order{" "}
                      {Number(selectedNode.category.sort_order || 0)}
                    </strong>
                  </div>
                  <div>
                    <span>Delivery Time Slot</span>
                    <strong>{selectedNode.category.delivery_time_slot || "both"}</strong>
                  </div>
                  <div>
                    <span>Default Parcel Size</span>
                    <strong>{selectedNode.category.default_parcel_size || "small"}</strong>
                  </div>
                  <div>
                    <span>Category Handling Fee</span>
                    <strong>
                      {selectedNode.category.category_delivery_fee == null
                        ? "Inherits store parcel fee"
                        : formatInr(selectedNode.category.category_delivery_fee)}
                    </strong>
                  </div>
                  <div>
                    <span>Variation Options</span>
                    <strong>
                      {selectedNode.category.product_options?.length
                        ? selectedNode.category.product_options.join(", ")
                        : "None"}
                    </strong>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      <AdminConfirmModal
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.kind === "defaults"
            ? "Add Default Catalogue?"
            : confirmTarget?.kind === "category"
              ? `Delete Category "${confirmTarget.category.name}"?`
              : confirmTarget?.kind === "item"
                ? `Delete Product "${confirmTarget.itemName}"?`
                : "Confirm"
        }
        description={
          confirmTarget?.kind === "defaults"
            ? "Add all missing default juice categories and items? Existing edits will not be overwritten."
            : confirmTarget?.kind === "category"
              ? "Deleting this category removes it along with items inside it. This action cannot be undone."
              : "This product will be removed from the catalogue immediately."
        }
        confirmLabel={confirmTarget?.kind === "defaults" ? "Add Defaults" : "Delete"}
        danger={confirmTarget?.kind !== "defaults"}
        busy={Boolean(working)}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void executeConfirmedAction()}
      />
    </>
  );
}
