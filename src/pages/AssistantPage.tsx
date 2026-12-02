import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  clearAssistantHistory,
  getAssistantHistory,
  sendAssistantMessage,
} from "../api/assistantApi";
import { PendingActionCard } from "../components/assistant/PendingActionCard";
import { AppHeader } from "../components/layout/AppHeader";
import { ApiError } from "../types/api";
import type { PendingAction } from "../types/assistant";
import "../styles/marketplace.css";
import "../styles/assistant.css";

interface ChatLine {
  id: number;
  role: "user" | "assistant";
  content: string;
  actions: PendingAction[];
}

const EXAMPLES = [
  "Find me a desk lamp under $20",
  "What did I order recently?",
  "Ask the seller of the IKEA desk if it's still available",
];

let nextLineId = 0;

function line(
  role: ChatLine["role"],
  content: string,
  actions: PendingAction[] = [],
): ChatLine {
  nextLineId += 1;
  return { id: nextLineId, role, content, actions };
}

export function AssistantPage() {
  const [lines, setLines] = useState<ChatLine[]>([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Load the last few messages saved on the server (Redis).
  useEffect(() => {
    const controller = new AbortController();

    void getAssistantHistory(controller.signal)
      .then((history) => {
        if (!controller.signal.aborted) {
          setLines(history.map((item) => line(item.role, item.content)));
        }
      })
      .catch(() => {
        // History is a nice-to-have; an empty chat is fine.
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [lines, isSending]);

  async function send(text: string) {
    const message = text.trim();
    if (!message || isSending) {
      return;
    }

    setInput("");
    setError(null);
    setLines((current) => [...current, line("user", message)]);
    setIsSending(true);

    try {
      const reply = await sendAssistantMessage(message);
      setLines((current) => [
        ...current,
        line("assistant", reply.reply, reply.actions),
      ]);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "The assistant could not answer. Please try again.",
      );
    } finally {
      setIsSending(false);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void send(input);
  }

  async function startOver() {
    await clearAssistantHistory().catch(() => undefined);
    setLines([]);
    setError(null);
  }

  return (
    <main className="market-shell">
      <AppHeader subtitle="Assistant" />

      <section className="assistant-content">
        <div className="assistant-heading">
          <div>
            <p className="section-kicker">ASSISTANT</p>
            <h1>Shopping assistant</h1>
            <p>
              Ask in plain words. It can search listings and check your orders.
              It never buys or sends anything on its own: you confirm first.
            </p>
          </div>

          {lines.length > 0 && (
            <button
              type="button"
              className="assistant-reset"
              onClick={() => void startOver()}
            >
              New chat
            </button>
          )}
        </div>

        <div className="assistant-chat">
          {lines.length === 0 && (
            <div className="assistant-examples">
              {EXAMPLES.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => void send(example)}
                >
                  {example}
                </button>
              ))}
            </div>
          )}

          {lines.map((item) => (
            <div key={item.id} className={`assistant-line ${item.role}`}>
              <div className="assistant-bubble">{item.content}</div>

              {item.actions.map((action) => (
                <PendingActionCard
                  key={`${action.type}-${action.listingId}`}
                  action={action}
                />
              ))}
            </div>
          ))}

          {isSending && (
            <div className="assistant-line assistant">
              <div className="assistant-bubble typing">Thinking...</div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {error && <div className="assistant-error">{error}</div>}

        <form className="assistant-form" onSubmit={handleSubmit}>
          <input
            value={input}
            maxLength={1000}
            placeholder="e.g. a mini fridge under $60 near north campus"
            onChange={(event) => setInput(event.target.value)}
            disabled={isSending}
          />
          <button type="submit" disabled={isSending || !input.trim()}>
            Send
          </button>
        </form>
      </section>
    </main>
  );
}
