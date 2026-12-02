import {
  useCallback,
  useEffect,
  useState,
} from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router";
import { openConversation } from "../api/chatApi";
import {
  cancelOrder,
  completeOrder,
  getMyOrders,
} from "../api/orderApi";
import { AppHeader } from "../components/layout/AppHeader";
import { Pagination } from "../components/marketplace/Pagination";
import {
  formatMarketplaceDate,
  formatMarketplacePrice,
} from "../features/marketplace/marketplaceFormatters";
import { ApiError } from "../types/api";
import type {
  Order,
  OrderPage,
  OrderRole,
  OrderStatus,
} from "../types/order";
import "../styles/marketplace.css";
import "../styles/orders-chat.css";

const PAGE_SIZE = 10;

const STATUS_LABELS: Record<OrderStatus, string> = {
  RESERVED: "Reserved",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

interface OrdersLocationState {
  reservedTitle?: string;
}

export function OrdersPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const role: OrderRole =
    searchParams.get("role") === "SELLER" ? "SELLER" : "BUYER";
  const page = Math.max(0, Number(searchParams.get("page")) || 0);
  const reservedTitle = (location.state as OrdersLocationState | null)
    ?.reservedTitle;

  const [orderPage, setOrderPage] = useState<OrderPage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  const reload = useCallback(() => {
    setReloadVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setIsLoading(true);
    setLoadError(null);

    void getMyOrders(role, page, PAGE_SIZE, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setOrderPage(result);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(error);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [role, page, reloadVersion]);

  function switchRole(nextRole: OrderRole) {
    setActionError(null);
    setSearchParams({ role: nextRole });
  }

  function changePage(nextPage: number) {
    const next = new URLSearchParams(searchParams);

    if (nextPage > 0) {
      next.set("page", String(nextPage));
    } else {
      next.delete("page");
    }

    setSearchParams(next);
  }

  async function runAction(
    order: Order,
    action: (orderId: string) => Promise<Order>,
  ) {
    setBusyOrderId(order.id);
    setActionError(null);

    try {
      const updated = await action(order.id);

      // Replace in place: no need to refetch the whole page.
      setOrderPage((current) =>
        current
          ? {
              ...current,
              items: current.items.map((item) =>
                item.id === updated.id ? updated : item,
              ),
            }
          : current,
      );
    } catch (error: unknown) {
      setActionError(describeOrderError(error));

      // 409: the other party already completed / cancelled it. Show the truth.
      if (error instanceof ApiError && error.status === 409) {
        reload();
      }
    } finally {
      setBusyOrderId(null);
    }
  }

  async function messageAboutOrder(order: Order) {
    setBusyOrderId(order.id);
    setActionError(null);

    try {
      // Only the buyer can open a conversation; it is idempotent.
      const conversation = await openConversation(order.listingId);
      navigate(`/messages/${conversation.id}`);
    } catch (error: unknown) {
      setActionError(describeOrderError(error));
      setBusyOrderId(null);
    }
  }

  return (
    <main className="market-shell">
      <AppHeader subtitle="Orders" />

      <section className="orders-content">
        <div className="orders-heading">
          <div>
            <p className="section-kicker">ORDERS</p>
            <h1>{role === "BUYER" ? "Items I reserved" : "Items I'm selling"}</h1>
            <p>
              A reservation holds the item until the in-person hand-off. The
              seller completes it after pickup; either side can cancel before
              that. Reservations that are not picked up in time are cancelled
              automatically and the item goes back on sale.
            </p>
          </div>
        </div>

        <div className="seller-status-filters" role="tablist">
          <RoleTab
            label="Buying"
            active={role === "BUYER"}
            onClick={() => switchRole("BUYER")}
          />
          <RoleTab
            label="Selling"
            active={role === "SELLER"}
            onClick={() => switchRole("SELLER")}
          />
        </div>

        {reservedTitle && role === "BUYER" && (
          <div className="orders-success">
            Reserved “{reservedTitle}”. Message the seller to arrange pickup.
          </div>
        )}

        {actionError && (
          <div className="seller-action-error">{actionError}</div>
        )}

        {loadError != null && (
          <div className="market-message error-message">
            <div>
              <strong>Unable to load orders</strong>
              <p>{describeOrderError(loadError)}</p>
            </div>
            <button type="button" onClick={reload}>
              Try again
            </button>
          </div>
        )}

        {isLoading && !orderPage && (
          <div className="seller-listings-loading">Loading orders...</div>
        )}

        {!isLoading && loadError == null && orderPage?.items.length === 0 && (
          <div className="empty-listings">
            <span aria-hidden="true">∅</span>
            <h3>No orders yet</h3>
            <p>
              {role === "BUYER" ? (
                <>
                  Find something on the{" "}
                  <Link to="/marketplace">marketplace</Link> and reserve it.
                </>
              ) : (
                "When a buyer reserves one of your listings it shows up here."
              )}
            </p>
          </div>
        )}

        {orderPage && orderPage.items.length > 0 && (
          <>
            <div className="order-list">
              {orderPage.items.map((order) => (
                <OrderRow
                  key={order.id}
                  order={order}
                  role={role}
                  isBusy={busyOrderId === order.id}
                  onCancel={() => void runAction(order, cancelOrder)}
                  onComplete={() => void runAction(order, completeOrder)}
                  onMessage={() => void messageAboutOrder(order)}
                />
              ))}
            </div>

            <Pagination
              page={orderPage.page}
              totalPages={orderPage.totalPages}
              hasNext={orderPage.hasNext}
              hasPrevious={orderPage.hasPrevious}
              onPageChange={changePage}
            />
          </>
        )}
      </section>
    </main>
  );
}

function RoleTab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      className={active ? "seller-status-filter active" : "seller-status-filter"}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

interface OrderRowProps {
  order: Order;
  role: OrderRole;
  isBusy: boolean;
  onCancel: () => void;
  onComplete: () => void;
  onMessage: () => void;
}

function OrderRow({
  order,
  role,
  isBusy,
  onCancel,
  onComplete,
  onMessage,
}: OrderRowProps) {
  const isOpen = order.status === "RESERVED";
  const myReason = role === "BUYER" ? "BUYER" : "SELLER";

  return (
    <article className="order-row">
      <div className="order-main">
        <span className={`order-status status-${order.status.toLowerCase()}`}>
          {STATUS_LABELS[order.status]}
        </span>

        <h2>{order.listingTitle}</h2>

        <p className="order-meta">
          Reserved {formatMarketplaceDate(order.createdAt)}
          {isOpen && ` · expires ${formatMarketplaceDate(order.expiresAt)}`}
          {order.status === "CANCELLED" && ` · ${describeCancel(order, myReason)}`}
          {order.status === "COMPLETED" &&
            ` · completed ${formatMarketplaceDate(order.updatedAt)}`}
        </p>

        {order.pickupNote && (
          <p className="order-note">“{order.pickupNote}”</p>
        )}
      </div>

      <strong className="seller-listing-price">
        {formatMarketplacePrice(order.price, order.currency)}
      </strong>

      <div className="seller-listing-actions">
        {role === "BUYER" ? (
          <button type="button" className="secondary" disabled={isBusy} onClick={onMessage}>
            Message seller
          </button>
        ) : (
          <Link className="seller-order-link" to="/messages">
            Messages
          </Link>
        )}

        {isOpen && role === "SELLER" && (
          <button type="button" disabled={isBusy} onClick={onComplete}>
            Mark picked up
          </button>
        )}

        {isOpen && (
          <button type="button" className="secondary" disabled={isBusy} onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </article>
  );
}

function describeCancel(order: Order, myReason: "BUYER" | "SELLER"): string {
  if (order.cancelReason === "TIMEOUT") {
    return "expired (not picked up in time)";
  }
  return order.cancelReason === myReason
    ? "cancelled by you"
    : "cancelled by the other party";
}

function describeOrderError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Unable to complete this action right now.";
  }

  switch (error.code) {
    case "ORDER_1002":
      return "This order was already completed or cancelled. The latest status has been loaded.";
    case "ORDER_1003":
      return "Only the seller can mark an order as picked up.";
    case "ORDER_1005":
      return "This listing is being processed by another request. Please retry.";
    default:
      return error.message;
  }
}
