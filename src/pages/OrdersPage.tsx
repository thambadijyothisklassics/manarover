import { latestCancellation, CancellationBadges, BookingLifecycleBadge, OrderCancellationPanel, type CaseView } from "../components/OrderCancellationPanel";
import { OrderChatDrawer, type ChatTarget } from "../components/OrderChatDrawer";
import { useCallback, useEffect, useMemo, useState } from "react";

import { Link, useLocation, useNavigate } from "react-router-dom";



import { ApiRequestError, getOrders } from "../lib/api";
import { getMyOfflineOrders } from "../services/offlineShopApi";
import { applyCustomerCase, mergeOfflineOrders, isBuyOffline, isShopTakeaway, isOfflineShop, shopPhaseLabel } from "../lib/offlineUnifiedOrders";
import { useLiveOrderTracking } from "../hooks/useLiveOrderTracking";
import { OrderStatusBadge } from "../components/OrderProgressView";

import type {

  CommerceOrder,

  OrderItem,

  OrdersPayload,

} from "../types/commerce";
import "../styles/orders-page.css";



const EMPTY_ORDERS: OrdersPayload = {

  success: true,

  authenticated: true,

  orders: [],

  count: 0,

  currency_symbol: "₹",

  csrf_token: "",

};



interface SubscriptionOrderItem extends OrderItem {

  is_subscription?: boolean;

  item_type?: string;

  subscription_plan_code?: string;

  delivery_count?: number;

  delivery_dates?: string[];

  subscription_combination_name?: string;

  included_catalog_items?: Array<{

    name?: string;

    unit_label?: string;

    quantity?: number;

  }>;

  complimentary_items?: Array<{

    name?: string;

    unit_label?: string;

  }>;

}



interface DeliveryAwareOrderItem extends SubscriptionOrderItem {

  product_type?: string;

  delivery_time_slot?: "morning" | "evening" | "both" | string;

  selected_delivery_time_slots?: Array<"morning" | "evening" | string>;

  delivery_type?: "instant_delivery" | "one_day_delivery" | string;

}



interface ProcessingCommerceOrder extends CommerceOrder {

  can_delete_processing?: boolean;

  delete_processing_api_url?: string;

}



interface DeleteProcessingOrderPayload {

  success?: boolean;

  message?: string;

  deleted_order_id?: string;

  csrf_token?: string;

  login_url?: string;

}



class DeleteProcessingOrderError extends Error {

  status: number;

  loginUrl: string;

  csrfToken: string;



  constructor(message: string, status: number, loginUrl = "", csrfToken = "") {

    super(message);

    this.name = "DeleteProcessingOrderError";

    this.status = status;

    this.loginUrl = loginUrl;

    this.csrfToken = csrfToken;

  }

}



async function deleteProcessingOrder(

  order: ProcessingCommerceOrder,

  csrfToken: string,

): Promise<DeleteProcessingOrderPayload> {

  const apiUrl =

    String(order.delete_processing_api_url || "").trim() ||

    `/react/api/commerce/orders/${encodeURIComponent(order.id)}/delete-processing`;

  const body = new URLSearchParams({

    csrf_token: csrfToken,

  });



  const response = await fetch(apiUrl, {

    method: "POST",

    credentials: "include",

    headers: {

      Accept: "application/json",

      "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",

      "X-CSRF-Token": csrfToken,

    },

    body: body.toString(),

  });



  const result = (await response

    .json()

    .catch(() => ({}))) as DeleteProcessingOrderPayload;



  if (!response.ok || result.success !== true) {

    throw new DeleteProcessingOrderError(

      result.message || "Unable to delete the processing order.",

      response.status,

      result.login_url || "",

      result.csrf_token || "",

    );

  }



  return result;

}







function money(symbol: string, value: number | undefined): string {

  return `${symbol}${Number(value || 0).toFixed(2)}`;

}



