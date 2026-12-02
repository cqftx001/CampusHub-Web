import { apiRequest } from "./apiClient";
import type {
  CreateOrderRequest,
  Order,
  OrderPage,
  OrderRole,
} from "../types/order";

export async function reserveListing(
  request: CreateOrderRequest,
): Promise<Order> {
  const response = await apiRequest<Order>("/api/orders", {
    method: "POST",
    body: JSON.stringify(request),
  });

  return response.data;
}

export async function getMyOrders(
  role: OrderRole,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<OrderPage> {
  const query = new URLSearchParams({
    role,
    page: String(page),
    size: String(size),
  });

  const response = await apiRequest<OrderPage>(
    `/api/orders?${query.toString()}`,
    { method: "GET", signal },
  );

  return response.data;
}

export async function cancelOrder(orderId: string): Promise<Order> {
  const response = await apiRequest<Order>(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: "POST" },
  );

  return response.data;
}

export async function completeOrder(orderId: string): Promise<Order> {
  const response = await apiRequest<Order>(
    `/api/orders/${encodeURIComponent(orderId)}/complete`,
    { method: "POST" },
  );

  return response.data;
}
