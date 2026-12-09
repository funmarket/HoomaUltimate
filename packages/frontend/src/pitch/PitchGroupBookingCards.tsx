import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type {
  PitchGroupBookingCard,
  PitchProposalRsvpStatus,
  PitchShareTargetType,
} from "@hooma/contracts/pitch";
import { useHoomaFrontend } from "../context";
import { createPitchApi } from "./api";

const STATE_LABEL: Record<PitchGroupBookingCard["state"], string> = {
  AWAITING_CONFIRMATION: "Waiting for the venue",
  CONFIRMED: "Confirmed",
  CANCELLED: "Cancelled",
  COMPLETED: "Played",
};

function when(card: PitchGroupBookingCard): string {
  const options = { timeZone: card.timeZone ?? "UTC" } as const;
  const start = new Date(card.startsAt);
  const end = new Date(card.endsAt);
  return `${start.toLocaleDateString(undefined, { ...options, dateStyle: "full" })}, ${start.toLocaleTimeString(undefined, { ...options, timeStyle: "short" })}–${end.toLocaleTimeString(undefined, { ...options, timeStyle: "short" })}`;
}

/**
 * Reservations a member shared with this group. Renders nothing for non-members, on a failed read
 * and when there is nothing to show, so a group page is unchanged until someone shares a game.
 */
export function PitchGroupBookingCards({
  targetType,
  targetId,
  onPromoted,
}: {
  readonly targetType: PitchShareTargetType;
  readonly targetId: string;
  /** Called after a Founder adds a proposal to the Calendar, so the Calendar can refresh. */
  readonly onPromoted?: () => void;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [cards, setCards] = useState<PitchGroupBookingCard[]>([]);
  const [canPin, setCanPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let current = true;
    void api
      .listGroupBookingCards(targetType, targetId)
      .then((result) => {
        if (!current) return;
        setCards(result.items ?? []);
        setCanPin(result.canPin === true);
      })
      .catch(() => {
        if (current) setCards([]);
      });
    return () => {
      current = false;
    };
  }, [api, targetType, targetId, reload]);

  async function answer(card: PitchGroupBookingCard, status: PitchProposalRsvpStatus) {
    setPinError(null);
    try {
      await api.answerProposal(targetId, card.cardId, status);
      setReload((value) => value + 1);
    } catch (reason) {
      setPinError(reason instanceof Error ? reason.message : "Could not save your answer");
    }
  }

  async function promote(card: PitchGroupBookingCard) {
    setPinError(null);
    try {
      await api.promoteProposal(targetId, card.cardId);
      setReload((value) => value + 1);
      onPromoted?.();
    } catch (reason) {
      setPinError(reason instanceof Error ? reason.message : "Could not add it to the Calendar");
    }
  }

  async function togglePin(card: PitchGroupBookingCard) {
    setPinError(null);
    try {
      if (card.pinned) await api.unpinGroupBookingCard(targetType, targetId, card.cardId);
      else await api.pinGroupBookingCard(targetType, targetId, card.cardId);
      setReload((value) => value + 1);
    } catch (reason) {
      setPinError(reason instanceof Error ? reason.message : "Could not update the pin");
    }
  }

  if (!cards.length) return null;
  return (
    <div className="hooma-lane--content">
      <section className="panel pitch-group-cards" aria-label="Booked games">
        <h2>Booked games</h2>
        {pinError ? <p role="alert">{pinError}</p> : null}
        <ul>
          {cards.map((card) => (
            <li key={card.cardId}>
              {card.pinned ? <p className="pitch-group-cards__pin">Pinned</p> : null}
              <p>
                <strong>
                  We booked {card.placeName} · {card.fieldName}
                </strong>
              </p>
              <p>{when(card)}</p>
              <p>
                {STATE_LABEL[card.state]} · {card.format.replaceAll("_", " ").toLowerCase()} ·
                shared by {card.sharedBy.displayName || card.sharedBy.username}
              </p>
              {card.playEventId ? (
                <Link
                  className="pitch-action pitch-action--active"
                  to={`/events/${card.playEventId}`}
                >
                  Join the game
                </Link>
              ) : (
                <Link className="pitch-action" to={`/pitch/${card.placeId}`}>
                  View venue
                </Link>
              )}
              {card.proposal ? (
                card.proposal.promotedEntryId ? (
                  <p>On the Calendar below. Answer there.</p>
                ) : (
                  <div className="pitch-group-cards__proposal">
                    <p>
                      Going {card.proposal.counts.going} · Maybe {card.proposal.counts.maybe} · Not
                      going {card.proposal.counts.notGoing}
                    </p>
                    <div role="group" aria-label="Your answer">
                      {(["GOING", "MAYBE", "NOT_GOING"] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          className="pitch-action"
                          aria-pressed={card.proposal?.myStatus === status}
                          onClick={() => void answer(card, status)}
                        >
                          {status === "GOING"
                            ? "Going"
                            : status === "MAYBE"
                              ? "Maybe"
                              : "Not going"}
                        </button>
                      ))}
                    </div>
                    {card.proposal.canPromote ? (
                      <button
                        type="button"
                        className="pitch-action pitch-action--active"
                        onClick={() => void promote(card)}
                      >
                        Add to Calendar
                      </button>
                    ) : null}
                  </div>
                )
              ) : null}
              {canPin ? (
                <button type="button" className="pitch-action" onClick={() => void togglePin(card)}>
                  {card.pinned ? "Unpin" : "Pin to top"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
