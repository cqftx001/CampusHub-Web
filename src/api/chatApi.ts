import { apiRequest } from "./apiClient";
import type {
  ChatMessage,
  ChatMessagePage,
  Conversation,
  ConversationPage,
  SendMessageRequest,
} from "../types/chat";

/** Idempotent: returns the existing conversation for (listing, buyer) if there is one. */
export async function openConversation(
  listingId: string,
): Promise<Conversation> {
  const response = await apiRequest<Conversation>(
    "/api/conversations",
    {
      method: "POST",
      body: JSON.stringify({ listingId }),
    },
  );

  return response.data;
}

export async function getConversations(
  page = 0,
  size = 50,
  signal?: AbortSignal,
): Promise<ConversationPage> {
  const query = new URLSearchParams({
    page: String(page),
    size: String(size),
  });

  const response = await apiRequest<ConversationPage>(
    `/api/conversations?${query.toString()}`,
    { method: "GET", signal },
  );

  return response.data;
}

export interface MessageCursor {
  /** Older than this message id (scroll up). */
  before?: string;
  /** Newer than this message id (catch up after a reconnect). */
  after?: string;
  size?: number;
}

export async function getMessages(
  conversationId: string,
  cursor: MessageCursor = {},
  signal?: AbortSignal,
): Promise<ChatMessagePage> {
  const query = new URLSearchParams({
    size: String(cursor.size ?? 30),
  });

  if (cursor.before) {
    query.set("before", cursor.before);
  }

  if (cursor.after) {
    query.set("after", cursor.after);
  }

  const response = await apiRequest<ChatMessagePage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages?${query.toString()}`,
    { method: "GET", signal },
  );

  return response.data;
}

/** REST fallback for sending; same service path and idempotency key as STOMP. */
export async function sendMessageRest(
  conversationId: string,
  request: SendMessageRequest,
): Promise<ChatMessage> {
  const response = await apiRequest<ChatMessage>(
    `/api/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify(request),
    },
  );

  return response.data;
}
