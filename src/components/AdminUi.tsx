import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  MoreVertical,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from "lucide-react";

export type SortDirection = "asc" | "desc";

export interface SortState<K extends string = string> {
  key: K;
  dir: SortDirection;
}

export function humanizeLabel(value: unknown, fallback = "—"): string {
  const clean = String(value ?? "").trim();
  if (!clean) return fallback;
  return clean
    .replace(/_/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatInr(value: unknown, maximumFractionDigits = 2): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits,
  }).format(num);
}

export function formatDateTime(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function formatDateShort(value: unknown): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => unknown;
}

export function exportRowsToCsv<T>(
  filename: string,
  columns: Array<CsvColumn<T>>,
  rows: T[],
): void {
  const escapeCell = (raw: unknown): string => {
    const text = String(raw ?? "");
    const safeText = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safeText.replace(/"/g, '""')}"`;
  };

  const lines = [
    columns.map((col) => escapeCell(col.header)).join(","),
    ...rows.map((row) =>
      columns.map((col) => escapeCell(col.value(row))).join(","),
    ),
  ];

  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export function statusPillTone(
  status: unknown,
): "success" | "warning" | "danger" | "neutral" | "red" {
  const norm = String(status ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");

  if (
    [
      "active",
      "approved",
      "verified",
      "completed",
      "delivered",
      "paid",
      "settled",
      "success",
      "succeeded",
      "captured",
      "confirmed",
      "ready",
      "open",
      "sent",
      "enabled",
      "live",
    ].some((token) => norm === token || norm.endsWith(`_${token}`))
  ) {
    return "success";
  }

  if (
    [
      "pending",
      "in_review",
      "pending_review",
      "under_review",
      "email_verification_pending",
      "processing",
      "assigned",
      "in_transit",
      "out_for_delivery",
      "scheduled",
      "requested",
      "draft",
      "partial",
      "new",
      "warning",
    ].some((token) => norm === token || norm.includes(token))
  ) {
    return "warning";
  }

  if (
    [
      "rejected",
      "failed",
      "cancelled",
      "canceled",
      "disabled",
      "blocked",
      "inactive",
      "deleted",
      "revoked",
      "expired",
      "suspended",
      "declined",
      "error",
      "low_stock",
      "out_of_stock",
    ].some((token) => norm === token || norm.includes(token))
  ) {
    return "danger";
  }

  return "neutral";
}

export function AdminStatusBadge({
  status,
  label,
  tone,
}: {
  status?: unknown;
  label?: string;
  tone?: "success" | "warning" | "danger" | "neutral" | "red";
}) {
  const resolvedTone = tone || statusPillTone(status);
  return (
    <span className={`mr-admin-pill ${resolvedTone}`}>
      {label || humanizeLabel(status)}
    </span>
  );
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  backTo,
  backLabel,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <section className="mr-admin-page-head">
      <div>
        <span className="mr-admin-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {(actions || backTo) && (
        <div className="mr-admin-actions">
          {backTo && (
            <Link className="mr-admin-btn secondary sm" to={backTo}>
              <ChevronLeft size={14} />
              <span>{backLabel || "Back"}</span>
            </Link>
          )}
          {actions}
        </div>
      )}
    </section>
  );
}

export function AdminStatGrid({ children }: { children: ReactNode }) {
  return <section className="mr-admin-stat-strip">{children}</section>;
}

export function AdminStatCard({
  label,
  value,
  detail,
  accent = false,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  accent?: boolean;
}) {
  return (
    <article className={`mr-admin-stat-tile ${accent ? "is-red" : ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail ? <small>{detail}</small> : null}
    </article>
  );
}

export function useDebouncedValue<T>(value: T, delayMs = 220): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export interface TableControlsOptions<T, K extends string> {
  rows: T[];
  getRowId: (row: T) => string;
  initialPageSize?: number;
  initialSort?: SortState<K> | null;
  sortAccessors?: Record<K, (row: T) => string | number | boolean | null | undefined>;
  resetKey?: string;
}

export function useTableControls<T, K extends string = string>({
  rows,
  getRowId,
  initialPageSize = 10,
  initialSort = null,
  sortAccessors,
  resetKey = "",
}: TableControlsOptions<T, K>) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [sort, setSort] = useState<SortState<K> | null>(initialSort);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    const resetTimer = window.setTimeout(() => {
      setPage(1);
      setSelectedIds([]);
    }, 0);
    return () => window.clearTimeout(resetTimer);
  }, [resetKey]);

  const sortedRows = useMemo(() => {
    if (!sort || !sortAccessors || !sortAccessors[sort.key]) {
      return rows;
    }
    const getter = sortAccessors[sort.key];
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") {
        return (av - bv) * dir;
      }
      if (typeof av === "boolean" && typeof bv === "boolean") {
        return (Number(av) - Number(bv)) * dir;
      }
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * dir;
    });
  }, [rows, sort, sortAccessors]);

  const totalItems = sortedRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    if (page !== safePage) {
      const pageTimer = window.setTimeout(() => setPage(safePage), 0);
      return () => window.clearTimeout(pageTimer);
    }
  }, [page, safePage]);

  const pagedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sortedRows.slice(start, start + pageSize);
  }, [sortedRows, safePage, pageSize]);

  const toggleSort = useCallback((key: K) => {
    setSort((prev) => {
      if (prev?.key === key) {
        if (prev.dir === "asc") return { key, dir: "desc" };
        return null;
      }
      return { key, dir: "asc" };
    });
    setPage(1);
  }, []);

  const validRowIdSet = useMemo(() => new Set(rows.map(getRowId)), [rows, getRowId]);
  const cleanSelectedIds = useMemo(
    () => selectedIds.filter((id) => validRowIdSet.has(id)),
    [selectedIds, validRowIdSet],
  );
  const selectedSet = useMemo(() => new Set(cleanSelectedIds), [cleanSelectedIds]);

  const pageIds = useMemo(() => pagedRows.map(getRowId), [pagedRows, getRowId]);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedSet.has(id));
  const somePageSelected =
    pageIds.some((id) => selectedSet.has(id)) && !allPageSelected;

  const toggleRow = useCallback((id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const togglePageSelection = useCallback(() => {
    setSelectedIds((prev) => {
      if (allPageSelected) {
        const remove = new Set(pageIds);
        return prev.filter((id) => !remove.has(id));
      }
      const next = new Set(prev);
      pageIds.forEach((id) => next.add(id));
      return Array.from(next);
    });
  }, [allPageSelected, pageIds]);

  const clearSelection = useCallback(() => setSelectedIds([]), []);

  const handlePageSizeChange = useCallback((nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  }, []);

  return {
    page: safePage,
    setPage,
    pageSize,
    setPageSize: handlePageSizeChange,
    totalItems,
    totalPages,
    sort,
    setSort,
    toggleSort,
    sortedRows,
    pagedRows,
    selectedIds: cleanSelectedIds,
    selectedSet,
    allPageSelected,
    somePageSelected,
    toggleRow,
    togglePageSelection,
    clearSelection,
  };
}

export function AdminSortButton<K extends string>({
  label,
  column,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  column: K;
  sort: SortState<K> | null;
  onSort: (column: K) => void;
  align?: "left" | "right";
}) {
  const active = sort?.key === column;
  return (
    <button
      type="button"
      className={`mr-admin-sort-btn ${active ? "is-active" : ""} ${
        align === "right" ? "is-right" : ""
      }`}
      onClick={() => onSort(column)}
      aria-label={`Sort by ${label}`}
    >
      <span>{label}</span>
      {active ? (
        sort.dir === "asc" ? (
          <ArrowUp size={13} />
        ) : (
          <ArrowDown size={13} />
        )
      ) : (
        <ArrowUpDown size={13} className="mr-sort-idle" />
      )}
    </button>
  );
}

export function AdminFilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search…",
  searchLabel = "Search",
  searchId,
  filters,
  activeChips,
  onReset,
  hasActiveFilters,
  onRefresh,
  refreshing,
  onExportCsv,
  exportHref,
  exportLabel = "Export CSV",
  exportDisabled,
  extraActions,
  summaryText,
}: {
  searchValue?: string;
  onSearchChange?: (next: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  searchId?: string;
  filters?: ReactNode;
  activeChips?: Array<{ key: string; label: string; onClear: () => void }>;
  onReset?: () => void;
  hasActiveFilters?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  onExportCsv?: () => void;
  exportHref?: string;
  exportLabel?: string;
  exportDisabled?: boolean;
  extraActions?: ReactNode;
  summaryText?: string;
}) {
  const inputId = searchId || "mr-toolbar-search";

  return (
    <section className="mr-admin-toolbar" aria-label="Filter and search controls">
      <div className="mr-admin-toolbar-row">
        {typeof onSearchChange === "function" && (
          <div className="mr-admin-field mr-toolbar-search-box">
            <label htmlFor={inputId}>{searchLabel}</label>
            <div className="mr-admin-search-input-wrap">
              <Search size={15} className="mr-search-icon" aria-hidden="true" />
              <input
                id={inputId}
                className="mr-admin-input"
                type="search"
                value={searchValue || ""}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder={searchPlaceholder}
              />
              {searchValue ? (
                <button
                  type="button"
                  className="mr-search-clear-btn"
                  aria-label="Clear search"
                  onClick={() => onSearchChange("")}
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          </div>
        )}

        {filters}

        <div className="mr-toolbar-actions">
          {hasActiveFilters && onReset && (
            <button
              type="button"
              className="mr-admin-btn secondary sm"
              onClick={onReset}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
          {onRefresh && (
            <button
              type="button"
              className="mr-admin-btn secondary sm"
              onClick={onRefresh}
              disabled={refreshing}
            >
              <RefreshCw size={13} className={refreshing ? "mr-spin" : undefined} />
              <span>{refreshing ? "Refreshing…" : "Refresh"}</span>
            </button>
          )}
          {exportHref ? (
            <a
              className="mr-admin-btn secondary sm"
              href={exportHref}
            >
              <Download size={13} />
              <span>{exportLabel}</span>
            </a>
          ) : onExportCsv ? (
            <button
              type="button"
              className="mr-admin-btn secondary sm"
              onClick={onExportCsv}
              disabled={exportDisabled}
            >
              <Download size={13} />
              <span>{exportLabel}</span>
            </button>
          ) : null}
          {extraActions}
        </div>
      </div>

      {(summaryText || (activeChips && activeChips.length > 0)) && (
        <div className="mr-toolbar-meta-row">
          <div className="mr-toolbar-chips">
            {summaryText ? (
              <span className="mr-admin-hint">{summaryText}</span>
            ) : null}
            {activeChips?.map((chip) => (
              <button
                key={chip.key}
                type="button"
                className="mr-filter-chip"
                onClick={chip.onClear}
                title="Remove filter"
              >
                <span>{chip.label}</span>
                <X size={12} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

export function AdminPagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  itemLabel = "records",
  busy = false,
}: {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  busy?: boolean;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIndex = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIndex = Math.min(totalItems, safePage * pageSize);

  const pageNumbers = useMemo(() => {
    const pages: Array<number | "ellipsis-left" | "ellipsis-right"> = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i += 1) pages.push(i);
      return pages;
    }
    pages.push(1);
    if (safePage > 3) pages.push("ellipsis-left");
    const start = Math.max(2, safePage - 1);
    const end = Math.min(totalPages - 1, safePage + 1);
    for (let i = start; i <= end; i += 1) pages.push(i);
    if (safePage < totalPages - 2) pages.push("ellipsis-right");
    pages.push(totalPages);
    return pages;
  }, [safePage, totalPages]);

  return (
    <div className="mr-admin-pagination" role="navigation" aria-label="Table pagination">
      <div className="mr-pagination-summary">
        <span>
          Showing <strong>{startIndex}</strong>–<strong>{endIndex}</strong> of{" "}
          <strong>{totalItems}</strong> {itemLabel}
        </span>

        <label className="mr-pagination-size">
          <span>Rows</span>
          <select
            className="mr-admin-select"
            value={pageSize}
            disabled={busy}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            aria-label="Rows per page"
          >
            {pageSizeOptions.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mr-pagination-controls">
        <button
          type="button"
          className="mr-page-btn"
          disabled={busy || safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="First page"
          title="First page"
        >
          <ChevronsLeft size={14} />
        </button>
        <button
          type="button"
          className="mr-page-btn"
          disabled={busy || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={14} />
          <span className="mr-page-btn-label">Prev</span>
        </button>

        {pageNumbers.map((entry) =>
          typeof entry === "number" ? (
            <button
              key={entry}
              type="button"
              className={`mr-page-btn ${entry === safePage ? "is-active" : ""}`}
              disabled={busy}
              aria-current={entry === safePage ? "page" : undefined}
              onClick={() => onPageChange(entry)}
            >
              {entry}
            </button>
          ) : (
            <span key={entry} className="mr-page-ellipsis" aria-hidden="true">
              …
            </span>
          ),
        )}

        <button
          type="button"
          className="mr-page-btn"
          disabled={busy || safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Next page"
        >
          <span className="mr-page-btn-label">Next</span>
          <ChevronRight size={14} />
        </button>
        <button
          type="button"
          className="mr-page-btn"
          disabled={busy || safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="Last page"
          title="Last page"
        >
          <ChevronsRight size={14} />
        </button>
      </div>
    </div>
  );
}

export interface RowActionItem {
  id: string;
  label: string;
  to?: string;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
}

export function AdminRowActionMenu({
  primaryAction,
  items,
  label = "Row actions",
}: {
  primaryAction?: { label: string; to?: string; onClick?: () => void };
  items: RowActionItem[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="mr-row-action-group" ref={wrapRef}>
      {primaryAction &&
        (primaryAction.to ? (
          <Link className="mr-admin-btn secondary sm" to={primaryAction.to}>
            {primaryAction.label}
          </Link>
        ) : (
          <button
            type="button"
            className="mr-admin-btn secondary sm"
            onClick={primaryAction.onClick}
          >
            {primaryAction.label}
          </button>
        ))}

      {items.length > 0 && (
        <div className="mr-row-menu-wrap">
          <button
            type="button"
            className="mr-icon-btn sm"
            aria-label={label}
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
          >
            <MoreVertical size={14} />
          </button>

          {open && (
            <div className="mr-row-menu-popover" role="menu">
              {items.map((item) =>
                item.to ? (
                  <Link
                    key={item.id}
                    to={item.to}
                    role="menuitem"
                    className={`mr-row-menu-item ${item.danger ? "is-danger" : ""}`}
                    onClick={() => setOpen(false)}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </Link>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={item.disabled}
                    className={`mr-row-menu-item ${item.danger ? "is-danger" : ""}`}
                    onClick={() => {
                      setOpen(false);
                      item.onClick?.();
                    }}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  danger = true,
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const modalRef = useRef<HTMLDivElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;

    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
    const focusTimer = window.setTimeout(() => {
      modalRef.current
        ?.querySelector<HTMLElement>(
          "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
        )
        ?.focus();
    }, 0);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onCancel();
        return;
      }

      if (event.key !== "Tab" || !modalRef.current) return;
      const focusable = Array.from(
        modalRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])",
        ),
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="mr-admin-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onCancel();
      }}
    >
      <div className="mr-admin-modal" ref={modalRef}>
        <div className="mr-admin-modal-head">
          <h2 id={titleId}>{title}</h2>
          <button
            type="button"
            className="mr-icon-btn sm"
            aria-label="Close confirmation dialog"
            disabled={busy}
            onClick={onCancel}
          >
            <X size={15} />
          </button>
        </div>
        <p className="mr-admin-modal-copy">{description}</p>
        <div className="mr-admin-modal-foot">
          <button
            type="button"
            className="mr-admin-btn secondary"
            disabled={busy}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className={`mr-admin-btn ${danger ? "danger-solid" : "primary"}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminLoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return <div className="mr-admin-loading-space" style={{ minHeight: Math.max(220, rows * 84) }} aria-hidden="true" />;
}

export function AdminErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  if (!message) return null;
  return (
    <div className="mr-admin-alert danger mr-admin-error-banner" role="alert">
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <AlertCircle size={16} />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          className="mr-admin-btn secondary sm"
          onClick={onRetry}
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function AdminEmptyPanel({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="mr-admin-empty">
      {icon ? <div className="mr-empty-icon">{icon}</div> : null}
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action ? <div className="mr-admin-actions">{action}</div> : null}
    </section>
  );
}

