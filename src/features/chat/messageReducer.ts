import type { ChatMessage } from "../../types/chat";

export type DeliveryStatus = "sent" | "sending" | "failed";

/** A message as rendered: confirmed by the server, or still local (optimistic). */
export interface ThreadMessage {
  /** Server id when confirmed, otherwise `local:<clientMessageId>`. */
  key: string;
  id: string | null;
  clientMessageId: string | null;
  senderAccountId: string;
  content: string;
  createdAt: string;
  status: DeliveryStatus;
  error?: string;
}

export interface ThreadState {
  /** Confirmed messages, oldest → newest, unique by id. */
  confirmed: ThreadMessage[];
  /** Optimistic messages not yet echoed back by the server, in send order. */
  pending: ThreadMessage[];
  hasOlder: boolean;
  /**
   * Newest message id we know we have *everything* up to: advanced only by
   * the initial page, catch-up pages, and live pushes. A REST send response
   * does not advance it, because while the socket was down the other side may
   * have sent messages that are older than ours and that we never received.
   */
  syncCursor: ThreadMessage | null;
}

export type ThreadAction =
  | { type: "reset" }
  | {
      type: "merge";
      messages: ChatMessage[];
      /** Set when the batch came from an initial/older-page fetch. */
      hasOlder?: boolean;
      /** True when the batch is contiguous with what we have (see syncCursor). */
      advancesCursor?: boolean;
    }
  | {
      type: "addPending";
      clientMessageId: string;
      senderAccountId: string;
      content: string;
    }
  | {
      type: "markFailed";
      /** Omit to fail every in-flight message (server error not tied to one message). */
      clientMessageId?: string;
      error: string;
    }
  | { type: "markSending"; clientMessageId: string };

export const initialThreadState: ThreadState = {
  confirmed: [],
  pending: [],
  hasOlder: false,
  syncCursor: null,
};

export function threadReducer(
  state: ThreadState,
  action: ThreadAction,
): ThreadState {
  switch (action.type) {
    case "reset":
      return initialThreadState;

    case "merge":
      return mergeConfirmed(
        state,
        action.messages,
        action.hasOlder,
        action.advancesCursor ?? false,
      );

    case "addPending":
      return {
        ...state,
        pending: [
          ...state.pending,
          {
            key: `local:${action.clientMessageId}`,
            id: null,
            clientMessageId: action.clientMessageId,
            senderAccountId: action.senderAccountId,
            content: action.content,
            createdAt: new Date().toISOString(),
            status: "sending",
          },
        ],
      };

    case "markFailed":
      return {
        ...state,
        pending: state.pending.map((message) =>
          message.status === "sending" &&
          (action.clientMessageId == null ||
            message.clientMessageId === action.clientMessageId)
            ? { ...message, status: "failed", error: action.error }
            : message,
        ),
      };

    case "markSending":
      return {
        ...state,
        pending: state.pending.map((message) =>
          message.clientMessageId === action.clientMessageId
            ? { ...message, status: "sending", error: undefined }
            : message,
        ),
      };
  }
}

/**
 * The same message can arrive several times: REST history, the WebSocket push,
 * the REST send response, and a catch-up fetch after reconnect. Dedupe by the
 * server id, and drop the optimistic copy whose clientMessageId was echoed.
 */
function mergeConfirmed(
  state: ThreadState,
  incoming: ChatMessage[],
  hasOlder: boolean | undefined,
  advancesCursor: boolean,
): ThreadState {
  const byId = new Map(
    state.confirmed.map((message) => [message.key, message]),
  );

  for (const message of incoming) {
    byId.set(message.id, toThreadMessage(message));
  }

  const echoed = new Set(
    incoming
      .map((message) => message.clientMessageId)
      .filter((id): id is string => id != null),
  );

  return {
    confirmed: [...byId.values()].sort(compareMessages),
    pending: state.pending.filter(
      (message) =>
        message.clientMessageId == null ||
        !echoed.has(message.clientMessageId),
    ),
    hasOlder: hasOlder ?? state.hasOlder,
    syncCursor: advancesCursor
      ? newest(state.syncCursor, incoming.map(toThreadMessage))
      : state.syncCursor,
  };
}

function newest(
  current: ThreadMessage | null,
  candidates: ThreadMessage[],
): ThreadMessage | null {
  return candidates.reduce<ThreadMessage | null>(
    (best, message) =>
      best == null || compareMessages(message, best) > 0 ? message : best,
    current,
  );
}

/** Matches the server's (created_at, id) keyset order. */
function compareMessages(a: ThreadMessage, b: ThreadMessage): number {
  const byTime =
    new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

  if (byTime !== 0) {
    return byTime;
  }

  return (a.id ?? "").localeCompare(b.id ?? "");
}

function toThreadMessage(message: ChatMessage): ThreadMessage {
  return {
    key: message.id,
    id: message.id,
    clientMessageId: message.clientMessageId,
    senderAccountId: message.senderAccountId,
    content: message.content,
    createdAt: message.createdAt,
    status: "sent",
  };
}

export function oldestConfirmedId(state: ThreadState): string | null {
  return state.confirmed[0]?.id ?? null;
}

/** Cursor for reconnect catch-up. Not simply the newest message: see syncCursor. */
export function syncCursorId(state: ThreadState): string | null {
  return state.syncCursor?.id ?? null;
}
