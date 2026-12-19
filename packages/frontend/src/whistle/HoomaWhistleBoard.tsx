import type { WhistleDraft } from "@hooma/contracts/whistle";
import { useCallback } from "react";
import { useHoomaFrontend } from "../context";
import { listEventWhistles, sendEventWhistle } from "./event-api";
import { WhistleComposer } from "./WhistleComposer";
import { useWhistleConversation } from "./useWhistleConversation";
import { WhistleRoom } from "./WhistleRoom";
import { WhistleClose, WhistleDisclosure } from "./WhistleDisclosure";
import { useIdentityScope } from "../identity-scope";
import { useHoomaTranslation } from "@hooma/ui/i18n";

type BoardContext =
  | "COMMUNITY"
  | "EVENT"
  | "ATHLETES"
  | "TEAM"
  | "RIDE"
  | "RIDE_PARTICIPATION"
  | "RIDE_REQUEST_RESPONSE";

type WhistleBoardProps = {
  readonly contextType: BoardContext;
  readonly contextId: string;
  readonly eyebrow: string;
  readonly emptyTitle: string;
  readonly emptyText: string;
  readonly canCompose?: boolean;
};

function resetLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "Local midnight"
    : new Intl.DateTimeFormat(undefined, {
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(date);
}

function WhistleBoard(props: WhistleBoardProps) {
  const account = useIdentityScope();
  const { language } = useHoomaTranslation();
  const title = language === "ar" ? "لوحة الويسل" : "Whistle Board";
  return (
    <WhistleDisclosure
      key={JSON.stringify([account, props.contextType, props.contextId])}
      label={title}
    >
      {({ id, close }) => <WhistleBoardContent {...props} id={id} onClose={close} title={title} />}
    </WhistleDisclosure>
  );
}

function WhistleBoardContent({
  contextType,
  contextId,
  eyebrow,
  emptyTitle,
  emptyText,
  canCompose = true,
  id,
  title,
  onClose,
}: WhistleBoardProps & { id: string; title: string; onClose: () => void }) {
  const { api, transport } = useHoomaFrontend();
  const fetchPage = useCallback(
    (cursor?: string) =>
      contextType === "COMMUNITY"
        ? api.whistles.community(contextId, cursor)
        : contextType === "ATHLETES"
          ? api.whistles.athletes(contextId, cursor)
          : contextType === "TEAM"
            ? api.whistles.team(contextId, cursor)
            : contextType === "RIDE"
              ? cursor
                ? api.whistles.ride(contextId, cursor)
                : api.whistles.ride(contextId)
              : contextType === "RIDE_PARTICIPATION"
                ? api.whistles.rideParticipation(contextId, cursor)
                : contextType === "RIDE_REQUEST_RESPONSE"
                  ? api.whistles.rideRequestResponse(contextId, cursor)
                  : listEventWhistles(transport, contextId, cursor),
    [api, contextId, contextType, transport],
  );

  const send = useCallback(
    (body: WhistleDraft) => {
      if (contextType === "COMMUNITY") return api.whistles.sendToCommunity(contextId, body);
      if (contextType === "ATHLETES") return api.whistles.sendToAthletes(contextId, body);
      if (contextType === "TEAM") return api.whistles.sendToTeam(contextId, body);
      if (contextType === "RIDE") return api.whistles.sendToRide(contextId, body);
      if (contextType === "RIDE_PARTICIPATION")
        return api.whistles.sendToRideParticipation(contextId, body);
      if (contextType === "RIDE_REQUEST_RESPONSE")
        return api.whistles.sendToRideRequestResponse(contextId, body);
      return sendEventWhistle(transport, contextId, body);
    },
    [api, contextId, contextType, transport],
  );

  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    sending,
    authorized,
    error,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  } = useWhistleConversation({
    list: fetchPage,
    send,
    canCompose,
    initiallyAuthorized: false,
    poll: true,
  });

  return (
    <article
      id={id}
      aria-label={title}
      className={`panel hooma-hq-module whistle-module hooma-whistle-board hooma-whistle-board--${contextType.toLowerCase()}`}
    >
      <div className="whistle-heading">
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
        </div>
        {authorized && feed.resetsAt ? (
          <span className="whistle-quota">
            <strong>{feed.remainingToday}</strong>/{feed.dailyLimit ?? 11} left today
          </span>
        ) : null}
        <WhistleClose onClose={onClose} />
      </div>
      {authorized ? (
        <p className="whistle-rule">
          33 graphemes per Whistle. Quotas reset at local midnight. Messages expire at the
          sender&apos;s next local midnight.
        </p>
      ) : null}
      {authorized && feed.resetsAt ? (
        <small className="muted">Next reset: {resetLabel(feed.resetsAt)}</small>
      ) : null}

      {error ? <div className="error-box">{error}</div> : null}
      {authorized || loading ? (
        <WhistleRoom
          items={feed.items}
          animatedWhistleId={animatedWhistleId}
          loading={loading}
          emptyText={`${emptyTitle} ${emptyText}`}
          hasOlder={Boolean(feed.nextCursor)}
          loadingOlder={loadingOlder}
          onLoadOlder={() => void loadOlder()}
        />
      ) : null}

      {canCompose && authorized ? (
        <WhistleComposer
          label="Send a signal"
          placeholder="Pitch at 7? ⚽"
          value={body}
          onChange={setBody}
          onSubmit={submit}
          sending={sending}
          remaining={feed.remainingToday}
          dailyLimit={feed.dailyLimit}
          onSelectPreset={sendPreset}
          pickerError={error}
          variant="context"
        />
      ) : null}
    </article>
  );
}

