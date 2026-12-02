export interface Conversation {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerAccountId: string;
  sellerAccountId: string;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  createdAt: string;
}

export interface ConversationPage {
  items: Conversation[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
}

/**
 * Same shape for REST history and the WebSocket push,
 * so the client can merge both sources and dedupe by id.
 */
export interface ChatMessage {
  id: string;
  conversationId: string;
  senderAccountId: string;
  content: string;
  clientMessageId: string | null;
  createdAt: string;
}

export interface ChatMessagePage {
  /** Always oldest → newest. */
  items: ChatMessage[];
  hasMore: boolean;
}

export interface SendMessageRequest {
  content: string;
  /** Idempotency key: resending with the same key returns the original message. */
  clientMessageId: string;
}

/** Error pushed to /user/queue/errors when a STOMP SEND fails. */
export interface StompError {
  code: string;
  message: string;
}

export type ChatConnectionState =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";