function humanize(value: string | undefined): string {

  return String(value || "pending")

    .trim()

    .replace(/[-_]+/g, " ")

    .replace(/\b\w/g, (letter) => letter.toUpperCase());

}



function deliveryTimeLabel(value: string): string {

  if (value === "both") return "Morning & Evening";

  if (value === "morning") return "Morning";

  if (value === "evening") return "Evening";

  return humanize(value);

}



function deliveryTypeLabel(value: string): string {

  if (value === "instant_delivery") return "Quick Delivery";

  if (value === "one_day_delivery") return "General Delivery";

  return humanize(value);

}



function selectedDeliveryTimeSlots(

  item: DeliveryAwareOrderItem,

): string[] {

  const supplied = Array.isArray(item.selected_delivery_time_slots)

    ? item.selected_delivery_time_slots

    : [];

  const selected = supplied.filter(

    (slot) => slot === "morning" || slot === "evening",

  );

  if (selected.length) return [...new Set(selected)];

  if (item.delivery_time_slot === "both") return ["morning", "evening"];

  if (

    item.delivery_time_slot === "morning" ||

    item.delivery_time_slot === "evening"

  ) {

    return [item.delivery_time_slot];

  }

  return [];

}



function uniqueItemValues(

  items: DeliveryAwareOrderItem[],

  key: "product_type" | "delivery_time_slot" | "delivery_type",

): string[] {

  const values = new Map<string, string>();



  items.forEach((item) => {

    const value = String(item[key] || "").trim();

    if (value) values.set(value.toLowerCase(), value);

  });



  return [...values.values()];

}



function orderFulfillmentDetails(items: OrderItem[]) {

  const deliveryItems = items as DeliveryAwareOrderItem[];

  const productTypes = uniqueItemValues(deliveryItems, "product_type");

  const deliveryTimes = [...new Set(

    deliveryItems.flatMap(selectedDeliveryTimeSlots),

  )];

  const deliveryTypes = uniqueItemValues(deliveryItems, "delivery_type");



  return [

    {

      label: productTypes.length === 1 ? "Product type" : "Product types",

      value: productTypes.map(humanize).join(", "),

    },

    {

      label: "Selected delivery time",

      value: deliveryTimes

        .map((value) => `✓ ${deliveryTimeLabel(value)}`)

        .join(" · "),

    },

    {

      label: "Delivery speed",

      value: deliveryTypes.map(deliveryTypeLabel).join(", "),

    },

  ].filter((detail) => detail.value);

}



function formatOrderDate(value: string | undefined): string {

  if (!value) {

    return "Date unavailable";

  }



  const date = new Date(value);



  if (Number.isNaN(date.getTime())) {

    return value;

  }



  return new Intl.DateTimeFormat(undefined, {

    dateStyle: "medium",

    timeStyle: "short",

  }).format(date);

}



function itemCount(order: CommerceOrder): number {

  if (typeof order.item_count === "number" && order.item_count > 0) {

    return order.item_count;

  }



  return (order.items || []).reduce(

    (total, item) => total + Math.max(0, Number(item.quantity || 0)),

    0,

  );

}



function itemSubtitle(item: OrderItem): string {

  const parts = [

    item.size,

    item.unit_label,

    `Qty ${Math.max(1, Number(item.quantity || 1))}`,

  ].filter(Boolean);



  return parts.join(" · ");

}



function subscriptionOrderItem(

  item: OrderItem | undefined,

): SubscriptionOrderItem | null {

  if (!item) return null;

  const candidate = item as SubscriptionOrderItem;

  return candidate.is_subscription || candidate.item_type === "subscription"

    ? candidate

    : null;

}



function OrderItemImage({

  item,

  className,

}: {

  item: OrderItem | undefined;

  className: string;

}) {

  return (

    <div

      className={`orders-page-product-image ${className}`}

      aria-hidden="true"

    >

      {item?.image_url ? (

        <img src={item.image_url} alt="" loading="lazy" />

      ) : (

        <span>🥤</span>

      )}

    </div>

  );

}



