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
  OfficiatingDeviceReceipt,
  OfficiatingDeviceSession,
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import { HoomaApiError, request, type HoomaTransport } from "../http";
import {
  enqueueRecordedCommand,
  freezeRecordingSession,
  pendingRecordedCommands,
  readRecordingSession,
  removeRecordedCommand,
  saveRecordingSession,
  type RecordedCommand,
  type StoredRecordingSession,
} from "./recording-outbox";

export class RecordedOfflineError extends Error {
  constructor() {
    super("Recorded on this device; synchronization is pending.");
    this.name = "RecordedOfflineError";
  }
}

const base = "/api/v1/tournaments";

function json(method: string, body?: unknown): RequestInit {
  return { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
}

/** The Referee Board for one Tournament fixture. Every call is a real server command; nothing is simulated here. */
export function createRefereeBoardApi(
  transport: HoomaTransport,
  context: "TOURNAMENT" | "TEAM_GAME" = "TOURNAMENT",
) {
  let accountId: string | null = null;
  const preparations = new Map<string, Promise<StoredRecordingSession>>();
  const preparedSessions = new Map<string, StoredRecordingSession>();
  const sessionKey = (owner: string, matchId: string) =>
    `${encodeURIComponent(owner)}:${encodeURIComponent(matchId)}`;
  const board = (tournamentId: string, matchId: string) =>
    context === "TEAM_GAME"
      ? `/api/v1/teams/games/${encodeURIComponent(matchId)}/referee`
      : `${base}/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/referee`;
  const prepareRecording = async (tournamentId: string, matchId: string, owner = accountId) => {
    if (!owner) return null;
    const existing = await readRecordingSession(owner, matchId);
    if (existing && !existing.frozen) return existing.session;
    const key = sessionKey(owner, matchId);
    const inFlight = preparations.get(key);
    if (inFlight) return (await inFlight).session;
    const preparation = (async () => {
      const session = await request<OfficiatingDeviceSession>(
        transport,
        `${board(tournamentId, matchId)}/recording/prepare`,
        json("POST", {
          deviceId: crypto.randomUUID(),
          clientClockAnchor: new Date().toISOString(),
        }),
      );
      const stored = await saveRecordingSession(owner, matchId, session);
      preparedSessions.set(key, stored);
      return stored;
    })();
    preparations.set(key, preparation);
    try {
      return (await preparation).session;
    } finally {
      preparations.delete(key);
    }
  };
  const flushRecording = async (
    tournamentId: string,
    matchId: string,
    owner = accountId,
  ): Promise<OfficiatingState | null> => {
    if (!owner) return null;
    const stored =
      (await readRecordingSession(owner, matchId)) ??
      preparedSessions.get(sessionKey(owner, matchId)) ??
      null;
    if (!stored || stored.frozen) return null;
    let current = await request<OfficiatingState>(transport, board(tournamentId, matchId));
    const queued = await pendingRecordedCommands(owner, matchId);
    for (const row of queued) {
      if (row.epoch !== stored.session.epoch) {
        throw new Error("An earlier referee recording still has unsent commands");
      }
      const payload = { ...row.command.payload, expectedRevision: current.revision };
      const command = { kind: row.command.kind, payload } as RecordedCommand;
      current = await request<OfficiatingState>(
        transport,
        `${board(tournamentId, matchId)}/recording/commands`,
        json("POST", {
          epoch: stored.session.epoch,
          token: stored.session.token,
          sequence: row.sequence,
          idempotencyKey: row.idempotencyKey,
          payloadDigest: row.payloadDigest,
          recordedAt: row.recordedAt,
          command,
        }),
      );
      await removeRecordedCommand(row);
    }
    const remaining = await pendingRecordedCommands(owner, matchId);
    if (remaining.length === 0) {
      const latest = (await readRecordingSession(owner, matchId)) ?? stored;
      await request<OfficiatingDeviceReceipt>(
        transport,
        `${board(tournamentId, matchId)}/recording/ack`,
        json("POST", {
          epoch: latest.session.epoch,
          token: latest.session.token,
          acknowledgedSequence: latest.lastSequence,
          outboxRemainingCount: 0,
        }),
      );
    }
    return current;
  };
  const runRecorded = async (
    tournamentId: string,
    matchId: string,
    command: RecordedCommand,
    normal: () => Promise<OfficiatingState>,
  ): Promise<OfficiatingState> => {
    const owner = accountId;
    if (!owner) return normal();
    let stored = await readRecordingSession(owner, matchId);
    if (!stored || stored.frozen) {
      const current = await request<OfficiatingState>(transport, board(tournamentId, matchId));
      if (current.viewer.role !== "OFFICIAL") return normal();
      await prepareRecording(tournamentId, matchId, owner);
      stored = await readRecordingSession(owner, matchId);
    }
    if (!stored || stored.frozen)
      throw new Error("The original referee recording could not be prepared");
    await enqueueRecordedCommand(owner, matchId, command);
    try {
      const state = await flushRecording(tournamentId, matchId, owner);
      if (!state) throw new Error("The original referee recording is unavailable");
      return state;
    } catch (cause) {
      if (cause instanceof HoomaApiError && cause.status < 500) throw cause;
      throw new RecordedOfflineError();
    }
  };
  return {
    setRecordingAccount: (id: string | null) => {
      accountId = id;
    },
    prepareRecording,
    flushRecording,
    pendingRecordingCount: async (matchId: string, owner = accountId) =>
      owner ? (await pendingRecordedCommands(owner, matchId)).length : 0,
    closeRecording: async (tournamentId: string, matchId: string) => {
      const owner = accountId;
      if (!owner) return null;
      await flushRecording(tournamentId, matchId, owner);
      const stored = await readRecordingSession(owner, matchId);
      if (!stored || stored.frozen) return null;
      const receipt = await request<OfficiatingDeviceReceipt>(
        transport,
        `${board(tournamentId, matchId)}/recording/close`,
        json("POST", {
          epoch: stored.session.epoch,
          token: stored.session.token,
          lastSequence: stored.lastSequence,
        }),
      );
      await freezeRecordingSession(owner, matchId);
      return receipt;
    },
    state: (tournamentId: string, matchId: string, signal?: AbortSignal) =>
      request<OfficiatingState>(
        transport,
        board(tournamentId, matchId),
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
    period: (tournamentId: string, matchId: string, input: OfficiatingPeriod) =>
      runRecorded(tournamentId, matchId, { kind: "PERIOD", payload: input }, () =>
        request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/period`,
          json("POST", input),
        ),
      ),
    stoppage: (tournamentId: string, matchId: string, input: OfficiatingStoppage) =>
      runRecorded(tournamentId, matchId, { kind: "STOPPAGE", payload: input }, () =>
        request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/stoppage`,
          json("POST", input),
        ),
      ),
    addedTime: (tournamentId: string, matchId: string, input: OfficiatingAddedTime) =>
      runRecorded(tournamentId, matchId, { kind: "ADDED_TIME", payload: input }, () =>
        request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/added-time`,
          json("POST", input),
        ),
      ),
    recordEvent: (tournamentId: string, matchId: string, input: OfficiatingEvent) =>
      runRecorded(tournamentId, matchId, { kind: "EVENT", payload: input }, () =>
        request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/events`,
          json("POST", input),
        ),
      ),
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
