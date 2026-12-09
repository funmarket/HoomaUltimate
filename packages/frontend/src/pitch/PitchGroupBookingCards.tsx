import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { PitchGroupBookingCard, PitchShareTargetType } from "@hooma/contracts/pitch";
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
}: {
  readonly targetType: PitchShareTargetType;
  readonly targetId: string;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createPitchApi(transport), [transport]);
  const [cards, setCards] = useState<PitchGroupBookingCard[]>([]);

  useEffect(() => {
    let current = true;
    setCards([]);
    void api
      .listGroupBookingCards(targetType, targetId)
      .then((result) => {
        if (current) setCards(result.items ?? []);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [api, targetType, targetId]);

  if (!cards.length) return null;
  return (
    <div className="hooma-lane--content">
      <section className="panel pitch-group-cards" aria-label="Booked games">
        <h2>Booked games</h2>
        <ul>
          {cards.map((card) => (
            <li key={card.cardId}>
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
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
