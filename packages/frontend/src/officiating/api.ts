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
  PrivateRefereeFixtureCreate,
  PrivateRefereeFixtureCreated,
  PrivateRefereeParticipantAdd,
  PrivateRefereeShare,
} from "@hooma/contracts/officiating";
import { officiatingDeviceCommandReceiptSchema } from "@hooma/contracts/officiating";
import { HoomaApiError, request, type HoomaTransport } from "../http";
import { createProfileApi } from "../profile-api";
import {
  enqueueRecordedCommand,
  blockRecordedCommand,
  discardRefusedKickoff,
  RecordingBlockedError,
  clearRecordingClosing,
  decryptPreparedCredential,
  freezeRecordingSession,
  markRecordingClosing,
  pendingRecordingPreparation,
  pendingRecordedCommands,
  readRecordingSession,
  removeRecordedCommand,
  replayPayloadDigest,
  resolveLegacyDigestBlock,
  saveRecordingSession,
  type RecordedCommand,
  type StoredRecordingSession,
  type StoredRecordedCommand,
} from "./recording-outbox";

/** The server refused a recorded Kick off for a business reason; it was discarded and nothing is locked. */
export class RecordedRefusalError extends HoomaApiError {
  constructor(message: string, status: number, code?: string) {
    super(message, status, code);
    this.name = "RecordedRefusalError";
  }
}

