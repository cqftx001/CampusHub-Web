export type PendingActionType = "PLACE_ORDER" | "SEND_MESSAGE";

/**
 * Something the assistant wants to do but is not allowed to do by itself.
 * The user confirms it, and the browser calls the normal REST API.
 */
export interface PendingAction {
  type: PendingActionType;
  listingId: string;
  listingTitle: string;
  price: number;
  currency: string;
  /** Pickup note (order) or message body (message). */
  text: string | null;
}

export interface AssistantReply {
  reply: string;
  actions: PendingAction[];
}

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}
