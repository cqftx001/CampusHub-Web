export type OrderStatus =
  | "RESERVED"
  | "CANCELLED"
  | "COMPLETED";

export type OrderRole = "BUYER" | "SELLER";

export interface Order {
  id: string;
  listingId: string;
  buyerAccountId: string;
  sellerAccountId: string;
  listingTitle: string;
  price: number;
  currency: string;
  status: OrderStatus;
  pickupNote: string | null;
  cancelledByAccountId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface OrderPage {
  items: Order[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface CreateOrderRequest {
  listingId: string;
  pickupNote?: string;
}
