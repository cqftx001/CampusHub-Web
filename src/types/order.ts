export type OrderStatus =
  | "RESERVED"
  | "CANCELLED"
  | "COMPLETED";

export type OrderRole = "BUYER" | "SELLER";

/** TIMEOUT = nobody completed the hand-off before expiresAt. */
export type CancelReason = "BUYER" | "SELLER" | "TIMEOUT";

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
  cancelReason: CancelReason | null;
  expiresAt: string;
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
