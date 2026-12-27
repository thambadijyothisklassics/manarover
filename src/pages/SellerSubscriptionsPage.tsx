import "../styles/seller-subscriptions-page.css";

import { useEffect, useMemo, useState } from "react";

import {
  getSellerSubscriptionCatalog,
  saveSellerSubscriptionSelection,
  sellerSubscriptionAssetUrl,
  type SellerSubscriptionCategory,
  type SellerSubscriptionItem,
} from "../lib/sellerSubscriptionsApi";


type SubscriptionScheduleEntry = {
  id?: string;
  scope?: "weekday" | "date";
  weekday?: string;
  schedule_date?: string;
  title?: string;
  description?: string;
  image_url?: string;
  is_active?: boolean;
};

type ScheduleAwareSubscriptionItem = SellerSubscriptionItem & {
  content_schedule?: {
    weekday_entries?: SubscriptionScheduleEntry[];
    date_entries?: SubscriptionScheduleEntry[];
  };
  delivery_exclusions?: {
    excluded_weekdays?: string[];
    excluded_dates?: Array<{ date: string; reason?: string }>;
  };
};

const WEEKDAY_ORDER = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

function scheduleEntries(item: SellerSubscriptionItem): SubscriptionScheduleEntry[] {
  const scheduleAwareItem = item as ScheduleAwareSubscriptionItem;
  const schedule = scheduleAwareItem.content_schedule;
  const excludedWeekdays = new Set(
    scheduleAwareItem.delivery_exclusions?.excluded_weekdays || ["sunday"],
  );
  const excludedDates = new Set(
    (scheduleAwareItem.delivery_exclusions?.excluded_dates || []).map(
      (row) => row.date,
    ),
  );
  const weekdays = [...(schedule?.weekday_entries || [])]
    .filter(
      (entry) =>
        entry.is_active !== false &&
        !excludedWeekdays.has(String(entry.weekday || "").toLowerCase()),
    )
    .sort(
      (left, right) =>
        WEEKDAY_ORDER.indexOf(String(left.weekday || "").toLowerCase()) -
        WEEKDAY_ORDER.indexOf(String(right.weekday || "").toLowerCase()),
    );
  const dates = [...(schedule?.date_entries || [])]
    .filter(
      (entry) =>
        entry.is_active !== false &&
        !excludedDates.has(String(entry.schedule_date || "")),
    )
    .sort((left, right) =>
      String(left.schedule_date || "").localeCompare(
        String(right.schedule_date || ""),
      ),
    );
  const entries = [...weekdays, ...dates];
  return entries.length
    ? entries
    : [
        {
          id: `${item.id}-default`,
          title: item.name,
          description: item.description || "Subscription item",
          image_url: item.image_url,
          is_active: true,
        },
      ];
}

function scheduleLabel(entry: SubscriptionScheduleEntry): string {
  if (entry.scope === "date" && entry.schedule_date) {
    return new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
    }).format(new Date(`${entry.schedule_date}T00:00:00`));
  }
  return entry.weekday
    ? entry.weekday.charAt(0).toUpperCase() + entry.weekday.slice(1)
    : "Subscription schedule";
}

function ScheduleCarousel({ item }: { item: SellerSubscriptionItem }) {
  const entries = useMemo(() => scheduleEntries(item), [item]);
  const [activeIndex, setActiveIndex] = useState(0);
  const index = Math.min(activeIndex, Math.max(0, entries.length - 1));
  const entry = entries[index];
  const imageUrl = entry.image_url || item.image_url;

  function select(nextIndex: number) {
    setActiveIndex((nextIndex + entries.length) % entries.length);
  }

  return (
    <span
      className="seller-schedule-carousel"
      aria-label={`${item.name} delivery schedule`}
    >
      {imageUrl ? (
        <img
          src={sellerSubscriptionAssetUrl(imageUrl)}
          alt={entry.title || `${scheduleLabel(entry)} delivery`}
          loading="lazy"
        />
      ) : (
        <span className="seller-schedule-placeholder" aria-hidden="true">
          🧃
        </span>
      )}
      {entries.length > 1 ? (
        <>
          <button
            className="seller-schedule-arrow previous"
            type="button"
            aria-label="Previous schedule image"
            onClick={() => select(index - 1)}
          >
            ‹
          </button>
          <button
            className="seller-schedule-arrow next"
            type="button"
            aria-label="Next schedule image"
            onClick={() => select(index + 1)}
          >
            ›
          </button>
          <span className="seller-schedule-dots">
            {entries.map((candidate, dotIndex) => (
              <button
                className={`seller-schedule-dot${dotIndex === index ? " active" : ""}`}
                type="button"
                aria-label={`Show ${scheduleLabel(candidate)} schedule`}
                key={candidate.id || `${scheduleLabel(candidate)}-${dotIndex}`}
                onClick={() => select(dotIndex)}
              />
            ))}
          </span>
        </>
      ) : null}
      <span className="seller-schedule-caption">
        <span className="seller-schedule-label">{scheduleLabel(entry)}</span>
        <strong>{entry.title || item.name}</strong>
        {entry.description ? <small>{entry.description}</small> : null}
      </span>
    </span>
  );
}

