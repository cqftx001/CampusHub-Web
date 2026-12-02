import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  getMessages,
  sendMessageRest,
} from "../../api/chatApi";
import { useChat } from "../../realtime/ChatProvider";
import { ApiError } from "../../types/api";
import {
  initialThreadState,
  syncCursorId,
  oldestConfirmedId,
  threadReducer,
  type ThreadState,
} from "./messageReducer";

const PAGE_SIZE = 30;
/** If the server has not echoed a STOMP send by then, show it as failed (retry is idempotent). */
const ACK_TIMEOUT_MS = 8_000;
/** Upper bound on catch-up pages after a reconnect, so a bad cursor cannot loop forever. */
const MAX_CATCH_UP_PAGES = 20;

export function useConversationThread(
  conversationId: string | undefined,
  myAccountId: string | undefined,
) {
  const { addListener, sendViaSocket } = useChat();
  const [state, dispatch] = useReducer(
    threadReducer,
    initialThreadState,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Handlers registered on the socket read the latest state through a ref.
  const stateRef = useRef<ThreadState>(state);

  useLayoutEffect(() => {
    stateRef.current = state;
  }, [state]);

  const ackTimers = useRef(new Map<string, number>());

  const clearAckTimer = useCallback((clientMessageId: string) => {
    const timer = ackTimers.current.get(clientMessageId);

    if (timer != null) {
      window.clearTimeout(timer);
      ackTimers.current.delete(clientMessageId);
    }
  }, []);

  // Initial page: newest PAGE_SIZE messages.
  useEffect(() => {
    dispatch({ type: "reset" });
    setLoadError(null);
    setSendError(null);

    if (!conversationId) {
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    void getMessages(conversationId, { size: PAGE_SIZE }, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          dispatch({
            type: "merge",
            messages: page.items,
            hasOlder: page.hasMore,
            advancesCursor: true,
          });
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

    const timers = ackTimers.current;

    return () => {
      controller.abort();
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, [conversationId]);

  /**
   * Catch up after a reconnect: page forward from the sync cursor (keyset
   * cursor `after`) until the server says there is nothing more.
   */
  const catchUp = useCallback(async () => {
    if (!conversationId) {
      return;
    }

    let cursor = syncCursorId(stateRef.current);

    for (let i = 0; i < MAX_CATCH_UP_PAGES; i += 1) {
      const page = await getMessages(conversationId, {
        after: cursor ?? undefined,
        size: 100,
      });

      dispatch({
        type: "merge",
        messages: page.items,
        advancesCursor: true,
      });

      if (!page.hasMore || page.items.length === 0 || !cursor) {
        // Without a cursor the request returned the latest page: done.
        return;
      }

      cursor = page.items[page.items.length - 1].id;
    }
  }, [conversationId]);

  // Live pushes, server-side send errors, and reconnect catch-up.
  useEffect(() => {
    if (!conversationId) {
      return;
    }

    return addListener({
      onMessage: (message) => {
        if (message.conversationId !== conversationId) {
          return;
        }

        if (message.clientMessageId) {
          clearAckTimer(message.clientMessageId);
        }

        dispatch({
          type: "merge",
          messages: [message],
          advancesCursor: true,
        });
      },
      onError: (error) => {
        // StompError does not say which SEND failed. Failing every in-flight
        // message is safe because a retry reuses the clientMessageId: if one
        // was actually saved, the server returns the original instead of a copy.
        ackTimers.current.forEach((timer) => window.clearTimeout(timer));
        ackTimers.current.clear();
        dispatch({ type: "markFailed", error: error.message });
        setSendError(error.message);
      },
      onReconnect: () => {
        void catchUp().catch(() => {
          // The next reconnect or a page reload will try again.
        });
      },
    });
  }, [addListener, catchUp, clearAckTimer, conversationId]);

  const loadOlder = useCallback(async () => {
    const before = oldestConfirmedId(stateRef.current);

    if (!conversationId || !before || isLoadingOlder) {
      return;
    }

    setIsLoadingOlder(true);

    try {
      const page = await getMessages(conversationId, {
        before,
        size: PAGE_SIZE,
      });

      dispatch({
        type: "merge",
        messages: page.items,
        hasOlder: page.hasMore,
      });
    } catch (error: unknown) {
      setLoadError(error);
    } finally {
      setIsLoadingOlder(false);
    }
  }, [conversationId, isLoadingOlder]);

  const sendOverRest = useCallback(
    async (clientMessageId: string, content: string) => {
      if (!conversationId) {
        return;
      }

      try {
        const saved = await sendMessageRest(conversationId, {
          content,
          clientMessageId,
        });

        dispatch({ type: "merge", messages: [saved] });
      } catch (error: unknown) {
        const message =
          error instanceof ApiError
            ? error.message
            : "Message could not be sent.";

        dispatch({
          type: "markFailed",
          clientMessageId,
          error: message,
        });
      }
    },
    [conversationId],
  );

  const send = useCallback(
    (rawContent: string) => {
      const content = rawContent.trim();

      if (!conversationId || !myAccountId || !content) {
        return;
      }

      const clientMessageId = crypto.randomUUID();
      setSendError(null);

      // Optimistic: render immediately, reconcile when the echo arrives.
      dispatch({
        type: "addPending",
        clientMessageId,
        senderAccountId: myAccountId,
        content,
      });

      const request = { content, clientMessageId };

      if (sendViaSocket(conversationId, request)) {
        const timer = window.setTimeout(() => {
          ackTimers.current.delete(clientMessageId);
          dispatch({
            type: "markFailed",
            clientMessageId,
            error: "No confirmation from the server.",
          });
        }, ACK_TIMEOUT_MS);

        ackTimers.current.set(clientMessageId, timer);
      } else {
        // Socket down: the REST endpoint runs the same service and still
        // fans out to the other participant.
        void sendOverRest(clientMessageId, content);
      }
    },
    [conversationId, myAccountId, sendOverRest, sendViaSocket],
  );

  /** Retry over REST with the same idempotency key, so it can never duplicate. */
  const retry = useCallback(
    (clientMessageId: string) => {
      const message = stateRef.current.pending.find(
        (item) => item.clientMessageId === clientMessageId,
      );

      if (!message) {
        return;
      }

      dispatch({ type: "markSending", clientMessageId });
      void sendOverRest(clientMessageId, message.content);
    },
    [sendOverRest],
  );

  return {
    messages: [...state.confirmed, ...state.pending],
    hasOlder: state.hasOlder,
    isLoading,
    isLoadingOlder,
    loadError,
    sendError,
    loadOlder,
    send,
    retry,
  };
}
