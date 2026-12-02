import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "../auth/AuthContext";
import type {
  ChatConnectionState,
  SendMessageRequest,
} from "../types/chat";
import {
  ChatSocket,
  type ChatSocketListener,
} from "./chatSocket";

interface ChatContextValue {
  connectionState: ChatConnectionState;
  /** Conversations that received a message from the other side while not open. */
  unreadConversationIds: ReadonlySet<string>;
  addListener: (listener: ChatSocketListener) => () => void;
  sendViaSocket: (
    conversationId: string,
    request: SendMessageRequest,
  ) => boolean;
  /** The conversation currently on screen; its messages are never counted as unread. */
  setActiveConversation: (conversationId: string | null) => void;
}

const ChatContext = createContext<ChatContextValue | undefined>(
  undefined,
);

/**
 * Owns the single chat socket for the signed-in user.
 * Lives above the router so the connection survives page navigation,
 * and is torn down on logout / auth expiry.
 */
export function ChatProvider({
  children,
}: {
  children: ReactNode;
}) {
  const { account } = useAuth();
  const accountId = account?.accountId ?? null;

  const [socket, setSocket] = useState<ChatSocket | null>(null);
  const [connectionState, setConnectionState] =
    useState<ChatConnectionState>("disconnected");
  const [unreadConversationIds, setUnread] = useState<
    ReadonlySet<string>
  >(() => new Set());

  const activeConversationRef = useRef<string | null>(null);

  useEffect(() => {
    if (!accountId) {
      return;
    }

    const chatSocket = new ChatSocket();

    const removeListener = chatSocket.addListener({
      onStateChange: setConnectionState,
      onMessage: (message) => {
        if (
          message.senderAccountId !== accountId &&
          message.conversationId !==
            activeConversationRef.current
        ) {
          setUnread((current) =>
            new Set(current).add(message.conversationId),
          );
        }
      },
    });

    chatSocket.start();
    setSocket(chatSocket);

    return () => {
      removeListener();
      void chatSocket.stop();
      setSocket(null);
      setConnectionState("disconnected");
      setUnread(new Set());
    };
  }, [accountId]);

  const addListener = useCallback(
    (listener: ChatSocketListener) =>
      socket ? socket.addListener(listener) : () => {},
    [socket],
  );

  const sendViaSocket = useCallback(
    (conversationId: string, request: SendMessageRequest) =>
      socket?.send(conversationId, request) ?? false,
    [socket],
  );

  const setActiveConversation = useCallback(
    (conversationId: string | null) => {
      activeConversationRef.current = conversationId;

      if (conversationId) {
        setUnread((current) => {
          if (!current.has(conversationId)) {
            return current;
          }

          const next = new Set(current);
          next.delete(conversationId);
          return next;
        });
      }
    },
    [],
  );

  const value = useMemo<ChatContextValue>(
    () => ({
      connectionState,
      unreadConversationIds,
      addListener,
      sendViaSocket,
      setActiveConversation,
    }),
    [
      connectionState,
      unreadConversationIds,
      addListener,
      sendViaSocket,
      setActiveConversation,
    ],
  );

  return (
    <ChatContext.Provider value={value}>
      {children}
    </ChatContext.Provider>
  );
}

export function useChat(): ChatContextValue {
  const context = useContext(ChatContext);

  if (!context) {
    throw new Error("useChat must be used inside ChatProvider");
  }

  return context;
}
