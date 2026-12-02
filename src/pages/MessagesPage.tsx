import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useParams } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { AppHeader } from "../components/layout/AppHeader";
import type { ThreadMessage } from "../features/chat/messageReducer";
import { useConversationThread } from "../features/chat/useConversationThread";
import { useConversations } from "../features/chat/useConversations";
import { useChat } from "../realtime/ChatProvider";
import { ApiError } from "../types/api";
import type {
  ChatConnectionState,
  Conversation,
} from "../types/chat";
import "../styles/marketplace.css";
import "../styles/orders-chat.css";

const MAX_MESSAGE_LENGTH = 2000;
/** Auto-scroll on new messages only when the reader is already near the bottom. */
const STICK_TO_BOTTOM_PX = 120;

export function MessagesPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const { account } = useAuth();
  const { connectionState, unreadConversationIds, setActiveConversation } =
    useChat();
  const { conversations, isLoading, error, reload } = useConversations();

  useEffect(() => {
    setActiveConversation(conversationId ?? null);

    return () => setActiveConversation(null);
  }, [conversationId, setActiveConversation]);

  const active = conversations.find((item) => item.id === conversationId);

  return (
    <main className="market-shell">
      <AppHeader subtitle="Messages" />

      <section className={conversationId ? "chat-layout has-thread" : "chat-layout"}>
        <aside className="chat-sidebar">
          <div className="chat-sidebar-heading">
            <h1>Messages</h1>
            <ConnectionBadge state={connectionState} />
          </div>

          {error != null && (
            <div className="chat-inline-error">
              Could not load conversations.{" "}
              <button type="button" onClick={reload}>
                Retry
              </button>
            </div>
          )}

          {isLoading && <p className="chat-muted">Loading...</p>}

          {!isLoading && conversations.length === 0 && error == null && (
            <p className="chat-muted">
              No conversations yet. Open a listing and tap “Message seller”.
            </p>
          )}

          <ul className="conversation-list">
            {conversations.map((conversation) => (
              <li key={conversation.id}>
                <Link
                  to={`/messages/${conversation.id}`}
                  className={
                    conversation.id === conversationId
                      ? "conversation-item active"
                      : "conversation-item"
                  }
                >
                  <span className="conversation-title">
                    {conversation.listingTitle}
                    {unreadConversationIds.has(conversation.id) && (
                      <span className="unread-dot" aria-label="Unread" />
                    )}
                  </span>
                  <span className="conversation-role">
                    {roleLabel(conversation, account?.accountId)}
                  </span>
                  <span className="conversation-preview">
                    {conversation.lastMessagePreview ?? "No messages yet"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </aside>

        <section className="chat-thread">
          {conversationId ? (
            <ChatThread
              key={conversationId}
              conversationId={conversationId}
              conversation={active}
              myAccountId={account?.accountId}
            />
          ) : (
            <div className="chat-empty">Select a conversation</div>
          )}
        </section>
      </section>
    </main>
  );
}

function ChatThread({
  conversationId,
  conversation,
  myAccountId,
}: {
  conversationId: string;
  conversation: Conversation | undefined;
  myAccountId: string | undefined;
}) {
  const {
    messages,
    hasOlder,
    isLoading,
    isLoadingOlder,
    loadError,
    sendError,
    loadOlder,
    send,
    retry,
  } = useConversationThread(conversationId, myAccountId);

  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousRef = useRef({ count: 0, scrollHeight: 0, firstKey: "" });

  // Keep the viewport stable: stick to the bottom for new messages,
  // keep the reader's position when older messages are prepended.
  useLayoutEffect(() => {
    const element = scrollRef.current;

    if (!element) {
      return;
    }

    const previous = previousRef.current;
    const firstKey = messages[0]?.key ?? "";
    const prepended =
      previous.count > 0 && firstKey !== previous.firstKey;

    if (prepended) {
      element.scrollTop += element.scrollHeight - previous.scrollHeight;
    } else {
      const distanceFromBottom =
        previous.scrollHeight - element.scrollTop - element.clientHeight;
      const lastIsMine =
        messages[messages.length - 1]?.senderAccountId === myAccountId;

      if (
        previous.count === 0 ||
        lastIsMine ||
        distanceFromBottom < STICK_TO_BOTTOM_PX
      ) {
        element.scrollTop = element.scrollHeight;
      }
    }

    previousRef.current = {
      count: messages.length,
      scrollHeight: element.scrollHeight,
      firstKey,
    };
  }, [messages, myAccountId]);

  function submit(event?: FormEvent) {
    event?.preventDefault();

    if (!draft.trim()) {
      return;
    }

    send(draft);
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line; ignore Enter while composing (IME).
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      submit();
      event.preventDefault();
    }
  }

  return (
    <>
      <header className="chat-thread-header">
        <Link className="chat-back" to="/messages">
          ←
        </Link>
        <div>
          <strong>{conversation?.listingTitle ?? "Conversation"}</strong>
          {conversation && (
            <span>{roleLabel(conversation, myAccountId)}</span>
          )}
        </div>
        {conversation && (
          <Link
            className="chat-listing-link"
            to={`/marketplace/listings/${conversation.listingId}`}
          >
            View listing
          </Link>
        )}
      </header>

      <div className="chat-messages" ref={scrollRef}>
        {hasOlder && (
          <button
            type="button"
            className="chat-load-older"
            disabled={isLoadingOlder}
            onClick={() => void loadOlder()}
          >
            {isLoadingOlder ? "Loading..." : "Load earlier messages"}
          </button>
        )}

        {isLoading && <p className="chat-muted">Loading messages...</p>}

        {loadError != null && (
          <p className="chat-inline-error">
            {loadError instanceof ApiError && loadError.status === 404
              ? "This conversation does not exist."
              : "Could not load messages."}
          </p>
        )}

        {!isLoading && messages.length === 0 && loadError == null && (
          <p className="chat-muted">Say hi and arrange a pickup time.</p>
        )}

        {messages.map((message) => (
          <MessageBubble
            key={message.key}
            message={message}
            isMine={message.senderAccountId === myAccountId}
            onRetry={retry}
          />
        ))}
      </div>

      {sendError && <p className="chat-send-error">{sendError}</p>}

      <form className="chat-composer" onSubmit={submit}>
        <textarea
          rows={2}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Write a message"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button type="submit" disabled={!draft.trim()}>
          Send
        </button>
      </form>
    </>
  );
}

function MessageBubble({
  message,
  isMine,
  onRetry,
}: {
  message: ThreadMessage;
  isMine: boolean;
  onRetry: (clientMessageId: string) => void;
}) {
  return (
    <div className={isMine ? "chat-bubble-row mine" : "chat-bubble-row"}>
      <div className={`chat-bubble ${message.status}`}>
        <p>{message.content}</p>
        <span className="chat-bubble-meta">
          {message.status === "sending" && "Sending..."}
          {message.status === "sent" && formatTime(message.createdAt)}
          {message.status === "failed" && message.clientMessageId && (
            <>
              Not sent{message.error ? ` (${message.error})` : ""} ·{" "}
              <button
                type="button"
                onClick={() => onRetry(message.clientMessageId!)}
              >
                Retry
              </button>
            </>
          )}
        </span>
      </div>
    </div>
  );
}

function ConnectionBadge({ state }: { state: ChatConnectionState }) {
  const label: Record<ChatConnectionState, string> = {
    connected: "Live",
    connecting: "Connecting",
    reconnecting: "Reconnecting",
    disconnected: "Offline",
  };

  return (
    <span className={`connection-badge ${state}`} title="Real-time connection">
      {label[state]}
    </span>
  );
}

function roleLabel(
  conversation: Conversation,
  myAccountId: string | undefined,
): string {
  return conversation.buyerAccountId === myAccountId
    ? "You are buying"
    : "You are selling";
}

function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}