function money(symbol: string, value: unknown): string {
  const number = Number(value);
  return Number.isFinite(number) ? `${symbol}${number.toFixed(2)}` : "—";
}

function itemIds(category: SellerSubscriptionCategory): string[] {
  return (category.items || []).map((item) => item.id);
}

function PriceList({
  item,
  symbol,
}: {
  item: SellerSubscriptionItem;
  symbol: string;
}) {
  const prices = item.plan_prices || {};
  return (
    <div className="seller-subscription-prices">
      <span className="seller-subscription-price">
        Weekly {money(symbol, prices.weekly ?? item.base_price)}
      </span>
      <span className="seller-subscription-price">
        Monthly {money(symbol, prices.monthly)}
      </span>
      <span className="seller-subscription-price">
        3 months {money(symbol, prices.three_months)}
      </span>
      {(prices.custom_tiers || []).map((tier, index) => (
        <span
          className="seller-subscription-price"
          key={`${tier.days}-${index}`}
        >
          Custom {tier.days} days {money(symbol, tier.price)}
        </span>
      ))}
    </div>
  );
}

export function SellerSubscriptionsPage() {
  const [categories, setCategories] = useState<SellerSubscriptionCategory[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [csrfToken, setCsrfToken] = useState("");
  const [subscriptionCsrfToken, setSubscriptionCsrfToken] = useState("");
  const [currencySymbol, setCurrencySymbol] = useState("₹");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let cancelled = false;
    void getSellerSubscriptionCatalog()
      .then((payload) => {
        if (cancelled) return;
        setCategories(payload.categories || []);
        setSelectedIds(payload.selected_item_ids || []);
        setCsrfToken(payload.csrf_token || "");
        setSubscriptionCsrfToken(payload.subscription_csrf_token || "");
        setCurrencySymbol(payload.currency_symbol || "₹");
      })
      .catch((requestError) => {
        if (!cancelled) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : "Unable to load subscription items.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const availableIds = useMemo(
    () =>
      new Set(
        categories.flatMap((category) =>
          (category.items || []).map((item) => item.id),
        ),
      ),
    [categories],
  );
  const selectedCount = selectedIds.filter((id) => availableIds.has(id)).length;

  function toggleItem(itemId: string) {
    setSuccess("");
    setSelectedIds((current) =>
      current.includes(itemId)
        ? current.filter((id) => id !== itemId)
        : [...current, itemId],
    );
  }

  function setCategory(category: SellerSubscriptionCategory, checked: boolean) {
    const categoryIds = itemIds(category);
    setSuccess("");
    setSelectedIds((current) =>
      checked
        ? Array.from(new Set([...current, ...categoryIds]))
        : current.filter((id) => !categoryIds.includes(id)),
    );
  }

  async function saveSelection() {
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const payload = await saveSellerSubscriptionSelection({
        selected_item_ids: selectedIds.filter((id) => availableIds.has(id)),
        csrf_token: csrfToken,
        subscription_csrf_token: subscriptionCsrfToken,
      });
      setCategories(payload.categories || categories);
      setSelectedIds(payload.selected_item_ids || []);
      setCsrfToken(payload.csrf_token || csrfToken);
      setSubscriptionCsrfToken(
        payload.subscription_csrf_token || subscriptionCsrfToken,
      );
      setSuccess(
        payload.message ||
          "Seller subscription selection saved successfully.",
      );
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to save the subscription selection.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <main className="seller-subscriptions">
        <div className="seller-subscriptions-container">
        <header className="seller-subscriptions-header">
          <div>
            <span className="seller-subscriptions-eyebrow">
              Seller catalogue
            </span>
            <h1>Subscription items</h1>
            <p className="seller-subscriptions-intro">
              Select the admin-created subscriptions that you can prepare and
              deliver. Each card shows its included items, complimentary
              allowance, and complete plan pricing.
            </p>
          </div>
          <div className="seller-subscriptions-count">
            {selectedCount} selected
          </div>
        </header>

        {error ? (
          <div className="seller-subscriptions-alert" role="alert">
            {error}
          </div>
        ) : null}
        {success ? (
          <div className="seller-subscriptions-alert success" role="status">
            {success}
          </div>
        ) : null}

        {loading ? (
          <div className="seller-subscriptions-loading">
            Loading subscription items…
          </div>
        ) : (
          categories.map((category) => {
            const categoryIds = itemIds(category);
            const allSelected =
              categoryIds.length > 0 &&
              categoryIds.every((id) => selectedIds.includes(id));
            return (
              <section
                className="seller-subscriptions-category"
                key={category.id}
              >
                <div className="seller-subscriptions-category-head">
                  <div>
                    <h2>{category.name}</h2>
                    {category.description ? (
                      <p>{category.description}</p>
                    ) : null}
                  </div>
                  <div className="seller-subscriptions-category-actions">
                    <button
                      className="seller-subscriptions-small-button"
                      type="button"
                      onClick={() => setCategory(category, !allSelected)}
                    >
                      {allSelected ? "Clear category" : "Select category"}
                    </button>
                  </div>
                </div>

                <div className="seller-subscriptions-grid">
                  {(category.items || []).map((item) => {
                    const selected = selectedIds.includes(item.id);
                    const complimentary = item.complimentary_config || {
                      max_items: 0,
                      budget: 0,
                    };
                    return (
                      <article
                        className={`seller-subscription-card${selected ? " selected" : ""}`}
                        key={item.id}
                      >
                        <input
                          className="seller-subscription-check"
                          type="checkbox"
                          checked={selected}
                          aria-label={`Offer ${item.name}`}
                          onChange={() => toggleItem(item.id)}
                        />
                        <ScheduleCarousel item={item} />
                        <span className="seller-subscription-body">
                          <strong className="seller-subscription-name">
                            {item.name}
                          </strong>
                          <p className="seller-subscription-description">
                            {item.description || "Subscription item"}
                          </p>

                          {(item.catalog_combinations || []).map(
                            (combination) => (
                              <span
                                className="seller-subscription-block"
                                key={combination.id}
                              >
                                <span className="seller-subscription-block-title">
                                  {combination.name}
                                </span>
                                <span className="seller-subscription-items">
                                  {(combination.sub_items || []).map(
                                    (subItem, index) => (
                                      <span
                                        className="seller-subscription-item-line"
                                        key={`${subItem.id || subItem.name}-${index}`}
                                      >
                                        <span>{subItem.name}</span>
                                        <strong>
                                          {subItem.unit_label || "Item"}
                                          {Number(subItem.quantity || 1) > 1
                                            ? ` × ${subItem.quantity}`
                                            : ""}
                                        </strong>
                                      </span>
                                    ),
                                  )}
                                </span>
                              </span>
                            ),
                          )}

                          {Number(complimentary.max_items || 0) > 0 ? (
                            <span className="seller-subscription-block">
                              <span className="seller-subscription-block-title">
                                Complimentary choices
                              </span>
                              <span className="seller-subscription-items">
                                <span className="seller-subscription-item-line">
                                  <span>Number to select</span>
                                  <strong>{complimentary.max_items}</strong>
                                </span>
                                <span className="seller-subscription-item-line">
                                  <span>Maximum value</span>
                                  <strong>
                                    {money(
                                      currencySymbol,
                                      complimentary.budget,
                                    )}
                                  </strong>
                                </span>
                                {(item.complimentary_choices || []).map(
                                  (choice, index) => (
                                    <span
                                      className="seller-subscription-item-line"
                                      key={`${choice.id || choice.name}-${index}`}
                                    >
                                      <span>{choice.name}</span>
                                      <strong>
                                        {money(
                                          currencySymbol,
                                          choice.catalog_price,
                                        )}
                                      </strong>
                                    </span>
                                  ),
                                )}
                              </span>
                            </span>
                          ) : null}

                          <PriceList item={item} symbol={currencySymbol} />
                        </span>
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}

        {!loading ? (
          <footer className="seller-subscriptions-footer">
            <strong>
              {selectedCount} subscription item
              {selectedCount === 1 ? "" : "s"} selected
            </strong>
            <button
              className="seller-subscriptions-save"
              type="button"
              disabled={saving || !csrfToken || !subscriptionCsrfToken}
              onClick={() => void saveSelection()}
            >
              {saving ? "Saving selection…" : "Save subscription selection"}
            </button>
          </footer>
        ) : null}
        </div>
      </main>
    </>
  );
}
