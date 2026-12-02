import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { getConversations } from "../../api/chatApi";
import { useChat } from "../../realtime/ChatProvider";
import type { Conversation } from "../../types/chat";

const PREVIEW_LENGTH = 120;

/** Conversation inbox, kept fresh by live pushes and re-fetched after a reconnect. */
export function useConversations() {
  const { addListener } = useChat();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [reloadVersion, setReloadVersion] = useState(0);

  // Socket handlers need the current list without re-subscribing on every change.
  const conversationsRef = useRef(conversations);

  useLayoutEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);

  const reload = useCallback(() => {
    setReloadVersion((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);

    void getConversations(0, 50, controller.signal)
      .then((page) => {
        if (!controller.signal.aborted) {
          setConversations(page.items);
        }
      })
      .catch((loadError: unknown) => {
        if (!controller.signal.aborted) {
          setError(loadError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reloadVersion]);

  useEffect(
    () =>
      addListener({
        onMessage: (message) => {
          const known = conversationsRef.current.some(
            (item) => item.id === message.conversationId,
          );

          // A buyer just opened a new conversation with us.
          if (!known) {
            reload();
            return;
          }

          setConversations((current) =>
            // Move the conversation to the top with the new preview.
            current
              .map((item) =>
                item.id === message.conversationId
                  ? {
                      ...item,
                      lastMessageAt: message.createdAt,
                      lastMessagePreview: message.content.slice(
                        0,
                        PREVIEW_LENGTH,
                      ),
                    }
                  : item,
              )
              .sort(byLastActivity),
          );
        },
        onReconnect: reload,
      }),
    [addListener, reload],
  );

  return { conversations, isLoading, error, reload };
}

function byLastActivity(a: Conversation, b: Conversation): number {
  const at = new Date(a.lastMessageAt ?? a.createdAt).getTime();
  const bt = new Date(b.lastMessageAt ?? b.createdAt).getTime();

  return bt - at;
}
