import { ReturnCollectionPanel } from "../components/ReturnCollectionPanel";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

// This component contains JSX and must be saved with the .tsx extension.
import { BookingNotificationsDashboardCard } from "../components/BookingNotificationsDashboardCard";
import { InstantDeliveryToggleButton } from "../components/InstantDeliveryToggleButton";
import { QuickDeliveryOffersPanel } from "../components/QuickDeliveryOffersPanel";
import { SellerQuickLiveBookingsPanel } from "../components/SellerQuickLiveBookingsPanel";

import {
  getDashboardErrorPayload,
  loadDashboard,
  loadSellerSelectedItemCount,
  type DashboardPayload,
  type DashboardUser,
} from "../services/dashboardApi";
import {
  loadSellerRazorpay,
  type RazorpayStateResponse,
} from "../services/sellerRazorpayApi";
import {
  loadSellerBookingSummary,
  type BookingResponse,
} from "../services/nearbyFulfillmentApi";
import {
  loadDispatchSession,
  type DispatchPageResponse,
} from "../services/deliveryDispatchApi";
import "../styles/dashboard.css";
import "../styles/dashboard-delivery-bookings.css";
import {
  loadMyOrderAvailability,
  saveMyOrderAvailability,
  type SellerOrderChannel,
  type SellerOrderChannels,
} from "../services/settlementEarningsApi";
import "../styles/dashboard-manager-bookings.css";
import "../styles/dashboard-live-bookings.css";