function OrderProductSummary({ order }: { order: CommerceOrder }) {

  const items = Array.isArray(order.items) ? order.items : [];

  const fulfillmentDetails = orderFulfillmentDetails(items);



  const primaryItem = items[0];

  const primarySubscription = subscriptionOrderItem(primaryItem);

  const previewItems = items.slice(0, 3);



  const extraItemCount = Math.max(0, items.length - 3);



  return (

    <div className="orders-page-products">

      <div

        className="orders-page-image-stack"

        aria-label={`${items.length} ordered product image${items.length === 1 ? "" : "s"}`}

      >

        <OrderItemImage item={previewItems[0]} className="primary" />



        {previewItems[1] ? (

          <OrderItemImage item={previewItems[1]} className="secondary" />

        ) : null}



        {previewItems[2] ? (

          <OrderItemImage item={previewItems[2]} className="tertiary" />

        ) : null}



        {extraItemCount > 0 ? (

          <span className="orders-page-more-images">+{extraItemCount}</span>

        ) : null}

      </div>



      <div className="orders-page-product-copy">

        <small>

          {items.length === 1

            ? "Ordered product"

            : `${items.length} ordered products`}

        </small>



        <h2>{primaryItem?.name || "Order products"}</h2>



        <p>

          {primaryItem

            ? itemSubtitle(primaryItem)

            : `${itemCount(order)} item(s)`}

        </p>



        {primarySubscription ? (

          <div className="orders-page-item-chips">

            <span className="orders-page-item-chip">

              Subscription ·{" "}

              {String(

                primarySubscription.subscription_plan_code || "plan",

              ).replace("_", " ")}

            </span>

            <span className="orders-page-item-chip">

              {primarySubscription.delivery_count ||

                primarySubscription.delivery_dates?.length ||

                0}{" "}

              deliveries

            </span>

            {primarySubscription.subscription_combination_name ? (

              <span className="orders-page-item-chip">

                {primarySubscription.subscription_combination_name}

              </span>

            ) : null}

            {primarySubscription.included_catalog_items?.map(

              (included, index) => (

                <span

                  className="orders-page-item-chip"

                  key={`included-${included.name}-${index}`}

                >

                  {included.name}

                  {included.unit_label ? ` · ${included.unit_label}` : ""}

                </span>

              ),

            )}

            {primarySubscription.complimentary_items?.map(

              (complimentary, index) => (

                <span

                  className="orders-page-item-chip"

                  key={`complimentary-${complimentary.name}-${index}`}

                >

                  Complimentary: {complimentary.name}

                </span>

              ),

            )}

          </div>

        ) : null}



      </div>



      {fulfillmentDetails.length ? (

        <dl

          className="orders-page-fulfillment-details"

          aria-label="Product and delivery details"

        >

          {fulfillmentDetails.map((detail) => (

            <div key={detail.label}>

              <dt>{detail.label}</dt>

              <dd>{detail.value}</dd>

            </div>

          ))}

        </dl>

      ) : null}



      {items.length > 1 ? (

        <div className="orders-page-item-chips orders-page-extra-items">

          {items.slice(1, 3).map((item) => (

            <span

              className="orders-page-item-chip"

              key={`${item.item_id}-${item.name}`}

            >

              {item.name}

              {" × "}

              {Math.max(1, Number(item.quantity || 1))}

            </span>

          ))}



          {items.length > 3 ? (

            <span className="orders-page-item-chip">

              +{items.length - 3} more

            </span>

          ) : null}

        </div>

      ) : null}



      <p className="orders-page-order-reference orders-page-order-reference-wide">

        Placed {formatOrderDate(order.created_at)}

        {" · "}

        <strong>{order.order_number} {(order as unknown as {bulk_order?:boolean}).bulk_order && <small>· Bulk order</small>}</strong>

      </p>

    </div>

  );

}