export class RecordedOfflineError extends Error {
  constructor(
    message = "Recorded on this device; synchronization is pending.",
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

function requireCommandReceipt(
  response: OfficiatingState,
  row: StoredRecordedCommand,
  digest: string,
): void {
  const parsed = officiatingDeviceCommandReceiptSchema.safeParse(response?.deviceCommandReceipt);
  if (
    !parsed.success ||
    parsed.data.epoch !== row.epoch ||
    parsed.data.sequence !== row.sequence ||
    parsed.data.idempotencyKey !== row.idempotencyKey ||
    parsed.data.payloadDigest !== digest ||
    !Number.isSafeInteger(response.revision) ||
    response.revision < parsed.data.boardRevision
  ) {
    throw new Error("No matching server receipt; the original command was preserved.");
  }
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
  const preparations = new Map<string, Promise<StoredRecordingSession>>();
  const flushes = new Map<string, Promise<OfficiatingState | null>>();
  const sessionKey = (owner: string, matchId: string) =>
    `${encodeURIComponent(owner)}:${encodeURIComponent(matchId)}`;
  const board = (tournamentId: string, matchId: string) =>
    context === "PLAY"
      ? `/api/v1/events/${encodeURIComponent(matchId)}/referee`
      : context === "PRIVATE"
        ? `/api/v1/officiating/private/${encodeURIComponent(matchId)}/referee`
        : context === "TEAM_GAME"
          ? `/api/v1/teams/games/${encodeURIComponent(matchId)}/referee`
          : `${base}/${encodeURIComponent(tournamentId)}/matches/${encodeURIComponent(matchId)}/referee`;
  const prepareRecording = async (tournamentId: string, matchId: string, owner = accountId) => {
    if (!owner) return null;
    const existing = await readRecordingSession(owner, matchId);
    if (existing?.blocked) throw new RecordingBlockedError(existing.blocked);
    if (existing && !existing.frozen && !existing.closing) return existing.session;
    if (existing?.closing)
      throw new Error("Recover the previous recording closure before preparing another epoch");
    if ((await pendingRecordedCommands(owner, matchId)).length)
      throw new Error(
        "An earlier recording still has pending commands; recover it before preparing another epoch",
      );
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
      const receivedAt = Date.now();
      await decryptPreparedCredential(identity.recoveryPrivateKey, prepared);
      const serverAnchor = Date.parse(prepared.serverClockAnchor);
      const serverSample = Date.parse(prepared.serverSampledAt ?? "");
      // Pair the fresh server sample with its receipt, not the identity's earlier creation.
      // Encode on the server's existing immutable device timeline; never change the server fence.
      const deviceTimelineAtReceipt =
        Date.parse(identity.clientClockAnchor) + (serverSample - serverAnchor);
      const session = {
        epoch: prepared.epoch,
        credentialCiphertext: prepared.credentialCiphertext,
        serverClockAnchor: prepared.serverClockAnchor,
        acknowledgedSequence: prepared.acknowledgedSequence,
        ...(Number.isFinite(deviceTimelineAtReceipt) &&
          serverSample >= serverAnchor && {
            clockAdjustmentMs: deviceTimelineAtReceipt - receivedAt,
          }),
      };
      const stored = await saveRecordingSession(
        owner,
        matchId,
        identity.deviceId,
        session,
        identity.recoveryPrivateKey,
      );
      return stored;
    })();
    preparations.set(key, preparation);
    try {
      return (await preparation).session;
    } finally {
      preparations.delete(key);
    }
  };
  const flushOnce = async (
    tournamentId: string,
    matchId: string,
    owner = accountId,
  ): Promise<OfficiatingState | null> => {
    if (!owner) return null;
    let stored = await readRecordingSession(owner, matchId);
    let queued = await pendingRecordedCommands(owner, matchId);
    let current: OfficiatingState | null = null;
    const legacyDigestRetry = new Set<string>();
    if (stored?.blocked) {
      const block = stored.blocked;
      const row = queued.find(
        (candidate) =>
          candidate.epoch === block.epoch &&
          candidate.sequence === block.sequence &&
          candidate.idempotencyKey === block.idempotencyKey &&
          candidate.payloadDigest === block.payloadDigest,
      );
      let recovered = false;
      if (row && (await replayPayloadDigest(row)) !== row.payloadDigest) {
        const token = await recordingToken(stored);
        const authoritative = await request<OfficiatingState>(
          transport,
          board(tournamentId, matchId),
        );
        try {
          // First send the exact persisted digest and identity. This only reconciles an existing
          // server receipt; it cannot create a second event because sequence/key/digest are fixed.
          current = await request<OfficiatingState>(
            transport,
            `${board(tournamentId, matchId)}/recording/commands`,
            json("POST", {
              epoch: stored.session.epoch,
              token,
              sequence: row.sequence,
              idempotencyKey: row.idempotencyKey,
              payloadDigest: row.payloadDigest,
              receiptOnly: true,
              recordedAt: row.recordedAt,
              command: {
                kind: row.command.kind,
                payload: { ...row.command.payload, expectedRevision: authoritative.revision },
              },
            }),
          );
          requireCommandReceipt(current, row, row.payloadDigest);
          recovered = await resolveLegacyDigestBlock(row, block, true);
          if (!recovered)
            throw new Error("The original recording changed during receipt reconciliation");
        } catch (cause) {
          if (
            cause instanceof HoomaApiError &&
            cause.status === 409 &&
            cause.code === "OFFICIATING_DEVICE_CONFLICT"
          ) {
            // No exact legacy receipt was found. Clear only the verified legacy block.
            // Canonical replay still checks ordering and existing receipts before any write.
            recovered = await resolveLegacyDigestBlock(row, block, false);
            if (!recovered) throw new RecordingBlockedError(block);
            legacyDigestRetry.add(row.id);
            current = authoritative;
          } else if (!recovered) {
            throw new RecordingBlockedError(block);
          }
        }
        stored = await readRecordingSession(owner, matchId);
        queued = await pendingRecordedCommands(owner, matchId);
      }
      if (!recovered || stored?.blocked) throw new RecordingBlockedError(block);
    }
    if (stored?.blocked) throw new RecordingBlockedError(stored.blocked);
    if (!stored || stored.frozen) {
      if (queued.length)
        throw new Error("Pending commands belong to an unavailable recording; they were preserved");
      return null;
    }
    const token = await recordingToken(stored);
    current ??= await request<OfficiatingState>(transport, board(tournamentId, matchId));
    for (const row of queued) {
      const latest = await readRecordingSession(owner, matchId);
      if (latest?.blocked) throw new RecordingBlockedError(latest.blocked);
      if (row.epoch !== stored.session.epoch) {
        throw new Error("An earlier referee recording still has unsent commands");
      }
      const payload = {
        ...row.command.payload,
        expectedRevision: current.revision,
      };
      const command = { kind: row.command.kind, payload } as RecordedCommand;
      const payloadDigest = await replayPayloadDigest(row);
      // The server either commits this exact next sequence or verifies its existing
      // receipt. No local deletion is allowed until that authoritative response.
      try {
        current = await request<OfficiatingState>(
          transport,
          `${board(tournamentId, matchId)}/recording/commands`,
          json("POST", {
            epoch: stored.session.epoch,
            token,
            sequence: row.sequence,
            idempotencyKey: row.idempotencyKey,
            payloadDigest,
            recordedAt: row.recordedAt,
            command,
          }),
        );
        requireCommandReceipt(current, row, payloadDigest);
      } catch (cause) {
        // Authentication expiry, timeouts and throttling are retryable transport failures.
        // A deterministic refusal must survive reload and cannot be replayed automatically.
        if (
          cause instanceof HoomaApiError &&
          cause.status === 409 &&
          cause.code !== "OFFICIATING_DEVICE_CONFLICT" &&
          (await discardRefusedKickoff(owner, matchId, row))
        ) {
          // A refused Kick off is a business answer, not a sync failure: nothing was committed,
          // so it never locks the recording. The referee sees the reason and can try again.
          throw new RecordedRefusalError(cause.message, cause.status, cause.code);
        }
        if (
          cause instanceof HoomaApiError &&
          cause.status >= 400 &&
          cause.status < 500 &&
          ![401, 408, 425, 429].includes(cause.status)
        ) {
          const block = await blockRecordedCommand(
            row,
            cause.status,
            cause.code,
            legacyDigestRetry.has(row.id),
          );
          throw new RecordingBlockedError(block);
        }
        throw cause;
      }
      await removeRecordedCommand(row);
    }
    const remaining = await pendingRecordedCommands(owner, matchId);
    if (remaining.length === 0) {
      const latest = (await readRecordingSession(owner, matchId)) ?? stored;
      if (latest.blocked) throw new RecordingBlockedError(latest.blocked);
      if (latest.session.epoch !== stored.session.epoch || latest.frozen)
        throw new Error("The original recording changed during synchronization");
      const receipt = await request<OfficiatingDeviceReceipt>(
        transport,
        `${board(tournamentId, matchId)}/recording/ack`,
        json("POST", {
          epoch: latest.session.epoch,
          token: await recordingToken(latest),
          acknowledgedSequence: latest.lastSequence,
          outboxRemainingCount: 0,
        }),
      );
      if (
        receipt.epoch !== latest.session.epoch ||
        receipt.acceptedSequence !== latest.lastSequence ||
        receipt.acknowledgedSequence !== latest.lastSequence ||
        !["SYNCED", "CLOSED"].includes(receipt.syncState)
      )
        throw new Error("The server did not confirm synchronization of this recording");
      // Another tab can enqueue during the network request; do not display a
      // success for a now-nonempty outbox, even after a valid earlier receipt.
      if ((await pendingRecordedCommands(owner, matchId)).length)
        throw new RecordedOfflineError(
          "More commands are saved on this device; synchronization is pending.",
        );
    }
    if (remaining.length > 0)
      throw new RecordedOfflineError(
        "More commands are saved on this device; synchronization is pending.",
      );
    return current;
  };
  const flushRecording = async (tournamentId: string, matchId: string, owner = accountId) => {
    if (!owner) return null;
    const key = sessionKey(owner, matchId);
    const running = flushes.get(key);
    if (running) {
      await running;
      // A command may have been enqueued while the previous snapshot was being sent.
      return flushRecording(tournamentId, matchId, owner);
    }
    const next = flushOnce(tournamentId, matchId, owner);
    flushes.set(key, next);
    try {
      return await next;
    } finally {
      if (flushes.get(key) === next) flushes.delete(key);
    }
  };
  const closeRecording = async (tournamentId: string, matchId: string) => {
    if (!isRecordingOnline()) throw new Error("Reconnect before closing the original recording.");
    const owner = accountId;
    if (!owner) return null;
    const before = await readRecordingSession(owner, matchId);
    if (before?.blocked) throw new RecordingBlockedError(before.blocked);
    if (!before || before.frozen) {
      if ((await pendingRecordedCommands(owner, matchId)).length)
        throw new Error("Pending commands prevent recording closure");
      return null;
    }
    if (!(await markRecordingClosing(owner, matchId, before.session.epoch))) {
      throw new Error("The local recording changed before closure could be requested");
    }
    // Block new local commands before taking the final flush snapshot.
    await flushRecording(tournamentId, matchId, owner);
    const stored = await readRecordingSession(owner, matchId);
    if (
      !stored ||
      stored.session.epoch !== before.session.epoch ||
      (await pendingRecordedCommands(owner, matchId)).length
    )
      throw new Error("Pending commands prevent recording closure");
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
      receipt.epoch !== stored.session.epoch ||
      receipt.acceptedSequence !== stored.lastSequence ||
      receipt.acknowledgedSequence !== stored.lastSequence ||
      receipt.closureReceipt?.epoch !== stored.session.epoch ||
      receipt.closureReceipt.lastSequence !== stored.lastSequence ||
      !Number.isSafeInteger(receipt.boardRevision) ||
      !Number.isSafeInteger(receipt.closureReceipt.boardRevision) ||
      receipt.closureReceipt.boardRevision < receipt.boardRevision
    ) {
      throw new Error("The server did not confirm closure of this recording epoch");
    }
    const frozen = await freezeRecordingSession(owner, matchId, receipt.closureReceipt);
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
    // Kick off always tries the live API first. A refused Kick off left by an earlier attempt is
    // discarded, and nothing queued behind it can lock the start of the match while online.
    if (command.kind === "PERIOD" && command.payload.command === "KICKOFF" && isRecordingOnline()) {
      // Local recording storage is secondary: if it cannot be read, Kick off still goes live.
      const clear = await (async () => {
        try {
          await discardRefusedKickoff(owner, matchId);
          const latest = await readRecordingSession(owner, matchId);
          return !latest?.blocked && (await pendingRecordedCommands(owner, matchId)).length === 0;
        } catch {
          return true;
        }
      })();
      if (clear) return normal();
    }
    let stored = await readRecordingSession(owner, matchId);
    if (stored?.blocked)
      throw new Error("Synchronization is blocked; this new command was not recorded.");
    if (stored?.closing) {
      await closeRecording(tournamentId, matchId);
      stored = await readRecordingSession(owner, matchId);
    }
    if (!stored || stored.frozen) {
      if ((await pendingRecordedCommands(owner, matchId)).length)
        throw new Error(
          "An earlier recording still has pending commands; this new command was not recorded.",
        );
      const current = await request<OfficiatingState>(transport, board(tournamentId, matchId));
      if (current.viewer.role !== "OFFICIAL") return normal();
      await prepareRecording(tournamentId, matchId, owner);
      stored = await readRecordingSession(owner, matchId);
    }
    if (!stored || stored.frozen)
      throw new Error("The original referee recording could not be prepared");
    await enqueueRecordedCommand(owner, matchId, command);
    if (!isRecordingOnline())
      throw new RecordedOfflineError("Saved on this device · waiting to sync", true);
    try {
      const state = await flushRecording(tournamentId, matchId, owner);
      if (!state) throw new Error("The original referee recording is unavailable");
      return state;
    } catch (cause) {
      if (
        cause instanceof RecordedOfflineError ||
        cause instanceof RecordingBlockedError ||
        cause instanceof RecordedRefusalError
      )
        throw cause;
      throw new RecordedOfflineError(
        cause instanceof Error && !(cause instanceof TypeError)
          ? `Recording preserved; synchronization pending: ${cause.message}`
          : undefined,
      );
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
    prepareRecording,
    flushRecording,
    /** One tap on a refused Kick off: drop it and unblock, so the referee can Kick off again. */
    discardRefusedKickoff: async (matchId: string, owner = accountId) =>
      owner ? discardRefusedKickoff(owner, matchId) : false,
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
      // Report actions use the existing closure. Opening a new recording would invalidate it.
      if (input.command === "SAVE_PREPARATION") return send();
      if (input.command !== "SEAL_REPORT" && input.command !== "ANNOUNCE_WINNER")
        return runRecorded(tournamentId, matchId, { kind: "PERIOD", payload: input }, send);
      return (async () => {
        if (!isRecordingOnline())
          throw new Error("Reconnect before submitting or sealing the official report.");
        const owner = accountId;
        const stored = owner ? await readRecordingSession(owner, matchId) : null;
        if (stored?.blocked) throw new RecordingBlockedError(stored.blocked);
        if (owner && (await pendingRecordedCommands(owner, matchId)).length)
          throw new RecordedOfflineError("Pending recordings must be synchronized before sealing.");
        if (stored && !stored.frozen)
          throw new Error("Synchronize and close the original recording before sealing.");
        return send();
      })();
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