function titleCase(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function initials(user: DashboardUser): string {
  const names = user.full_name.trim().split(/\s+/).filter(Boolean);

  return (
    names
      .slice(0, 2)
      .map((name) => name.charAt(0).toUpperCase())
      .join("") || "U"
  );
}


export function DashboardPage() {
  const navigate = useNavigate();

  const [dashboard, setDashboard] =
    useState<DashboardPayload | null>(null);
  const [selectedItemCount, setSelectedItemCount] = useState(0);
  const [sellerRazorpay, setSellerRazorpay] =
    useState<RazorpayStateResponse | null>(null);
  const [sellerRazorpayAvailable, setSellerRazorpayAvailable] =
    useState(false);
  const [sellerFulfillment, setSellerFulfillment] =
    useState<BookingResponse | null>(null);
  const [sellerFulfillmentAvailable, setSellerFulfillmentAvailable] =
    useState(false);
  const [deliveryDispatch, setDeliveryDispatch] =
    useState<DispatchPageResponse | null>(null);
  const [deliveryDispatchAvailable, setDeliveryDispatchAvailable] =
    useState(false);
  const [orderAvailability, setOrderAvailability] =
    useState<boolean | null>(null);
  const [sellerOrderChannels, setSellerOrderChannels] =
    useState<SellerOrderChannels | null>(null);
  const [availabilityCsrf, setAvailabilityCsrf] = useState("");
  const [availabilityWorking, setAvailabilityWorking] =
    useState(false);
  const [sellerChannelWorking, setSellerChannelWorking] =
    useState<SellerOrderChannel | "">("");
  const [availabilityNotice, setAvailabilityNotice] = useState("");

  const [managerDispatch, setManagerDispatch] =
    useState<DispatchPageResponse | null>(null);
  const [managerDispatchAvailable, setManagerDispatchAvailable] =
    useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErrorMessage("");

      try {
        const payload = await loadDashboard();

        if (cancelled) return;

        if (payload.redirect_url) {
          window.location.assign(payload.redirect_url);
          return;
        }

        setDashboard(payload);

        const payloadRole = String(
          payload.user?.role || "",
        )
          .trim()
          .toLowerCase();

        if (payloadRole === "seller") {
          const sellerTasks: Promise<void>[] = [];

          if (payload.features?.seller_catalog_enabled) {
            sellerTasks.push(
              loadSellerSelectedItemCount()
                .then((count) => {
                  if (!cancelled) {
                    setSelectedItemCount(count);
                  }
                })
                .catch(() => {
                  if (!cancelled) {
                    setSelectedItemCount(0);
                  }
                }),
            );
          }

          sellerTasks.push(
            loadSellerRazorpay()
              .then((razorpayPayload) => {
                if (!cancelled) {
                  setSellerRazorpay(razorpayPayload);
                  setSellerRazorpayAvailable(true);
                }
              })
              .catch(() => {
                if (!cancelled) {
                  setSellerRazorpay(null);
                  setSellerRazorpayAvailable(false);
                }
              }),
          );

          sellerTasks.push(
            loadSellerBookingSummary()
              .then((fulfillmentPayload) => {
                if (!cancelled) {
                  setSellerFulfillment(fulfillmentPayload);
                  setSellerFulfillmentAvailable(true);
                }
              })
              .catch(() => {
                if (!cancelled) {
                  setSellerFulfillment(null);
                  setSellerFulfillmentAvailable(false);
                }
              }),
          );

          await Promise.all(sellerTasks);
        }

        if (payloadRole === "delivery") {
          try {
            const dispatchPayload =
              await loadDispatchSession();

            if (!cancelled) {
              setDeliveryDispatch(dispatchPayload);
              setDeliveryDispatchAvailable(true);
            }
          } catch {
            if (!cancelled) {
              setDeliveryDispatch(null);
              setDeliveryDispatchAvailable(false);
            }
          }
        }

        if (payloadRole === "seller_delivery_manager") {
          try {
            const dispatchPayload =
              await loadDispatchSession();

            if (!cancelled) {
              setManagerDispatch(dispatchPayload);
              setManagerDispatchAvailable(true);
            }
          } catch {
            if (!cancelled) {
              setManagerDispatch(null);
              setManagerDispatchAvailable(false);
            }
          }
        }
      } catch (error) {
        if (cancelled) return;

        const payload = getDashboardErrorPayload(error);

        if (
          payload?.code === "authentication_required" ||
          payload?.authenticated === false
        ) {
          navigate(
            `${payload.login_url || "/react/login"}?next=${encodeURIComponent("/dashboard")}`,
            { replace: true },
          );
          return;
        }

        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Unable to load dashboard.",
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [navigate]);

  useEffect(() => {
    const role = String(dashboard?.user?.role || "")
      .trim()
      .toLowerCase();

    if (role !== "seller") return;

    let cancelled = false;

    async function refreshSellerFulfillment() {
      try {
        const payload = await loadSellerBookingSummary();

        if (!cancelled) {
          setSellerFulfillment(payload);
          setSellerFulfillmentAvailable(true);
        }
      } catch {
        if (!cancelled) {
          setSellerFulfillmentAvailable(false);
        }
      }
    }

    const refresh = () => {
      void refreshSellerFulfillment();
    };

    window.addEventListener("pageshow", refresh);
    window.addEventListener(
      "seller-booking-updated",
      refresh,
    );
    window.addEventListener(
      "seller-inventory-updated",
      refresh,
    );

    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener(
        "seller-booking-updated",
        refresh,
      );
      window.removeEventListener(
        "seller-inventory-updated",
        refresh,
      );
    };
  }, [dashboard?.user]);

  useEffect(() => {
    const role = String(dashboard?.user?.role || "")
      .trim()
      .toLowerCase();

    if (role !== "delivery") return;

    let cancelled = false;

    async function refreshDeliveryDispatch() {
      try {
        const payload = await loadDispatchSession();

        if (!cancelled) {
          setDeliveryDispatch(payload);
          setDeliveryDispatchAvailable(true);
        }
      } catch {
        if (!cancelled) {
          setDeliveryDispatchAvailable(false);
        }
      }
    }

    const refresh = () => {
      void refreshDeliveryDispatch();
    };

    window.addEventListener("pageshow", refresh);
    window.addEventListener(
      "delivery-batch-updated",
      refresh,
    );

    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener(
        "delivery-batch-updated",
        refresh,
      );
    };
  }, [dashboard?.user]);

  useEffect(() => {
    const role = String(dashboard?.user?.role || "")
      .trim()
      .toLowerCase();

    if (role !== "seller_delivery_manager") return;

    let cancelled = false;

    async function refreshManagerDispatch() {
      try {
        const payload = await loadDispatchSession();

        if (!cancelled) {
          setManagerDispatch(payload);
          setManagerDispatchAvailable(true);
        }
      } catch {
        if (!cancelled) {
          setManagerDispatchAvailable(false);
        }
      }
    }

    const refresh = () => {
      void refreshManagerDispatch();
    };

    window.addEventListener("pageshow", refresh);
    window.addEventListener(
      "seller-booking-updated",
      refresh,
    );
    window.addEventListener(
      "delivery-batch-updated",
      refresh,
    );

    return () => {
      cancelled = true;
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener(
        "seller-booking-updated",
        refresh,
      );
      window.removeEventListener(
        "delivery-batch-updated",
        refresh,
      );
    };
  }, [dashboard?.user]);

  const userRoleForAvailability = String(dashboard?.user?.role || "")
    .trim()
    .toLowerCase();

  useEffect(() => {
    if (!userRoleForAvailability || !["seller", "delivery"].includes(userRoleForAvailability)) {
      return;
    }

    let cancelled = false;
    loadMyOrderAvailability()
      .then((response) => {
        if (cancelled) return;

        setOrderAvailability(response.available);
        setAvailabilityCsrf(response.csrf_token || "");

        if (
          response.role === "seller" &&
          response.seller_channels
        ) {
          setSellerOrderChannels(response.seller_channels);
        } else {
          setSellerOrderChannels(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrderAvailability(null);
          setSellerOrderChannels(null);
        }
      });

    return () => { cancelled = true; };
  }, [userRoleForAvailability]);

  async function toggleOrderAvailability() {
    if (orderAvailability === null || !availabilityCsrf) return;

    setAvailabilityWorking(true);
    setAvailabilityNotice("");

    try {
      const response = await saveMyOrderAvailability(
        !orderAvailability,
        availabilityCsrf,
      );
      setOrderAvailability(response.available);
      setAvailabilityCsrf(
        response.csrf_token || availabilityCsrf,
      );
      setAvailabilityNotice(response.message);
      window.dispatchEvent(new Event("seller-quick-availability-changed"));
    } catch (error) {
      setAvailabilityNotice(
        error instanceof Error
          ? error.message
          : "Unable to update order availability.",
      );
    } finally {
      setAvailabilityWorking(false);
    }
  }

  async function toggleSellerOrderChannel(
    channel: SellerOrderChannel,
  ) {
    if (!sellerOrderChannels || !availabilityCsrf) {
      return;
    }

    const nextValue = !sellerOrderChannels[channel];
    setSellerChannelWorking(channel);
    setAvailabilityNotice("");

    try {
      const response = await saveMyOrderAvailability(
        nextValue,
        availabilityCsrf,
        channel,
      );

      setSellerOrderChannels(
        response.seller_channels || {
          ...sellerOrderChannels,
          [channel]: response.available,
        },
      );

      if (channel === "instant_delivery") {
        setOrderAvailability(response.available);
      }

      setAvailabilityCsrf(
        response.csrf_token || availabilityCsrf,
      );
      setAvailabilityNotice(response.message);
    } catch (error) {
      setAvailabilityNotice(
        error instanceof Error
          ? error.message
          : "Unable to update seller order preference.",
      );
    } finally {
      setSellerChannelWorking("");
    }
  }

  if (loading) {
    return (
      <main className="react-dashboard-page">
        <section className="react-dashboard-loading" aria-busy="true">
          <div className="react-dashboard-spinner" />
          <p>Loading your dashboard…</p>
        </section>
      </main>
    );
  }

  if (errorMessage || !dashboard?.user) {
    return (
      <main className="react-dashboard-page">
        <section className="react-dashboard-error" role="alert">
          <h1>Dashboard unavailable</h1>
          <p>{errorMessage || "Unable to load your dashboard."}</p>

          <button
            type="button"
            className="dashboard-button primary"
            onClick={() => window.location.reload()}
          >
            Try Again
          </button>
        </section>
      </main>
    );
  }

  const user = dashboard.user;
  const userRole = String(user.role || "")
    .trim()
    .toLowerCase();
  const features = dashboard.features;

  const deliverySummary =
    deliveryDispatch?.summary || {};
  const deliveryNewCount = Number(
    deliverySummary.new_batch_count || 0,
  );
  const deliveryRecentBookings =
    deliverySummary.recent_batches || [];
  const managerSummary =
    managerDispatch?.summary || {};
  const managerRecentBatches =
    managerSummary.recent_batches || [];
  const managerReadyBookingCount = Number(
    managerSummary.ready_booking_count || 0,
  );
  const managerNewBatchCount = Number(
    managerSummary.new_batch_count || 0,
  );

  return (
    <main className="react-dashboard-page">
      <div className="react-dashboard-container">
      <section className="react-dashboard-hero">
        <div>
          <span className="dashboard-eyebrow">
            {titleCase(userRole)}
          </span>
          <h1>Welcome, {user.full_name}</h1>
          <p>Your account is approved and active.</p>
        </div>

        <div className="react-dashboard-avatar">
          {initials(user)}
        </div>
      </section>

      {availabilityNotice && (
        <div className="dashboard-inline-notice">{availabilityNotice}</div>
      )}

      <section className="react-dashboard-grid two">
        <article className="react-dashboard-card">
          <div className="react-dashboard-card-heading">
            <div>
              <span className="dashboard-eyebrow">Profile</span>
              <h2>Account Details</h2>
            </div>

            <span className="dashboard-status approved">
              {titleCase(user.status)}
            </span>
          </div>

          <dl className="react-dashboard-details">
            <div>
              <dt>Email</dt>
              <dd>{user.email || "Not provided"}</dd>
            </div>
            <div>
              <dt>Phone</dt>
              <dd>{user.phone || "Not provided"}</dd>
            </div>
            <div>
              <dt>Role</dt>
              <dd>{titleCase(userRole)}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{titleCase(user.status)}</dd>
            </div>
          </dl>
        </article>

        {userRole === "user" && (
          <article className="react-dashboard-card">
            <span className="dashboard-eyebrow">Customer area</span>
            <h2>Explore Products</h2>
            <p>
              Browse categories, view available products, and explore
              active offers created by the administrator.
            </p>

            <div className="dashboard-actions">
              {features?.storefront_enabled ? (
                <Link className="dashboard-button primary" to="/juice">
                  Browse Juice Shop
                </Link>
              ) : (
                <span className="dashboard-status disabled">
                  Juice shop is unavailable
                </span>
              )}
            </div>
          </article>
        )}

        {userRole === "seller" && (
          <article className="react-dashboard-card">
            <span className="dashboard-eyebrow">Seller area</span>
            <h2>Manage Your Business</h2>

            <p className="dashboard-muted">
              Control each order channel separately. Turning a channel OFF
              keeps your seller account active, but new orders of that type
              will not be assigned to you. If no nearby seller is accepting
              that channel, customers will see the product as unavailable.
            </p>

            <p>
              <strong>Business:</strong>{" "}
              {user.business_name || "Not provided"}
            </p>

            <div className="dashboard-actions">
              <button
                className={`dashboard-button ${
                  sellerOrderChannels?.instant_delivery
                    ? "primary"
                    : "secondary"
                }`}
                type="button"
                disabled={
                  !sellerOrderChannels ||
                  Boolean(sellerChannelWorking)
                }
                onClick={() =>
                  void toggleSellerOrderChannel(
                    "instant_delivery",
                  )
                }
              >
                {sellerChannelWorking === "instant_delivery"
                  ? "Updating Instant…"
                  : sellerOrderChannels?.instant_delivery
                    ? "Quick Delivery · ON"
                    : "Quick Delivery · OFF"}
              </button>

              <button
                className={`dashboard-button ${
                  sellerOrderChannels?.one_day_delivery
                    ? "primary"
                    : "secondary"
                }`}
                type="button"
                disabled={
                  !sellerOrderChannels ||
                  Boolean(sellerChannelWorking)
                }
                onClick={() =>
                  void toggleSellerOrderChannel(
                    "one_day_delivery",
                  )
                }
              >
                {sellerChannelWorking === "one_day_delivery"
                  ? "Updating One-Day…"
                  : sellerOrderChannels?.one_day_delivery
                    ? "General Delivery · ON"
                    : "General Delivery · OFF"}
              </button>

              <button
                className={`dashboard-button ${
                  sellerOrderChannels?.subscription
                    ? "primary"
                    : "secondary"
                }`}
                type="button"
                disabled={
                  !sellerOrderChannels ||
                  Boolean(sellerChannelWorking)
                }
                onClick={() =>
                  void toggleSellerOrderChannel(
                    "subscription",
                  )
                }
              >
                {sellerChannelWorking === "subscription"
                  ? "Updating Subscription…"
                  : sellerOrderChannels?.subscription
                    ? "Subscription Orders · ON"
                    : "Subscription Orders · OFF"}
              </button>

              {sellerOrderChannels?.instant_delivery === true && (
                <Link
                  className="dashboard-button primary"
                  to="/seller/live-bookings"
                >
                  ⚡ Live Bookings
                </Link>
              )}

              <Link
                className="dashboard-button secondary"
                to="/seller/payment-schedule"
              >
                Payment Schedule
              </Link>

              {features?.seller_catalog_enabled && (
                <Link
                  className="dashboard-button primary"
                  to="/seller/catalog-selection"
                >
                  Manage Categories &amp; Items
                </Link>
              )}

              <Link
                className="dashboard-button secondary"
                to="/seller/subscriptions"
              >
                Manage Subscription Items
              </Link>

              {features?.seller_verification_enabled && (
                <Link
                  className="dashboard-button secondary"
                  to="/seller/verification"
                >
                  Seller Verification
                </Link>
              )}

              <Link
                className="dashboard-button secondary"
                to="/seller/inventory"
              >
                Manage Inventory
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller/bookings"
              >
                Seller Bookings
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller/earnings"
              >
                My Earnings
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller/subscription-bookings"
              >
                Subscription Bookings
              </Link>

              {sellerRazorpayAvailable && (
                <Link
                  className="dashboard-button secondary"
                  to={
                    sellerRazorpay?.bank_verified
                      ? "/seller/payments/razorpay"
                      : "/seller/verification"
                  }
                >
                  {sellerRazorpay?.bank_verified
                    ? "Razorpay Setup"
                    : "Complete Bank Verification"}
                </Link>
              )}
            </div>
          </article>
        )}

        {userRole === "delivery" && (
          <article className="react-dashboard-card">
            <span className="dashboard-eyebrow">Delivery area</span>
            <h2>Delivery Profile</h2>

            <p>
              <strong>Vehicle:</strong>{" "}
              {deliveryDispatch?.user?.vehicle_type ||
                user.vehicle_type ||
                "Not provided"}
              {deliveryDispatch?.user?.vehicle_number
                ? ` — ${deliveryDispatch.user.vehicle_number}`
                : ""}
            </p>

            <p>
              <strong>Service area:</strong>{" "}
              {deliveryDispatch?.user?.service_area ||
                "Not provided"}
            </p>

            <p>
              <strong>Assigned delivery bookings:</strong>{" "}
              {deliveryDispatchAvailable
                ? Number(deliverySummary.total_batches || 0)
                : "Open bookings to view"}
            </p>

            <div className="dashboard-actions">
              <button
                className={`dashboard-button ${orderAvailability ? "primary" : "secondary"}`}
                type="button"
                disabled={availabilityWorking || orderAvailability === null}
                onClick={() => void toggleOrderAvailability()}
              >
                {availabilityWorking
                  ? "Updating…"
                  : orderAvailability
                    ? "Taking Orders · ON"
                    : "Taking Orders · OFF"}
              </button>

              <InstantDeliveryToggleButton takingOrders={orderAvailability} />

              <Link
                className="dashboard-button primary delivery-live-booking-action"
                to="/delivery/live-bookings"
              >
                ⚡ Live Bookings
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/delivery/payment-schedule"
              >
                Payment Schedule
              </Link>

              <Link
                className="dashboard-button primary delivery-dashboard-booking-button"
                to="/delivery/batches"
              >
                My Delivery Bookings

                {deliveryNewCount > 0 && (
                  <span className="delivery-dashboard-booking-badge">
                    {deliveryNewCount}
                  </span>
                )}
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/delivery/earnings"
              >
                My Earnings &amp; COD
              </Link>

              {features?.delivery_verification_enabled && (
                <Link
                  className="dashboard-button secondary"
                  to="/delivery/verification"
                >
                  Delivery Verification
                </Link>
              )}
            </div>
          </article>
        )}


        {userRole === "seller_delivery_manager" && (
          <article className="react-dashboard-card">
            <span className="dashboard-eyebrow">
              Seller delivery manager
            </span>

            <h2>Seller Delivery Management</h2>

            <p>
              Coordinate seller Accept or Reject responses,
              review rejection reasons and fines, manage
              reassignment, and send accepted bookings to
              delivery assignment.
            </p>

            <p>
              <strong>Login method:</strong> Email OTP
            </p>

            <p>
              <strong>Accepted bookings ready:</strong>{" "}
              {managerDispatchAvailable
                ? managerReadyBookingCount
                : "Open management page to view"}
            </p>

            <div className="dashboard-actions">
              <Link
                className="dashboard-button primary manager-dashboard-response-button"
                to="/seller-delivery-manager/seller-responses"
              >
                Seller Response Management
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller-delivery-manager/delivery-dispatch"
              >
                Assign Multiple Bookings
              </Link>
            </div>
          </article>
        )}

        {userRole === "complaint_manager" && (
          <article className="react-dashboard-card">
            <span className="dashboard-eyebrow">
              Complaint management
            </span>

            <h2>Customer Support &amp; Complaint Management</h2>

            <p>
              Review customer complaints, order and item issues,
              delivery problems, help requests, and Contact Us
              enquiries from one support workspace.
            </p>

            <p>
              <strong>Login method:</strong> Email OTP
            </p>

            <p>
              <strong>Support access:</strong>{" "}
              Complaints, tickets and customer contact requests
            </p>

            <div className="dashboard-actions">
              <Link
                className="dashboard-button primary"
                to="/complaint-management"
              >
                Open Complaint Management
              </Link>
            </div>
          </article>
        )}
      </section>

      <BookingNotificationsDashboardCard
        role={userRole}
      />

      {userRole === "complaint_manager" && (
        <section className="seller-catalogue-navigation complaint-management-navigation">
          <div>
            <span className="dashboard-eyebrow">
              Support operations centre
            </span>

            <h2>Manage complaints, tickets and Contact Us requests</h2>

            <p>
              Open the complaint-management workspace to review new customer
              issues, inspect the related order or item, update ticket status,
              add customer-visible responses, and record when you contacted
              the customer.
            </p>

            <div className="seller-catalogue-stat">
              <span aria-hidden="true">✓</span>
              <span>
                Customer support workspace is available
              </span>
            </div>

            <div className="dashboard-actions">
              <Link
                className="dashboard-button primary"
                to="/complaint-management"
              >
                Open Complaint Management
              </Link>
            </div>
          </div>

          <div className="seller-catalogue-icon" aria-hidden="true">
            🎧
          </div>
        </section>
      )}

      {userRole === "seller_delivery_manager" && (
        <section
          className={`manager-booking-navigation${
            managerReadyBookingCount > 0 ||
            managerNewBatchCount > 0
              ? " has-manager-work"
              : ""
          }`}
        >
          <div className="manager-booking-heading">
            <div>
              <span className="dashboard-eyebrow">
                Delivery manager order centre
              </span>

              <h2>
                Seller responses and multiple booking assignment
              </h2>

              <p>
                Review seller responses and rejection issues first.
                Then select accepted seller bookings, compare eligible
                delivery people, and create one combined delivery route.
              </p>
            </div>

            {managerReadyBookingCount > 0 && (
              <Link
                className="manager-ready-booking-alert"
                to="/seller-delivery-manager/delivery-dispatch"
              >
                {managerReadyBookingCount} Accepted Ready
              </Link>
            )}
          </div>

          {managerDispatchAvailable ? (
            <>
              <div className="manager-booking-stats">
                <article>
                  <strong>
                    {managerReadyBookingCount}
                  </strong>
                  <span>Accepted bookings ready</span>
                </article>

                <article>
                  <strong>
                    {Number(
                      managerSummary.ready_order_count || 0,
                    )}
                  </strong>
                  <span>Customer orders ready</span>
                </article>

                <article>
                  <strong>
                    {Number(
                      managerSummary.eligible_delivery_people || 0,
                    )}
                  </strong>
                  <span>Eligible delivery people</span>
                </article>

                <article>
                  <strong>
                    {Number(
                      managerSummary.open_draft_count || 0,
                    )}
                  </strong>
                  <span>Open delivery drafts</span>
                </article>

                <article>
                  <strong>
                    {Number(
                      managerSummary.active_batches || 0,
                    )}
                  </strong>
                  <span>Active finalized batches</span>
                </article>

                <article>
                  <strong>
                    ₹
                    {Number(
                      managerSummary.pending_payout_amount || 0,
                    ).toFixed(2)}
                  </strong>
                  <span>Pending delivery payout</span>
                </article>
              </div>

              {managerRecentBatches.length > 0 && (
                <div className="manager-recent-batches">
                  {managerRecentBatches
                    .slice(0, 5)
                    .map((batch) => (
                      <article key={batch.id}>
                        <div>
                          <strong>
                            {batch.batch_number}
                          </strong>
                          <small>
                            {batch.delivery_person_name || "Delivery person"} ·{" "}
                            {Number(batch.booking_count || 0)} seller booking
                            {Number(batch.booking_count || 0) === 1
                              ? ""
                              : "s"}{" "}
                            · {Number(batch.order_count || 0)} customer order
                            {Number(batch.order_count || 0) === 1
                              ? ""
                              : "s"}
                          </small>
                        </div>

                        <span
                          className={`delivery-booking-status ${
                            batch.status || "assigned"
                          }`}
                        >
                          {titleCase(batch.status || "assigned")}
                        </span>

                        <div>
                          <span>Route</span>
                          <strong>
                            {Number(
                              batch.estimated_route_km || 0,
                            ).toFixed(2)}{" "}
                            km
                          </strong>
                        </div>

                        <div>
                          <span>Payout</span>
                          <strong>
                            ₹
                            {Number(
                              batch.payout_amount || 0,
                            ).toFixed(2)}
                          </strong>
                        </div>

                        <Link
                          className="dashboard-button secondary small"
                          to={`/seller-delivery-manager/delivery-dispatch/batches/${batch.id}`}
                        >
                          Open
                        </Link>
                      </article>
                    ))}
                </div>
              )}
            </>
          ) : (
            <div className="manager-booking-empty">
              <strong>
                Delivery-dispatch summary unavailable
              </strong>
              <p>
                Both manager navigation actions remain available.
              </p>
            </div>
          )}

          <div className="dashboard-actions">
            <Link
              className="dashboard-button primary manager-dashboard-response-button"
              to="/seller-delivery-manager/seller-responses"
            >
              Seller Response Management
            </Link>

            <Link
              className="dashboard-button secondary"
              to="/seller-delivery-manager/delivery-dispatch"
            >
              Select Multiple Accepted Bookings
            </Link>

            <Link
              className="dashboard-button secondary"
              to="/seller-delivery-manager/manage-multiple-bookings"
            >
              Manage Multiple Booking Routes
            </Link>
          </div>
        </section>
      )}

      {userRole === "seller_delivery_manager" && <ReturnCollectionPanel />}

      {userRole === "seller" && sellerOrderChannels?.instant_delivery === true && (
        <SellerQuickLiveBookingsPanel dashboard />
      )}

      {userRole === "delivery" && (
        <section className="delivery-live-bookings" aria-label="Live Quick Commerce delivery requests">
          <div className="delivery-live-bookings-intro">
            <div>
              <span className="dashboard-eyebrow">Instant delivery · First to accept</span>
              <h2>Live Quick Commerce bookings</h2>
              <p>
                Incoming Quick Commerce offers are shared with eligible nearby delivery partners.
                The first valid acceptance is assigned automatically—no delivery manager required.
              </p>
            </div>
            <Link className="dashboard-button primary delivery-live-booking-action" to="/delivery/live-bookings">
              Open Live Bookings
            </Link>
          </div>
          <QuickDeliveryOffersPanel dashboard />
        </section>
      )}

      {userRole === "delivery" && (
        <section
          className={`delivery-booking-navigation${
            deliveryNewCount > 0
              ? " has-new-bookings"
              : ""
          }`}
        >
          <div className="delivery-booking-heading">
            <div>
              <span className="dashboard-eyebrow">
                Delivery booking centre
              </span>

              <h2>
                {deliveryNewCount > 0
                  ? "New delivery bookings assigned to you"
                  : "My assigned delivery bookings"}
              </h2>

              <p>
                {deliveryNewCount > 0
                  ? "Review newly assigned seller pickups, customer deliveries, the combined route, payout, COD amount, and booking instructions."
                  : "View finalized bookings assigned by the Seller Delivery Manager and track pickup, delivery, payout, COD, and completion progress."}
              </p>
            </div>

            {deliveryNewCount > 0 && (
              <Link
                className="delivery-new-booking-alert"
                to="/delivery/batches"
              >
                <span aria-hidden="true">●</span>
                {deliveryNewCount} New Booking
                {deliveryNewCount === 1 ? "" : "s"}
              </Link>
            )}
          </div>

          {deliveryDispatchAvailable ? (
            <>
              <div className="delivery-booking-stats">
                <article className="delivery-booking-stat">
                  <strong>
                    {Number(deliverySummary.total_batches || 0)}
                  </strong>
                  <span>Total bookings</span>
                </article>

                <article className="delivery-booking-stat">
                  <strong>{deliveryNewCount}</strong>
                  <span>New bookings</span>
                </article>

                <article className="delivery-booking-stat">
                  <strong>
                    {Number(deliverySummary.active_batches || 0)}
                  </strong>
                  <span>Active routes</span>
                </article>

                <article className="delivery-booking-stat">
                  <strong>
                    {Number(deliverySummary.assigned_orders || 0)}
                  </strong>
                  <span>Customer orders</span>
                </article>

                <article className="delivery-booking-stat">
                  <strong>
                    ₹
                    {Number(
                      deliverySummary.pending_payout_amount || 0,
                    ).toFixed(2)}
                  </strong>
                  <span>Pending payout</span>
                </article>

                <article className="delivery-booking-stat">
                  <strong>
                    ₹
                    {Number(
                      deliverySummary.pending_cod_collection || 0,
                    ).toFixed(2)}
                  </strong>
                  <span>COD to collect</span>
                </article>
              </div>

              {deliveryRecentBookings.length > 0 ? (
                <div className="delivery-recent-bookings">
                  {deliveryRecentBookings.map((booking) => {
                    const isNew =
                      !booking.delivery_seen_at &&
                      booking.status !== "cancelled";

                    return (
                      <article
                        className={`delivery-recent-booking${
                          isNew ? " is-new" : ""
                        }`}
                        key={booking.id}
                      >
                        <div>
                          <h3>
                            {booking.batch_number}

                            {isNew && (
                              <span className="delivery-dashboard-booking-badge">
                                New
                              </span>
                            )}
                          </h3>

                          <small>
                            {Number(booking.booking_count || 0)} seller
                            booking
                            {Number(booking.booking_count || 0) === 1
                              ? ""
                              : "s"}{" "}
                            · {Number(booking.order_count || 0)} customer
                            order
                            {Number(booking.order_count || 0) === 1
                              ? ""
                              : "s"}
                          </small>
                        </div>

                        <div>
                          <span>Route</span>
                          <strong>
                            {Number(
                              booking.estimated_route_km || 0,
                            ).toFixed(2)}{" "}
                            km
                          </strong>
                        </div>

                        <div>
                          <span>Payout</span>
                          <strong>
                            ₹
                            {Number(
                              booking.payout_amount || 0,
                            ).toFixed(2)}
                          </strong>
                        </div>

                        <div>
                          <span>COD</span>
                          <strong>
                            ₹
                            {Number(
                              booking.cod_collection_amount || 0,
                            ).toFixed(2)}
                          </strong>
                        </div>

                        <span
                          className={`delivery-booking-status ${
                            booking.status || "assigned"
                          }`}
                        >
                          {titleCase(booking.status || "assigned")}
                        </span>

                        <Link
                          className="dashboard-button secondary small"
                          to={`/delivery/batches/${booking.id}`}
                        >
                          Open Booking
                        </Link>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="delivery-booking-empty">
                  <strong>No delivery booking assigned yet</strong>
                  <p>
                    Finalized delivery bookings will appear here after
                    the delivery manager confirms the delivery person
                    and final delivery amount.
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="delivery-booking-empty">
              <strong>Delivery booking summary unavailable</strong>
              <p>
                The navigation remains available. Open My Delivery
                Bookings to check your current routes.
              </p>
            </div>
          )}

          <div className="dashboard-actions">
            <Link
              className="dashboard-button primary delivery-dashboard-booking-button"
              to="/delivery/batches"
            >
              View All Delivery Bookings

              {deliveryNewCount > 0 && (
                <span className="delivery-dashboard-booking-badge">
                  {deliveryNewCount}
                </span>
              )}
            </Link>
          </div>
        </section>
      )}

      {userRole === "seller" && (
        <section className="seller-catalogue-navigation">
          <div>
            <span className="dashboard-eyebrow">
              Seller product catalogue
            </span>

            <h2>Select the categories and items you can sell</h2>

            <p>
              Choose from the active categories and sub-items created
              by the administrator. You can update your selection at
              any time.
            </p>

            <div className="seller-catalogue-stat">
              <span aria-hidden="true">✓</span>
              <span>
                {selectedItemCount} item
                {selectedItemCount === 1 ? "" : "s"} currently selected
              </span>
            </div>

            <div className="dashboard-actions">
              {features?.seller_catalog_enabled ? (
                <>
                  <Link
                    className="dashboard-button primary"
                    to="/seller/catalog-selection"
                  >
                    Select Categories &amp; Sub-Items
                  </Link>
                  <Link
                    className="dashboard-button secondary"
                    to="/seller/catalog-selection"
                  >
                    Update Current Selection
                  </Link>
                </>
              ) : (
                <span className="dashboard-status disabled">
                  Seller catalogue is unavailable
                </span>
              )}
            </div>
          </div>

          <div className="seller-catalogue-icon" aria-hidden="true">
            🧃
          </div>
        </section>
      )}

      {userRole === "seller" && (
        <section className="seller-catalogue-navigation">
          <div>
            <span className="dashboard-eyebrow">
              Nearby order fulfilment
            </span>

            <h2>Inventory, Bookings and Payments</h2>

            <p>
              Maintain available quantities, review products assigned
              to you, confirm payment status, and track your payable
              settlement amount.
            </p>

            <div className="seller-catalogue-stat">
              <span aria-hidden="true">
                {Number(
                  sellerFulfillment?.summary?.new_count || 0,
                ) > 0
                  ? "!"
                  : "✓"}
              </span>

              <span>
                {sellerFulfillmentAvailable ? (
                  <>
                    {Number(
                      sellerFulfillment?.summary?.new_count || 0,
                    )}{" "}
                    new ·{" "}
                    {Number(
                      sellerFulfillment?.summary?.active_count || 0,
                    )}{" "}
                    active · ₹
                    {Number(
                      sellerFulfillment?.summary
                        ?.seller_payable_amount || 0,
                    ).toFixed(2)}{" "}
                    payable
                  </>
                ) : (
                  "Inventory and booking management is ready"
                )}
              </span>
            </div>

            <div className="dashboard-actions">
              <Link
                className="dashboard-button primary"
                to="/seller/inventory"
              >
                Manage Inventory
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller/bookings"
              >
                View Bookings and Payments
              </Link>

              <Link
                className="dashboard-button secondary"
                to="/seller/earnings"
              >
                View Earnings &amp; Settlements
              </Link>

              {Number(
                sellerFulfillment?.summary
                  ?.pending_response_count || 0,
              ) > 0 && (
                <span className="dashboard-status disabled">
                  {
                    sellerFulfillment?.summary
                      ?.pending_response_count
                  }{" "}
                  awaiting response
                </span>
              )}

              {Number(
                sellerFulfillment?.summary
                  ?.payment_waiting_count || 0,
              ) > 0 && (
                <span className="dashboard-status disabled">
                  {
                    sellerFulfillment?.summary
                      ?.payment_waiting_count
                  }{" "}
                  waiting for payment
                </span>
              )}
            </div>
          </div>

          <div className="seller-catalogue-icon" aria-hidden="true">
            📦
          </div>
        </section>
      )}

      {userRole === "seller" && sellerRazorpayAvailable && (
        <section className="seller-catalogue-navigation">
          <div>
            <span className="dashboard-eyebrow">
              Seller online payments
            </span>

            <h2>
              {sellerRazorpay?.bank_verified
                ? "Configure and manage Razorpay payments"
                : "Complete bank verification before Razorpay setup"}
            </h2>

            <p>
              {sellerRazorpay?.bank_verified
                ? "Add encrypted Razorpay credentials, submit them for administrator testing, and activate verified Live Mode payments."
                : "Your settlement bank account must be approved before Razorpay credentials can be submitted."}
            </p>

            <div className="seller-catalogue-stat">
              <span aria-hidden="true">
                {sellerRazorpay?.state?.live_active ? "✓" : "₹"}
              </span>
              <span>
                Status:{" "}
                {titleCase(
                  sellerRazorpay?.gateway?.status ||
                    "NOT_CONFIGURED",
                )}
              </span>
            </div>

            <div className="dashboard-actions">
              {sellerRazorpay?.bank_verified ? (
                <Link
                  className="dashboard-button primary"
                  to="/seller/payments/razorpay"
                >
                  Manage Razorpay
                </Link>
              ) : (
                <Link
                  className="dashboard-button primary"
                  to="/seller/verification"
                >
                  Open Bank Verification
                </Link>
              )}

              {sellerRazorpay?.state?.pending_admin_test && (
                <span className="dashboard-status disabled">
                  Pending administrator payment test
                </span>
              )}

              {sellerRazorpay?.state?.awaiting_activation && (
                <span className="dashboard-status approved">
                  Live credentials verified
                </span>
              )}

              {sellerRazorpay?.state?.live_active && (
                <span className="dashboard-status approved">
                  Live payments active
                </span>
              )}
            </div>
          </div>

          <div className="seller-catalogue-icon" aria-hidden="true">
            ₹
          </div>
        </section>
      )}


      </div>
    </main>
  );
}