export function OrdersPage() {

  const navigate = useNavigate();

  const location = useLocation();



  const [chatTarget, setChatTarget] = useState<ChatTarget | null>(null);
  const [observedCases,setObservedCases]=useState<Record<string,CaseView>>({});
  const observeCase=useCallback((view:CaseView)=>setObservedCases(old=>({...old,[view.order_id]:view})),[]);
  const [payload, setPayload] = useState<OrdersPayload>(EMPTY_ORDERS);
  const { statuses: liveStatuses, refresh: refreshStatuses, connectionError: trackingError, connected: liveConnected, lastUpdated } = useLiveOrderTracking();



  const [loading, setLoading] = useState(true);



  const [pageError, setPageError] = useState("");



  const [pageNotice, setPageNotice] = useState("");



  const [deletingOrderId, setDeletingOrderId] = useState("");



  const loadOrders = useCallback(async (silent = false) => {

    if (!silent) {
      setLoading(true);
      setPageError("");
      setPageNotice("");
    }



    try {

      const [result, shopResult] = await Promise.all([getOrders(), getMyOfflineOrders().catch(() => null)]);
      setPayload({ ...result, orders: mergeOfflineOrders(result.orders, shopResult?.orders || []) });

    } catch (error) {

      if (error instanceof ApiRequestError && error.status === 401) {

        const next = encodeURIComponent(

          `${location.pathname}${location.search}`,

        );



        navigate(`${error.loginUrl || "/react/login"}?next=${next}`, {

          replace: true,

        });



        return;

      }



      setPageError(

        error instanceof Error ? error.message : "Unable to load your orders.",

      );

    } finally {
      if (!silent) setLoading(false);
    }

  }, [location.pathname, location.search, navigate]);



  useEffect(() => {

    const timer = window.setTimeout(() => {

      void loadOrders();

    }, 0);



    return () => {

      window.clearTimeout(timer);

    };

  }, [loadOrders]);



  // Refresh new orders in the list even when another tab creates a booking.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadOrders(true);
    }, 25000);
    return () => window.clearInterval(timer);
  }, [loadOrders]);

  const handleDeleteProcessingOrder = useCallback(

    async (order: ProcessingCommerceOrder) => {

      if (order.can_delete_processing !== true) {

        return;

      }
      const csrfToken = payload.csrf_token;
      if (!csrfToken) {
        setPageError("Security token unavailable. Refresh the page and try again.");
        return;
      }



      const confirmed = window.confirm(

        `Delete processing order ${order.order_number || order.id}? Seller stock and coupon usage will be released.`,

      );

      if (!confirmed) {

        return;

      }



      setDeletingOrderId(order.id);

      setPageError("");

      setPageNotice("");



      try {

        const result = await deleteProcessingOrder(order, csrfToken);



        setPayload((current) => {

          const orders = current.orders.filter(

            (currentOrder) => currentOrder.id !== order.id,

          );



          return {

            ...current,

            orders,

            count: orders.length,

            csrf_token: result.csrf_token || current.csrf_token,

          };

        });

        setPageNotice(result.message || "The processing order was deleted.");

      } catch (error) {

        if (error instanceof DeleteProcessingOrderError) {

          if (error.csrfToken) {

            setPayload((current) => ({

              ...current,

              csrf_token: error.csrfToken,

            }));

          }



          if (error.status === 401) {

            const next = encodeURIComponent(

              `${location.pathname}${location.search}`,

            );

            navigate(`${error.loginUrl || "/react/login"}?next=${next}`, {

              replace: true,

            });

            return;

          }

        }



        setPageError(

          error instanceof Error

            ? error.message

            : "Unable to delete the processing order.",

        );

      } finally {

        setDeletingOrderId("");

      }

    },

    [location.pathname, location.search, navigate, payload.csrf_token],

  );



  const orderStats = useMemo(() => {

    const paid = payload.orders.filter(

      (order) => String(order.payment_status || "").toLowerCase() === "paid",

    ).length;



    const active = payload.orders.filter(

      (order) => {
        const stage = liveStatuses[order.id]?.stage || String(order.status || "").toLowerCase();
        return !["delivered", "completed", "cancelled", "failed"].includes(stage);
      },

    ).length;



    return {

      total: payload.orders.length,

      active,

      paid,

    };

  }, [payload.orders, liveStatuses]);



  return (

    <>




      <OrderChatDrawer open={Boolean(chatTarget)} target={chatTarget} onClose={() => setChatTarget(null)} />

      <main className="react-orders-page">

        <section className="orders-page-heading">

          <div>

            <span className="orders-page-eyebrow">Order history</span>



            <h1>Your Orders</h1>



            <p>

              Live delivery progress, seller/rider status, customer chat, payment information, and order details.

            </p>

          </div>



          <div className="orders-page-heading-actions">

            <Link

              className="orders-page-button orders-page-button-primary"

              to="/support/tickets"

            >

              Help & My Tickets

            </Link>



            <Link

              className="orders-page-button orders-page-button-secondary"

              to="/"

            >

              Continue Shopping

            </Link>

          </div>

        </section>



        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:14}}>
          <small style={{color:"#60616a"}}>
            {trackingError ? `Live tracking unavailable: ${trackingError}`
              : liveConnected ? "Live order updates connected" : lastUpdated ? "Order statuses refresh automatically" : "Loading delivery updates…"}
          </small>
          <button type="button" className="orders-page-button orders-page-button-secondary"
            onClick={() => { void loadOrders(true); void refreshStatuses(); }}>Refresh order status</button>
        </div>

        {pageNotice ? (

          <section

            className="orders-page-alert orders-page-alert-success"

            role="status"

          >

            {pageNotice}

          </section>

        ) : null}



        {pageError ? (

          <section className="orders-page-alert" role="alert">

            {pageError}

          </section>

        ) : loading ? (

          <section className="orders-page-loading">

            Loading your orders…

          </section>

        ) : payload.orders.length ? (

          <>

            <section className="orders-page-summary-strip">

              <article className="orders-page-stat">

                <span>Total Orders</span>



                <strong>{orderStats.total}</strong>

              </article>



              <article className="orders-page-stat">

                <span>Active Orders</span>



                <strong>{orderStats.active}</strong>

              </article>



              <article className="orders-page-stat">

                <span>Paid Orders</span>



                <strong>{orderStats.paid}</strong>

              </article>

            </section>



            <section className="orders-page-list">

              {payload.orders.map((rawOrder: CommerceOrder) => {
                const observed=observedCases[rawOrder.id];
                const order=applyCustomerCase(rawOrder,observed);

                const orderCase = latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case);
                const isCancelled = orderCase?.request_status === "approved" || ["cancelled","canceled"].includes(String(order.status).toLowerCase());
                const currentStatus = isCancelled ? { ...liveStatuses[order.id], order_id: order.id, stage: "cancelled" as const, label: "Cancelled" } : liveStatuses[order.id];
                const processingOrder = order as ProcessingCommerceOrder;

                const canDeleteProcessing =

                  processingOrder.can_delete_processing === true;

                const isDeleting = deletingOrderId === order.id;



                return (

                  <article className="orders-page-card" key={order.id}>

                    <OrderProductSummary order={order} />
                    <BookingLifecycleBadge status={isCancelled ? "cancelled" : order.status} deliveryStatus={currentStatus?.stage}/>
                    <CancellationBadges value={latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case)}/>
                    <div style={{gridColumn:"1 / -1",display:"flex",flexWrap:"wrap",gap:"10px",alignItems:"center"}}><strong>Payment: {humanize(orderCase?.refund_status==="refunded"?"refunded":observed?.payment_status??liveStatuses[order.id]?.payment_status??order.payment_status)}</strong>{orderCase?.refund_status && orderCase.refund_status!=="not_assessed" && <span className={`oc-badge oc-${orderCase.refund_status==="refunded"?"green":"amber"}`}>Refund: {humanize(orderCase.refund_status)}</span>}{!!(observed?.settlement_statuses??order.settlement_statuses)?.length && <span>Seller settlement: {(observed?.settlement_statuses??order.settlement_statuses??[]).map(humanize).join(" · ")}</span>}</div>
                    {isOfflineShop(order) && <div className="orders-page-meta" aria-label="Offline shop order status">
                      <strong>🏪 {isBuyOffline(order) ? "Buy Offline" : isShopTakeaway(order) ? "Takeaway" : "Quick home delivery"}</strong>
                      <span>{isCancelled ? "Cancelled" : currentStatus?.stage === "delivered" ? "Delivered" : shopPhaseLabel(order)}</span>
                    </div>}



                    <div className="orders-page-meta">

                      <strong>{itemCount(order)} item(s)</strong>



                      <OrderStatusBadge current={currentStatus} fallback={isOfflineShop(order) ? shopPhaseLabel(order) : humanize(order.status)} />

                    </div>



                    <div className="orders-page-meta orders-page-payment-column">

                      <strong className="orders-page-total">

                        {money(payload.currency_symbol, order.total)}

                      </strong>



                      <p className="orders-page-payment-status">

                        {humanize(order.payment_method)}

                        {" · "}

                        {humanize((latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case))?.refund_status === "refunded" ? "refunded" : observed?.payment_status ?? liveStatuses[order.id]?.payment_status ?? order.payment_status)}

                      </p>

                    </div>



                    <div className="orders-page-actions">

                      <Link

                        className="orders-page-button orders-page-button-primary"

                        to={`/orders/${encodeURIComponent(order.id)}`}

                      >

                        View Details

                      </Link>



                      {!isShopTakeaway(order) && !isCancelled && currentStatus?.stage !== "delivered" && <button type="button" className="orders-page-button orders-page-button-secondary"
                        onClick={() => setChatTarget({ orderId: order.id, title: `Order ${order.order_number || order.id}` })}>
                        💬 Chat with delivery
                      </button>}

                      <Link

                        className="orders-page-button orders-page-raise-issue"

                        to={`/support/tickets/new?orderId=${encodeURIComponent(

                          order.id,

                        )}&orderNumber=${encodeURIComponent(

                          String(order.order_number || order.id),

                        )}&issueType=delivery_issue`}

                      >

                        Raise Issue

                      </Link>



                      {canDeleteProcessing ? (

                        <button

                          className="orders-page-button orders-page-button-danger"

                          type="button"

                          disabled={isDeleting}

                          onClick={() => {

                            void handleDeleteProcessingOrder(processingOrder);

                          }}

                        >

                          {isDeleting ? "Deleting…" : "Delete"}

                        </button>

                      ) : null}

                    </div>

                  <div style={{gridColumn:"1 / -1",minWidth:0}}><OrderCancellationPanel recordId={order.id} kind="order" role="customer" status={isCancelled?"cancelled":order.status} deliveryStatus={currentStatus?.stage} phase={isOfflineShop(order)?(order as CommerceOrder & {offline_shop_phase?:string}).offline_shop_phase:undefined} initial={latestCancellation(order.order_cancellation, liveStatuses[order.id]?.order_cancellation, observed?.case)} onObserved={observeCase} onChanged={()=>{void loadOrders(true);void refreshStatuses();}}/></div>
                  </article>

                );

              })}

            </section>

          </>

        ) : (

          <section className="orders-page-empty">

            <div aria-hidden="true">📦</div>



            <h2>No orders yet</h2>



            <p>

              Your completed and pending orders will appear here after you place

              an order.

            </p>



            <Link

              className="orders-page-button orders-page-button-primary"

              to="/"

            >

              Browse Juice Shop

            </Link>

          </section>

        )}

      </main>

    </>

  );

}
