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
import { createProfileApi } from "../profile-api";
import {
  enqueueRecordedCommand,
  clearRecordingClosing,
  decryptPreparedCredential,
  freezeRecordingSession,
  markRecordingClosing,
  pendingRecordingPreparation,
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
    if (existing && !existing.frozen && !existing.closing) return existing.session;
    if (existing?.closing)
      throw new Error("Recover the previous recording closure before preparing another epoch");
    const key = sessionKey(owner, matchId);
    const inFlight = preparations.get(key);
    if (inFlight) return (await inFlight).session;
    const preparation = (async () => {
      const identity = await pendingRecordingPreparation(owner, matchId);
      const prepared = await request<OfficiatingDeviceSession>(
        transport,
        `${board(tournamentId, matchId)}/recording/prepare`,
        json("POST", {
          deviceId: identity.deviceId,
          clientClockAnchor: identity.clientClockAnchor,
          recoveryPublicKey: identity.recoveryPublicKey,
        }),
      );
      await decryptPreparedCredential(identity.recoveryPrivateKey, prepared);
      const session = {
        epoch: prepared.epoch,
        credentialCiphertext: prepared.credentialCiphertext,
        serverClockAnchor: prepared.serverClockAnchor,
        acknowledgedSequence: prepared.acknowledgedSequence,
      };
      const stored = await saveRecordingSession(
        owner,
        matchId,
        identity.deviceId,
        session,
        identity.recoveryPrivateKey,
      );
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
    const token = await recordingToken(stored);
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
          token,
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
          token: await recordingToken(latest),
          acknowledgedSequence: latest.lastSequence,
          outboxRemainingCount: 0,
        }),
      );
    }
    return current;
  };
  const closeRecording = async (tournamentId: string, matchId: string) => {
    const owner = accountId;
    if (!owner) return null;
    await flushRecording(tournamentId, matchId, owner);
    const stored = await readRecordingSession(owner, matchId);
    if (!stored || stored.frozen) return null;
    if (!(await markRecordingClosing(owner, matchId, stored.session.epoch))) {
      throw new Error("The local recording changed before closure could be requested");
    }
    const body = {
      epoch: stored.session.epoch,
      token: await recordingToken(stored),
      lastSequence: stored.lastSequence,
    };
    let receipt: OfficiatingDeviceReceipt;
    try {
      receipt = await request<OfficiatingDeviceReceipt>(
        transport,
        `${board(tournamentId, matchId)}/recording/close`,
        json("POST", body),
      );
    } catch (firstFailure) {
      if (firstFailure instanceof HoomaApiError && firstFailure.status < 500) {
        await clearRecordingClosing(owner, matchId, stored.session.epoch);
        throw firstFailure;
      }
      try {
        // Closure is idempotent for this exact epoch/token/sequence, so a retry recovers the committed receipt.
        receipt = await request<OfficiatingDeviceReceipt>(
          transport,
          `${board(tournamentId, matchId)}/recording/close`,
          json("POST", body),
        );
      } catch (retryFailure) {
        if (retryFailure instanceof HoomaApiError && retryFailure.status < 500) {
          await clearRecordingClosing(owner, matchId, stored.session.epoch);
          throw retryFailure;
        }
        throw firstFailure;
      }
    }
    if (
      receipt.syncState !== "CLOSED" ||
      receipt.closureReceipt?.epoch !== stored.session.epoch ||
      receipt.closureReceipt.lastSequence !== stored.lastSequence
    ) {
      throw new Error("The server did not confirm closure of this recording epoch");
    }
    const frozen = await freezeRecordingSession(owner, matchId, stored.session.epoch);
    if (!frozen) throw new Error("The local recording changed before its closure was saved");
    return receipt;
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
    if (stored?.closing) {
      await closeRecording(tournamentId, matchId);
      stored = await readRecordingSession(owner, matchId);
    }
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
  const recordingToken = async (stored: StoredRecordingSession): Promise<string> => {
    if (stored.recoveryPrivateKey && stored.session.credentialCiphertext) {
      return decryptPreparedCredential(stored.recoveryPrivateKey, {
        epoch: stored.session.epoch,
        credentialCiphertext: stored.session.credentialCiphertext,
        serverClockAnchor: stored.session.serverClockAnchor,
        acknowledgedSequence: stored.session.acknowledgedSequence,
      });
    }
    if (stored.session.token) return stored.session.token;
    throw new Error("The device recovery credential is unavailable");
  };
  return {
    setRecordingAccount: (id: string | null) => {
      accountId = id;
    },
    refereeDirectory: createProfileApi(transport).refereeDirectory,
    prepareRecording,
    flushRecording,
    pendingRecordingCount: async (matchId: string, owner = accountId) =>
      owner ? (await pendingRecordedCommands(owner, matchId)).length : 0,
    closeRecording,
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
    period: (tournamentId: string, matchId: string, input: OfficiatingPeriod) => {
      const send = () =>
        request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/period`,
          json("POST", input),
        );
      // Sealing validates the existing closure on the server. Opening a new recording would invalidate it.
      return input.command === "SEAL_REPORT"
        ? send()
        : runRecorded(tournamentId, matchId, { kind: "PERIOD", payload: input }, send);
    },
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
