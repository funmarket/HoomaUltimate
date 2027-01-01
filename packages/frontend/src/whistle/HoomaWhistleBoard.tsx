import { useHoomaTranslation } from "@hooma/ui";
import type { WhistleDraft, HoomaGPreset } from "@hooma/contracts/whistle";
import { useCallback } from "react";
import { useHoomaFrontend } from "../context";
import { listEventWhistles, sendEventWhistle } from "./event-api";
import { WhistleComposer } from "./WhistleComposer";
import { useWhistleConversation } from "./useWhistleConversation";
import { WhistleRoom } from "./WhistleRoom";

type BoardContext =
  | "COMMUNITY"
  | "EVENT"
  | "ATHLETES"
  | "TEAM"
  | "RIDE"
  | "RIDE_PARTICIPATION"
  | "RIDE_REQUEST_RESPONSE";

/** Private Ride contexts: a refusal means the viewer has no access (now), so the board stays hidden. */
const isPrivateRideContext = (contextType: BoardContext) =>
  contextType === "RIDE_PARTICIPATION" || contextType === "RIDE_REQUEST_RESPONSE";

type WhistleBoardProps = {
  readonly contextType: BoardContext;
  readonly contextId: string;
  readonly eyebrow: string;
  readonly emptyTitle: string;
  readonly emptyText: string;
  readonly canCompose?: boolean;
  /** One short rule under the composer instead of the full explanation, for a match page. */
  readonly brief?: boolean;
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

function WhistleBoard({
  contextType,
  contextId,
  eyebrow,
  emptyTitle,
  emptyText,
  canCompose = true,
  brief = false,
}: WhistleBoardProps) {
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

  const sendHoomaG = useCallback((hoomaG: HoomaGPreset) => send({ hoomaG }), [send]);
  const {
    feed,
    body,
    setBody,
    loading,
    loadingOlder,
    sending,
    authorized,
    deniedStatus,
    error,
    loadOlder,
    submit,
    sendPreset,
    animatedWhistleId,
  } = useWhistleConversation({
    list: fetchPage,
    send,
    sendHoomaG,
    canCompose,
    initiallyAuthorized: contextType !== "EVENT",
    poll: true,
    embedded: true,
  });

  // A suspended Team member stays on the Team page but sees why the Team Room is closed to them.
  if (contextType === "TEAM" && !loading && !authorized)
    return deniedStatus === 403 && error ? (
      <article className="panel hooma-hq-module whistle-module">
        <span className="eyebrow">{eyebrow}</span>
        <p className="muted" role="status">
          {error}
        </p>
      </article>
    ) : null;

  if (
    (contextType === "EVENT" ||
      contextType === "ATHLETES" ||
      contextType === "RIDE" ||
      isPrivateRideContext(contextType)) &&
    !loading &&
    !authorized
  )
    return null;

  return (
    <article
      className={`panel hooma-hq-module whistle-module hooma-whistle-board hooma-whistle-board--${contextType.toLowerCase()}${brief ? " hooma-whistle-board--brief" : ""}`}
    >
      <div className="whistle-heading">
        <div>
          {brief ? null : <span className="eyebrow">{eyebrow}</span>}
          <h2>Whistle Board</h2>
        </div>
        <span className="whistle-quota">
          <strong>{feed.remainingToday}</strong>/11 left today
        </span>
      </div>
      {brief ? null : (
        <p className="whistle-rule">
          33 graphemes per Whistle. Your 11 daily Whistles reset at local midnight. Each message
          expires at its sender&apos;s next local midnight. Available Whistles disappear at the same
          reset.
        </p>
      )}
      {!brief && feed.resetsAt ? (
        <small className="muted">Next reset: {resetLabel(feed.resetsAt)}</small>
      ) : null}

      {error ? <div className="error-box">{error}</div> : null}
      <WhistleRoom
        animatedWhistleId={animatedWhistleId}
        items={feed.items}
        loading={loading}
        emptyText={`${emptyTitle} ${emptyText}`}
        hasOlder={Boolean(feed.nextCursor)}
        loadingOlder={loadingOlder}
        onLoadOlder={() => void loadOlder()}
      />

      {canCompose ? (
        <WhistleComposer
          onSelectPreset={sendPreset}
          pickerError={error}
          label="Send a signal"
          placeholder="Pitch at 7? ⚽"
          value={body}
          onChange={setBody}
          onSubmit={submit}
          sending={sending}
          remaining={feed.remainingToday}
          variant="context"
        />
      ) : null}
      {brief ? (
        <p className="whistle-rule">
          33 characters each.{feed.resetsAt ? ` Resets at ${resetLabel(feed.resetsAt)}.` : ""}
        </p>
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

export function EventWhistleBoard({
  eventId,
  brief = false,
}: {
  readonly eventId: string;
  readonly brief?: boolean;
}) {
  return (
    <WhistleBoard
      contextType="EVENT"
      contextId={eventId}
      eyebrow="EVENT · PARTICIPANTS"
      emptyTitle="Quiet before kickoff."
      emptyText="Be the first participant to send a short matchday signal."
      brief={brief}
    />
  );
}

export function AthletesWhistleBoard({
  athletesCommunityId,
}: {
  readonly athletesCommunityId: string;
}) {
  const { t } = useHoomaTranslation("athletes");
  return (
    <WhistleBoard
      contextType="ATHLETES"
      contextId={athletesCommunityId}
      eyebrow={t("squadWhistleEyebrow")}
      emptyTitle={t("squadWhistleEmptyTitle")}
      emptyText={t("squadWhistleEmptyText")}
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
