import type {
  OfficiatingActivation,
  OfficiatingAddedTime,
  OfficiatingAppointment,
  OfficiatingEvent,
  OfficiatingPeriod,
  OfficiatingResponse,
  OfficiatingRevoke,
  OfficiatingState,
  OfficiatingStoppage,
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
  PrivateRefereeFixtureCreate,
  PrivateRefereeFixtureCreated,
  PrivateRefereeParticipantAdd,
  PrivateRefereeShare,
} from "@hooma/contracts/officiating";
import { HoomaApiError, request, type HoomaTransport } from "../http";
import { createProfileApi } from "../profile-api";
import { queuedActions, queueAction, removeQueuedAction } from "./offline-queue";

export class RecordedOfflineError extends Error {
  constructor(
    message = "Saved on this device; synchronization is pending.",
    readonly localOnly = false,
  ) {
    super(message);
    this.name = "RecordedOfflineError";
  }
}

const base = "/api/v1/tournaments";

export function isRecordingOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

function json(method: string, body?: unknown): RequestInit {
  return {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  };
}

/** The Referee Board for one Tournament fixture. Every call is a real server command; nothing is simulated here. */
export function createRefereeBoardApi(
  transport: HoomaTransport,
  context: "TOURNAMENT" | "TEAM_GAME" | "PRIVATE" | "PLAY" = "TOURNAMENT",
) {
  let accountId: string | null = null;
  const board = (tournamentId: string, matchId: string) =>
    context === "PLAY"
      ? `/api/v1/events/${encodeURIComponent(matchId)}/referee`
      : context === "PRIVATE"
        ? `/api/v1/officiating/private/${encodeURIComponent(matchId)}/referee`
        : context === "TEAM_GAME"
          ? `/api/v1/teams/games/${encodeURIComponent(matchId)}/referee`
          : `${base}/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/referee`;
  const sendAction = (tournamentId: string, matchId: string, path: string, body: unknown) =>
    request<OfficiatingState>(
      transport,
      `${board(tournamentId, matchId)}${path}`,
      json("POST", body),
    );
  // Replays this device's offline actions, oldest first, to the same live endpoints. A business refusal is
  // dropped (its message is shown); a lost connection keeps the rest for the next sync.
  let flushing: Promise<OfficiatingState | null> | null = null;
  const flushRecording = (tournamentId: string, matchId: string, owner = accountId) => {
    if (!owner) return Promise.resolve(null);
    flushing ??= (async () => {
      let state: OfficiatingState | null = null;
      for (const item of await queuedActions(owner, matchId)) {
        try {
          state = await sendAction(tournamentId, matchId, item.path, item.body);
        } catch (cause) {
          if (
            cause instanceof HoomaApiError &&
            cause.status < 500 &&
            ![401, 408, 425, 429].includes(cause.status)
          )
            await removeQueuedAction(item.seq!);
          throw cause;
        }
        await removeQueuedAction(item.seq!);
      }
      return state;
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  };
  // Sends one action now, or keeps it on this device when the connection is gone. Kick off is never held back by
  // queued actions: it goes live first and the queue follows.
  const actOn = async (
    tournamentId: string,
    matchId: string,
    path: string,
    body: unknown,
    kickoff = false,
  ): Promise<OfficiatingState> => {
    const owner = accountId;
    if (!owner) return sendAction(tournamentId, matchId, path, body);
    const save = async (): Promise<never> => {
      await queueAction(owner, matchId, path, body);
      throw new RecordedOfflineError("Saved on this device · waiting to sync", true);
    };
    if (!isRecordingOnline()) return save();
    if (!kickoff && (await queuedActions(owner, matchId)).length) {
      try {
        await flushRecording(tournamentId, matchId, owner);
      } catch {
        // Keep this action behind the queued ones; it is replayed in order on the next sync.
        return save();
      }
    }
    try {
      return await sendAction(tournamentId, matchId, path, body);
    } catch (cause) {
      // No connection reached the server, so nothing was applied: keep the action for the next sync.
      if (cause instanceof TypeError) return save();
      throw cause;
    }
  };
  return {
    setRecordingAccount: (id: string | null) => {
      accountId = id;
    },
    refereeDirectory: createProfileApi(transport).refereeDirectory,
    readPrivateFixtureShare: (fixtureId: string, authenticated: boolean, signal?: AbortSignal) =>
      request<PrivateRefereeShare>(
        transport,
        authenticated
          ? `/api/v1/officiating/private/${encodeURIComponent(fixtureId)}/referee/share`
          : `/api/public/v1/officiating/private/${encodeURIComponent(fixtureId)}/share`,
        signal ? { signal } : undefined,
      ),
    createPrivateFixture: (input: PrivateRefereeFixtureCreate) =>
      request<PrivateRefereeFixtureCreated>(
        transport,
        "/api/v1/officiating/private",
        json("POST", input),
      ),
    addPrivateParticipant: (fixtureId: string, input: PrivateRefereeParticipantAdd) =>
      request<{ id: string }>(
        transport,
        `/api/v1/officiating/private/${encodeURIComponent(fixtureId)}/participants`,
        json("POST", input),
      ),
    anonymizeExternalParticipant: (fixtureId: string, participantId: string) =>
      request<{ anonymized: boolean }>(
        transport,
        `/api/v1/officiating/private/${encodeURIComponent(fixtureId)}/participants/${encodeURIComponent(participantId)}/anonymize`,
        json("PATCH"),
      ),
    flushRecording,
    pendingRecordingCount: async (matchId: string, owner = accountId) =>
      owner ? (await queuedActions(owner, matchId)).length : 0,
    /** Public games and tournaments have a live score for signed-out spectators; other Boards do not. */
    spectators: context === "PLAY" || context === "TOURNAMENT",
    state: (tournamentId: string, matchId: string, signal?: AbortSignal, spectator = false) =>
      request<OfficiatingState>(
        transport,
        spectator
          ? board(tournamentId, matchId).replace("/api/v1/", "/api/public/v1/")
          : board(tournamentId, matchId),
        signal ? { signal } : undefined,
      ),
    setActivation: (tournamentId: string, matchId: string, input: OfficiatingActivation) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/activation`,
        json("PUT", input),
      ),
    appoint: (tournamentId: string, matchId: string, input: OfficiatingAppointment) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment`,
        json("POST", input),
      ),
    respond: (tournamentId: string, matchId: string, input: OfficiatingResponse) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment/response`,
        json("POST", input),
      ),
    revoke: (tournamentId: string, matchId: string, input: OfficiatingRevoke) =>
      request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/appointment/revoke`,
        json("POST", input),
      ),
    period: (tournamentId: string, matchId: string, input: OfficiatingPeriod) => {
      // Preparation is saved live only; report actions are online-only and need the queue sent first.
      if (input.command === "SAVE_PREPARATION")
        return sendAction(tournamentId, matchId, "/period", input);
      if (input.command !== "SEAL_REPORT" && input.command !== "ANNOUNCE_WINNER")
        return actOn(tournamentId, matchId, "/period", input, input.command === "KICKOFF");
      return (async () => {
        if (!isRecordingOnline())
          throw new Error("Reconnect before submitting or sealing the official report.");
        const owner = accountId;
        if (owner && (await queuedActions(owner, matchId)).length) {
          await flushRecording(tournamentId, matchId, owner).catch(() => undefined);
          if ((await queuedActions(owner, matchId)).length)
            throw new Error("Synchronize the saved actions before sealing.");
        }
        return sendAction(tournamentId, matchId, "/period", input);
      })();
    },
    stoppage: (tournamentId: string, matchId: string, input: OfficiatingStoppage) =>
      actOn(tournamentId, matchId, "/stoppage", input),
    addedTime: (tournamentId: string, matchId: string, input: OfficiatingAddedTime) =>
      actOn(tournamentId, matchId, "/added-time", input),
    recordEvent: (tournamentId: string, matchId: string, input: OfficiatingEvent) =>
      actOn(tournamentId, matchId, "/events", input),
  };
}

export type RefereeBoardApi = ReturnType<typeof createRefereeBoardApi>;

export function createTeamGameOfficiatingApi(transport: HoomaTransport, gameId: string) {
  const path = `/api/v1/teams/games/${encodeURIComponent(gameId)}/referee/setup`;
  return {
    state: (signal?: AbortSignal) =>
      request<TeamGameOfficiatingSetupState>(transport, path, signal ? { signal } : undefined),
    apply: (input: TeamGameOfficiatingSetup) =>
      request<TeamGameOfficiatingSetupState>(transport, path, json("POST", input)),
  };
}
