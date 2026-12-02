import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { openConversation } from "../../api/chatApi";
import { reserveListing } from "../../api/orderApi";
import { useAuth } from "../../auth/AuthContext";
import { ApiError } from "../../types/api";
import type { ListingDetail } from "../../types/marketplace";

const MAX_PICKUP_NOTE_LENGTH = 500;

interface ListingActionsProps {
  listing: ListingDetail;
  /** Called when the listing is no longer reservable (someone else got it). */
  onListingChanged: () => void;
}

/** Buyer actions on a listing: message the seller, or reserve it for pickup. */
export function ListingActions({
  listing,
  onListingChanged,
}: ListingActionsProps) {
  const { account } = useAuth();
  const navigate = useNavigate();

  const [isReserving, setIsReserving] = useState(false);
  const [pickupNote, setPickupNote] = useState("");
  const [busy, setBusy] = useState<"reserve" | "message" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (account?.accountId === listing.sellerAccountId) {
    return (
      <div className="listing-actions own-listing">
        <strong>This is your listing</strong>
        <p>
          Buyers can message you or reserve it. Manage it from{" "}
          <Link to="/marketplace/mine">My listings</Link>.
        </p>
      </div>
    );
  }

  async function messageSeller() {
    setBusy("message");
    setError(null);

    try {
      const conversation = await openConversation(listing.id);
      navigate(`/messages/${conversation.id}`);
    } catch (requestError: unknown) {
      setError(describeError(requestError));
      setBusy(null);
    }
  }

  async function reserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("reserve");
    setError(null);

    try {
      const note = pickupNote.trim();

      await reserveListing({
        listingId: listing.id,
        pickupNote: note || undefined,
      });

      navigate("/orders?role=BUYER", {
        state: { reservedTitle: listing.title },
      });
    } catch (requestError: unknown) {
      setError(describeError(requestError));
      setBusy(null);

      if (
        requestError instanceof ApiError &&
        requestError.code === "ORDER_1004"
      ) {
        onListingChanged();
      }
    }
  }

  return (
    <div className="listing-actions">
      {!isReserving ? (
        <div className="listing-action-buttons">
          <button
            type="button"
            className="primary"
            disabled={busy != null}
            onClick={() => setIsReserving(true)}
          >
            Reserve for pickup
          </button>

          <button
            type="button"
            className="secondary"
            disabled={busy != null}
            onClick={() => void messageSeller()}
          >
            {busy === "message" ? "Opening chat..." : "Message seller"}
          </button>
        </div>
      ) : (
        <form className="reserve-form" onSubmit={(e) => void reserve(e)}>
          <label htmlFor="pickup-note">
            Pickup note <span>(optional)</span>
          </label>

          <textarea
            id="pickup-note"
            rows={3}
            maxLength={MAX_PICKUP_NOTE_LENGTH}
            placeholder="e.g. Can meet at the library after 4 pm"
            value={pickupNote}
            onChange={(event) => setPickupNote(event.target.value)}
          />

          <p className="reserve-hint">
            Reserving holds the item for you. Pay and pick it up in person;
            the seller marks the order complete after the hand-off.
          </p>

          <div className="listing-action-buttons">
            <button
              type="submit"
              className="primary"
              disabled={busy != null}
            >
              {busy === "reserve" ? "Reserving..." : "Confirm reservation"}
            </button>

            <button
              type="button"
              className="secondary"
              disabled={busy != null}
              onClick={() => {
                setIsReserving(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="listing-action-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

function describeError(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Something went wrong. Please try again.";
  }

  switch (error.code) {
    case "ORDER_1004":
      return "Someone else just reserved this item.";
    case "ORDER_1005":
      return "This item is being reserved by someone else right now. Please try again in a moment.";
    case "MESSAGING_1003":
      return "This listing is no longer open for new conversations.";
    default:
      return error.message;
  }
}
