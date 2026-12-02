import { useState } from "react";
import { Link } from "react-router";
import { openConversation, sendMessageRest } from "../../api/chatApi";
import { reserveListing } from "../../api/orderApi";
import { formatMarketplacePrice } from "../../features/marketplace/marketplaceFormatters";
import { ApiError } from "../../types/api";
import type { PendingAction } from "../../types/assistant";

type CardState =
  | { kind: "waiting" }
  | { kind: "busy" }
  | { kind: "done"; link: string; linkLabel: string }
  | { kind: "dismissed" }
  | { kind: "error"; message: string };

/**
 * Human-in-the-loop: the assistant only proposes. Clicking Confirm calls the
 * same REST endpoints as the normal "Reserve" / "Message seller" buttons, so
 * every server-side check still applies.
 */
export function PendingActionCard({ action }: { action: PendingAction }) {
  const [state, setState] = useState<CardState>({ kind: "waiting" });
  const isOrder = action.type === "PLACE_ORDER";

  async function confirm() {
    setState({ kind: "busy" });

    try {
      if (isOrder) {
        await reserveListing({
          listingId: action.listingId,
          pickupNote: action.text ?? undefined,
        });
        setState({ kind: "done", link: "/orders", linkLabel: "View my orders" });
      } else {
        const conversation = await openConversation(action.listingId);
        await sendMessageRest(conversation.id, {
          content: action.text ?? "",
          clientMessageId: crypto.randomUUID(),
        });
        setState({
          kind: "done",
          link: `/messages/${conversation.id}`,
          linkLabel: "Open conversation",
        });
      }
    } catch (error) {
      setState({
        kind: "error",
        message:
          error instanceof ApiError ? error.message : "Something went wrong.",
      });
    }
  }

  if (state.kind === "dismissed") {
    return <div className="assistant-action dismissed">Cancelled.</div>;
  }

  return (
    <div className="assistant-action">
      <p className="assistant-action-kicker">
        {isOrder ? "Reserve this item?" : "Send this message to the seller?"}
      </p>

      <Link
        className="assistant-action-title"
        to={`/marketplace/listings/${action.listingId}`}
      >
        {action.listingTitle} ·{" "}
        {formatMarketplacePrice(action.price, action.currency)}
      </Link>

      {action.text && (
        <blockquote className="assistant-action-text">
          {isOrder ? `Pickup note: ${action.text}` : action.text}
        </blockquote>
      )}

      {state.kind === "done" ? (
        <p className="assistant-action-done">
          {isOrder ? "Reserved." : "Sent."}{" "}
          <Link to={state.link}>{state.linkLabel}</Link>
        </p>
      ) : (
        <div className="assistant-action-buttons">
          <button
            type="button"
            className="primary"
            disabled={state.kind === "busy"}
            onClick={() => void confirm()}
          >
            {state.kind === "busy" ? "Working..." : "Confirm"}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={state.kind === "busy"}
            onClick={() => setState({ kind: "dismissed" })}
          >
            Cancel
          </button>
        </div>
      )}

      {state.kind === "error" && (
        <p className="assistant-action-error">{state.message}</p>
      )}
    </div>
  );
}