export function HoomaWhistleBoard({ communityId }: { readonly communityId: string }) {
  return (
    <WhistleBoard
      contextType="COMMUNITY"
      contextId={communityId}
      eyebrow="PRIVATE · MEMBERS ONLY"
      emptyTitle="Quiet in the HOOMA."
      emptyText="Be the first to send a short signal today."
    />
  );
}

export function EventWhistleBoard({ eventId }: { readonly eventId: string }) {
  return (
    <WhistleBoard
      contextType="EVENT"
      contextId={eventId}
      eyebrow="EVENT · PARTICIPANTS"
      emptyTitle="Quiet before kickoff."
      emptyText="Be the first participant to send a short matchday signal."
    />
  );
}

export function AthletesWhistleBoard({
  athletesCommunityId,
}: {
  readonly athletesCommunityId: string;
}) {
  return (
    <WhistleBoard
      contextType="ATHLETES"
      contextId={athletesCommunityId}
      eyebrow="ATHLETES · MEMBERS ONLY"
      emptyTitle="Quiet in this Athletes community."
      emptyText="Be the first active member to send a short signal today."
    />
  );
}

/** The permanent Team Room: Team viewers only, closed to a member while their Team Red is active. */
export function TeamRoomWhistleBoard({ teamId }: { readonly teamId: string }) {
  return (
    <WhistleBoard
      contextType="TEAM"
      contextId={teamId}
      eyebrow="TEAM ROOM · MEMBERS"
      emptyTitle="Quiet in the Team Room."
      emptyText="Be the first to send a short signal to your Team today."
    />
  );
}

export function RideWhistleBoard({
  rideRequestId,
  canCompose = true,
}: {
  readonly rideRequestId: string;
  readonly canCompose?: boolean;
}) {
  return (
    <WhistleBoard
      contextType="RIDE"
      contextId={rideRequestId}
      eyebrow="RIDE · REQUEST"
      emptyTitle="Quiet on this Ride request."
      emptyText="Whistles here stay attached to this exact Ride request."
      canCompose={canCompose}
    />
  );
}

/** The private Whistle of one accepted Offer participation: its driver and accepted passenger only. */
export function RideParticipationWhistleBoard({
  participationId,
}: {
  readonly participationId: string;
}) {
  return (
    <div id={`ride-whistle-${participationId}`}>
      <WhistleBoard
        contextType="RIDE_PARTICIPATION"
        contextId={participationId}
        eyebrow="RIDE · PRIVATE"
        emptyTitle="No messages yet."
        emptyText="Only the driver and this accepted passenger can read this."
      />
    </div>
  );
}

/** The private Whistle of one live Request selection: the Request owner and the selected driver only. */
export function RideRequestResponseWhistleBoard({ responseId }: { readonly responseId: string }) {
  return (
    <div id={`ride-whistle-${responseId}`}>
      <WhistleBoard
        contextType="RIDE_REQUEST_RESPONSE"
        contextId={responseId}
        eyebrow="RIDE · PRIVATE"
        emptyTitle="No messages yet."
        emptyText="Only the passenger and the selected driver can read this."
      />
    </div>
  );
}
