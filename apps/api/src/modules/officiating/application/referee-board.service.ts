import { isDeepStrictEqual } from "node:util";
import {
  constants,
  createHash,
  createPublicKey,
  publicEncrypt,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type {
  RefereeAssignmentPage,
  OfficiatingActivation,
  OfficiatingAddedTime,
  OfficiatingAppointment,
  OfficiatingEvent,
  OfficiatingPeriod,
  OfficiatingReportConfirm,
  OfficiatingReportReturn,
  OfficiatingReportSubmit,
  OfficiatingResponse,
  OfficiatingRevoke,
  OfficiatingState,
  OfficiatingStoppage,
  OfficiatingDeviceAck,
  OfficiatingDeviceClose,
  OfficiatingDeviceOverride,
  OfficiatingDevicePrepare,
  OfficiatingDeviceReplay,
  OfficiatingDeviceReceipt,
  OfficiatingDeviceSession,
  PrivateRefereeShare,
  KickoffBlockReason,
} from "@hooma/contracts/officiating";
import {
  EMPTY_CLOCK,
  OPERATIONAL_LIMIT_MS,
  activeStoppageSeconds,
  announceAddedTime,
  assertEventsAllowed,
  clockSecondsAt,
  endFirstPeriod,
  endStoppage,
  fullTime,
  goalsFor,
  isRunningPhase,
  isExtraTimeRunning,
  periodNumber,
  retainCurrentAnnouncement,
  startExtraTime,
  kickoff,
  startSecondHalf,
  startStoppage,
  type ClockState,
} from "../domain/match-clock.js";
import {
  assertFrozenParticipant,
  assertSubstitution,
  replayField,
  type FrozenPlayer,
  type LineupSide,
} from "../domain/fixture-lineup.js";
import { actualToss, matchRuleTemplates } from "../domain/match-preparation.js";
import { OfficiatingError } from "../domain/officiating-error.js";
import type {
  AssignmentRow,
  BoardRow,
  EventRow,
  FixtureTx,
  LineupRow,
  NewReport,
  RefereeBoardStore,
  RefereeFixture,
  RefereeFixturePort,
  ReportRow,
  StoppageCommandKind,
  StoppageCommandReceipt,
  StoppageRow,
} from "./referee-board.store.js";
import type { OfficialResultWriter } from "./official-result-writer.js";
import { effectiveMatchEvents, officialFacts } from "../domain/official-facts.js";
import { deriveShootout } from "../domain/penalty-shootout.js";
import { resolveKnockoutAdvancement } from "../domain/knockout-advancement.js";
import {
  acknowledgeDeviceFlush,
  classifyDeviceCommand,
  closeDeviceRecording,
  devicePayloadDigest,
  hasCurrentDeviceClosure,
} from "../domain/device-sync.js";

type Clock = () => Date;
const REVIEW_WINDOW_MS = 2 * 60 * 60 * 1000;
const KNOCKOUT_DECISION_WINDOW_MS = 15 * 60 * 1000;
const SHOOTOUT_INACTIVITY_MS = 30 * 60 * 1000;

/** Report confirmation is off unless the bootstrap enables it; `results` is Tournament's writer for confirmed results. */
export interface ReportConfirmation {
  readonly enabled: boolean;
  readonly results: OfficialResultWriter | null;
}

/**
 * The Referee Board. Tournament keeps fixture identity, the frozen lineup and result authority; this service owns only
 * officiating state: the assignment, the clock anchor, the stoppage stopwatch and the event log.
 *
 * Every command locks the fixture (Tournament row, then board row), reads the board under that lock, checks the
 * caller's current authority and the expected revision, and returns the authoritative state after commit.
 * Nothing is written to TournamentMatch here.
 */
/** Shared assignment transition. The caller must acquire and authorize the fixture owner lock first. */
export async function writeRefereeAppointment(
  tx: FixtureTx,
  board: BoardRow,
  actorUserId: string,
  input: OfficiatingAppointment,
  now: Date,
): Promise<void> {
  const officialId =
    input.mode === "SELF"
      ? actorUserId
      : input.mode === "DIRECTORY"
        ? await tx.directoryOfficial(input.username)
        : input.mode === "USERNAME"
          ? await tx.officialByUsername(input.username)
          : input.officialUserId;
  if (!officialId) {
    throw new OfficiatingError(
      "OFFICIATING_OFFICIAL_NOT_ELIGIBLE",
      "That HOOMA username is unavailable",
    );
  }
  if (input.mode !== "SELF") {
    const eligibility = await tx.officialEligibility(officialId);
    if (eligibility === "MISSING") {
      throw new OfficiatingError(
        "OFFICIATING_OFFICIAL_NOT_FOUND",
        "That HOOMA user does not exist",
      );
    }
    if (eligibility === "INELIGIBLE") {
      throw new OfficiatingError(
        "OFFICIATING_OFFICIAL_NOT_ELIGIBLE",
        "That HOOMA account is not active or eligible for appointment",
      );
    }
  }
  if (board.phase !== "READY" || board.kickedOffAt) {
    // Live replacement needs a policy decision. It is isolated here and not improvised.
    throw new OfficiatingError(
      "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE",
      "An official cannot be replaced after kickoff yet",
    );
  }
  // Any appointment replaces an invite nobody has claimed.
  await tx.revokeOpenRefereeInvites(board.id, now);
  const currentAssignment = await tx.openAssignment(board.id);
  if (currentAssignment) {
    await tx.setAssignmentStatus(currentAssignment.id, "REVOKED", now, null);
  }
  const self = input.mode === "SELF";
  await tx.createAssignment(board.id, {
    officialUserId: officialId,
    appointedByUserId: actorUserId,
    // The organizer officiates their own game without a separate acceptance; an external appointee must accept.
    status: self ? "ACTIVE" : "PENDING",
    respondedAt: self ? now : null,
  });
  await tx.saveBoard(board.id, { enabled: true, revision: board.revision + 1 });
}

export class RefereeBoardService {
  constructor(
    private readonly store: RefereeBoardStore,
    private readonly fixtures: RefereeFixturePort,
    private readonly now: Clock = () => new Date(),
    private readonly confirmation: ReportConfirmation = {
      enabled: false,
      results: null,
    },
  ) {}

  async myAssignments(viewerUserId: string, cursor?: string): Promise<RefereeAssignmentPage> {
    const page = await this.store.listAssignments(viewerUserId, cursor);
    const items: RefereeAssignmentPage["items"] = [];
    for (const assignment of page.items) {
      const context = assignment.context;
      const ownerId =
        context.type === "TOURNAMENT"
          ? context.tournamentId
          : context.type === "PRIVATE"
            ? context.fixtureId
            : context.type === "PLAY"
              ? context.eventId
              : context.gameId;
      const matchId =
        context.type === "TOURNAMENT"
          ? context.matchId
          : context.type === "PRIVATE"
            ? context.fixtureId
            : context.type === "PLAY"
              ? context.eventId
              : context.gameId;
      const fixture = await this.fixtures.load(viewerUserId, ownerId, matchId);
      if (!fixture) continue;
      items.push({
        ...assignment,
        homeName: fixture.homeName,
        awayName: fixture.awayName,
        scheduledAt: fixture.scheduledAt?.toISOString() ?? null,
        venueLabel: fixture.venueLabel,
        completed: fixture.completed,
      });
    }
    return { items, nextCursor: page.nextCursor };
  }

  /** `null` is a signed-out spectator: the ordinary viewer's score, clock and goals, with no authority. */
  async state(
    viewerUserId: string | null,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireFixture(viewerUserId, tournamentId, tournamentMatchId);
    const snapshot = await this.store.readBoard(tournamentMatchId);
    return this.build(viewerUserId, fixture, snapshot, this.now());
  }

  /**
   * Shared reads are deliberately separate from the owner-only Board state route.
   * Anonymous callers receive only a match teaser; authenticated callers receive
   * team totals and the label-only event timeline. No command or participant ID
   * leaves this projection.
   */
  async privateFixtureShare(
    viewerUserId: string | null,
    shareKey: string,
  ): Promise<PrivateRefereeShare> {
    const fixture = await this.fixtures.loadShared?.(viewerUserId, shareKey);
    if (!fixture?.privateFixtureId) {
      throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Fixture not found");
    }
    const snapshot = await this.store.readBoard(fixture.privateFixtureId);
    const tracked = Boolean(snapshot.board?.kickedOffAt);
    const events = effectiveMatchEvents(snapshot.events);
    const score = tracked ? goalsFor(events) : null;
    const base = {
      homeName: fixture.homeName ?? "Home",
      awayName: fixture.awayName ?? "Away",
      scheduledAt: fixture.scheduledAt?.toISOString() ?? null,
      completed: fixture.completed,
      score,
      redactedLabels: [...(fixture.redactedParticipantLabels ?? [])],
    };
    if (viewerUserId === null) {
      return {
        access: "TEASER",
        ...base,
      };
    }
    const state = await this.build(viewerUserId, fixture, snapshot, this.now());
    const count = (side: "HOME" | "AWAY") => ({
      goals: score ? (side === "HOME" ? score.home : score.away) : 0,
      assists: events.filter(
        (event) => event.kind === "GOAL" && event.side === side && Boolean(event.assistUserId),
      ).length,
      fouls: events.filter((event) => event.kind === "FOUL" && event.side === side).length,
      yellowCards: events.filter(
        (event) => event.kind === "CARD" && event.side === side && event.cardKind === "YELLOW",
      ).length,
      redCards: events.filter(
        (event) => event.kind === "CARD" && event.side === side && event.cardKind === "RED",
      ).length,
      substitutions: events.filter((event) => event.kind === "SUB" && event.side === side).length,
    });
    return {
      access: "FULL",
      ...base,
      ...(fixture.homeBadgeUrl && { homeBadgeUrl: fixture.homeBadgeUrl }),
      ...(fixture.awayBadgeUrl && { awayBadgeUrl: fixture.awayBadgeUrl }),
      management: fixture.privateShareToken
        ? { fixtureId: fixture.privateFixtureId, shareToken: fixture.privateShareToken }
        : null,
      phase: state.phase,
      stats: tracked ? { home: count("HOME"), away: count("AWAY") } : null,
      events: tracked
        ? state.timeline.map((event) => ({
            kind: event.kind,
            side: event.side,
            cardKind: event.cardKind,
            periodNumber: event.periodNumber,
            clockSeconds: event.clockSeconds,
            playerName: event.playerName,
            incomingName: event.incomingName,
            assistName: event.assistName ?? null,
            ownGoal: event.ownGoal ?? false,
          }))
        : [],
      report: snapshot.report
        ? {
            status: snapshot.report.status,
            homeScore: snapshot.report.homeScore,
            awayScore: snapshot.report.awayScore,
            submittedAt: snapshot.report.submittedAt.toISOString(),
            confirmedAt: snapshot.report.confirmedAt?.toISOString() ?? null,
          }
        : null,
    };
  }

  async prepareDeviceRecording(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingDevicePrepare,
  ): Promise<OfficiatingDeviceSession> {
    const fixture = await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    const session = await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      await this.requireActiveOfficial(tx, board, actorUserId, now, true);
      if (fixture.privateFixtureId && (await tx.findReport(board.id))?.status === "CONFIRMED")
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "The private report is sealed",
        );
      const recoveryKey = parseDeviceRecoveryPublicKey(input.recoveryPublicKey);
      const recoveryPublicKeyDigest = createHash("sha256")
        .update(recoveryKey.encoded)
        .digest("hex");
      const sameDevice = await tx.findDeviceRecordingByDeviceId(board.id, input.deviceId);
      if (sameDevice) {
        if (
          sameDevice.officialUserId !== actorUserId ||
          sameDevice.recoveryPublicKeyDigest !== recoveryPublicKeyDigest ||
          sameDevice.clientClockAnchor.getTime() !== new Date(input.clientClockAnchor).getTime() ||
          !sameDevice.recoveryTokenCiphertext ||
          sameDevice.state === "CLOSED" ||
          sameDevice.state === "OVERRIDDEN"
        ) {
          throw new OfficiatingError(
            "OFFICIATING_DEVICE_CONFLICT",
            "This device preparation identity cannot recover the recording",
          );
        }
        return {
          epoch: sameDevice.id,
          credentialCiphertext: sameDevice.recoveryTokenCiphertext,
          serverClockAnchor: sameDevice.serverClockAnchor.toISOString(),
          acknowledgedSequence: sameDevice.lastAcknowledgedSequence,
          // Only a recording which has never accepted a command can negotiate a new clock sample.
          ...(sameDevice.lastAcceptedSequence === 0 && {
            serverSampledAt: this.now().toISOString(),
          }),
        };
      }
      if (await tx.findOpenDeviceRecording(board.id)) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "Close or resolve the existing device recording before preparing another device",
        );
      }
      const epoch = randomUUID();
      const token = randomBytes(32).toString("hex");
      const credentialCiphertext = publicEncrypt(
        {
          key: recoveryKey.key,
          padding: constants.RSA_PKCS1_OAEP_PADDING,
          oaepHash: "sha256",
        },
        Buffer.from(token, "hex"),
      ).toString("base64url");
      await tx.createDeviceRecording(board.id, {
        id: epoch,
        officialUserId: actorUserId,
        deviceId: input.deviceId,
        recoveryPublicKeyDigest,
        recoveryTokenCiphertext: credentialCiphertext,
        tokenDigest: createHash("sha256").update(token).digest("hex"),
        state: "DIRTY_UNCONFIRMED",
        clientClockAnchor: new Date(input.clientClockAnchor),
        serverClockAnchor: now,
        lastCommandBoardRevision: board.revision,
      });
      return {
        epoch,
        credentialCiphertext,
        serverClockAnchor: now.toISOString(),
        serverSampledAt: this.now().toISOString(),
        acknowledgedSequence: 0,
      };
    });
    return session;
  }

  /** Replays one queued command inside the same owner-first transaction as its sporting write and durable receipt. */
  async replayDeviceCommand(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingDeviceReplay,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const deviceCommandReceipt = await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const recording = await this.requireDeviceRecording(
        tx,
        board,
        actorUserId,
        input.epoch,
        input.token,
      );
      const payloadDigest = input.payloadDigest;
      if (!input.receiptOnly && devicePayloadDigest(input.command) !== payloadDigest) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "The command payload digest is invalid",
        );
      }
      const prior = await tx.findDeviceCommandReceipt(recording.id, input.sequence);
      let retry: ReturnType<typeof classifyDeviceCommand>;
      try {
        retry = classifyDeviceCommand(
          {
            epoch: recording.id,
            lastAcceptedSequence: recording.lastAcceptedSequence,
            lastAcknowledgedSequence: recording.lastAcknowledgedSequence,
            state: recording.state === "SYNCED" ? "SYNCED" : "DIRTY_UNCONFIRMED",
          },
          {
            sequence: input.sequence,
            idempotencyKey: input.idempotencyKey,
            payloadDigest,
          },
          prior,
        );
      } catch {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "The command sequence or receipt identity conflicts with the original recording",
        );
      }
      // An exact receipt is a read-only reconciliation, even after the epoch
      // closes. Fixture visibility and original-device credentials were checked
      // above. New commands still require the active-official and closure guards.
      if (retry === "IDEMPOTENT_RETRY" && prior) {
        return {
          epoch: prior.recordingId,
          sequence: prior.sequence,
          idempotencyKey: prior.idempotencyKey,
          payloadDigest: prior.payloadDigest,
          boardRevision: prior.boardRevision,
        };
      }
      if (input.receiptOnly) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "No matching committed receipt exists for this command",
        );
      }
      if (recording.state === "CLOSED" || recording.state === "OVERRIDDEN") {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "This device recording is closed",
        );
      }
      await this.requireActiveOfficial(tx, board, actorUserId, this.now(), true);

      const recordedAt = this.mapDeviceTime(recording, new Date(input.recordedAt));
      if (
        (recording.lastDeviceRecordedAt && recordedAt < recording.lastDeviceRecordedAt) ||
        recordedAt > this.now()
      ) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "The device command timestamp is outside the recording timeline",
        );
      }
      await this.requireActiveOfficial(tx, board, actorUserId, recordedAt, true);
      if (
        input.command.kind === "PERIOD" &&
        (input.command.payload.command === "SEAL_REPORT" ||
          input.command.payload.command === "ANNOUNCE_WINNER")
      ) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Submit and seal reports directly online",
        );
      }
      tx.setDeviceCommandTime?.(recordedAt);
      switch (input.command.kind) {
        case "PERIOD":
          await this.period(actorUserId, tournamentId, tournamentMatchId, input.command.payload);
          break;
        case "STOPPAGE":
          await this.stoppage(actorUserId, tournamentId, tournamentMatchId, input.command.payload);
          break;
        case "ADDED_TIME":
          await this.addedTime(actorUserId, tournamentId, tournamentMatchId, input.command.payload);
          break;
        case "EVENT":
          await this.recordEvent(
            actorUserId,
            tournamentId,
            tournamentMatchId,
            input.command.payload,
          );
          break;
      }
      const updated = await tx.lockBoard(tournamentId, tournamentMatchId);
      // An accepted new sporting action counts as activity when it reaches the server.
      // The ledger still keeps the original device time. Retries and sync alone do not reset the timer.
      const shootoutAcceptedAt =
        updated.revision > board.revision &&
        input.command.kind === "PERIOD" &&
        input.command.payload.command === "SHOOTOUT" &&
        input.command.payload.shootoutCommand
          ? this.now()
          : null;
      if (shootoutAcceptedAt) {
        await tx.saveBoard(updated.id, { lastShootoutActivityAt: shootoutAcceptedAt });
      }
      const saved = await tx.insertDeviceCommandReceipt({
        recordingId: recording.id,
        sequence: input.sequence,
        idempotencyKey: input.idempotencyKey,
        payloadDigest,
        commandKind: input.command.kind,
        recordedAt,
        boardRevision: updated.revision,
      });
      await tx.updateDeviceRecording(recording.id, {
        state: "DIRTY_UNCONFIRMED",
        lastDeviceRecordedAt: recordedAt,
        lastAcceptedSequence: input.sequence,
        lastCommandBoardRevision: updated.revision,
        lastShootoutActivityAt: shootoutAcceptedAt ?? recording.lastShootoutActivityAt,
      });
      return {
        epoch: saved.recordingId,
        sequence: saved.sequence,
        idempotencyKey: saved.idempotencyKey,
        payloadDigest: saved.payloadDigest,
        boardRevision: saved.boardRevision,
      };
    });
    return {
      ...(await this.state(actorUserId, tournamentId, tournamentMatchId)),
      deviceCommandReceipt,
    };
  }

  async acknowledgeDeviceFlush(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingDeviceAck,
  ): Promise<OfficiatingDeviceReceipt> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    return this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const recording = await this.requireDeviceRecording(
        tx,
        board,
        actorUserId,
        input.epoch,
        input.token,
      );
      await this.requireActiveOfficial(tx, board, actorUserId, this.now(), true);
      if (recording.state === "CLOSED" || recording.state === "OVERRIDDEN") {
        if (
          recording.state === "CLOSED" &&
          input.outboxRemainingCount === 0 &&
          input.acknowledgedSequence === recording.closureSequence &&
          input.acknowledgedSequence === recording.lastAcceptedSequence
        ) {
          return this.deviceReceipt(recording);
        }
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "This device recording is closed",
        );
      }
      const ack = acknowledgeDeviceFlush(
        {
          epoch: recording.id,
          lastAcceptedSequence: recording.lastAcceptedSequence,
          lastAcknowledgedSequence: recording.lastAcknowledgedSequence,
          state: recording.state === "SYNCED" ? "SYNCED" : "DIRTY_UNCONFIRMED",
        },
        {
          acknowledgedSequence: input.acknowledgedSequence,
          outboxRemainingCount: input.outboxRemainingCount,
        },
      );
      if (
        input.outboxRemainingCount === 0 &&
        input.acknowledgedSequence !== recording.lastAcceptedSequence
      ) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "The device outbox is not fully acknowledged",
        );
      }
      const updated = await tx.updateDeviceRecording(recording.id, {
        state: ack.cursor.state === "SYNCED" ? "SYNCED" : "DIRTY_UNCONFIRMED",
        lastAcknowledgedSequence: ack.cursor.lastAcknowledgedSequence,
      });
      return this.deviceReceipt(updated);
    });
  }

  async closeDeviceRecording(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingDeviceClose,
  ): Promise<OfficiatingDeviceReceipt> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    return this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const recording = await this.requireDeviceRecording(
        tx,
        board,
        actorUserId,
        input.epoch,
        input.token,
      );
      await this.requireActiveOfficial(tx, board, actorUserId, this.now(), true);
      if (recording.state === "CLOSED") {
        if (
          input.lastSequence !== recording.closureSequence ||
          recording.closureSequence !== recording.lastAcceptedSequence ||
          recording.lastAcknowledgedSequence !== recording.lastAcceptedSequence ||
          recording.closedAt === null ||
          recording.closureBoardRevision === null
        ) {
          throw new OfficiatingError(
            "OFFICIATING_DEVICE_CONFLICT",
            "The closed recording does not match this closure retry",
          );
        }
        return this.deviceReceipt(recording);
      }
      if (recording.state !== "SYNCED") {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "Only a fully synchronized recording can close",
        );
      }
      const receipt = closeDeviceRecording(
        {
          epoch: recording.id,
          lastAcceptedSequence: recording.lastAcceptedSequence,
          lastAcknowledgedSequence: recording.lastAcknowledgedSequence,
          state: recording.state,
        },
        {
          lastSequence: input.lastSequence,
          boardRevision: board.revision,
          now: this.now(),
        },
      );
      const updated = await tx.updateDeviceRecording(recording.id, {
        state: "CLOSED",
        closedAt: receipt.closedAt,
        closureSequence: receipt.lastSequence,
        closureBoardRevision: receipt.boardRevision,
      });
      return this.deviceReceipt(updated);
    });
  }

  async overrideDeviceRecording(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingDeviceOverride,
  ): Promise<OfficiatingState> {
    await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      await tx.assertReviewer?.(tournamentMatchId, actorUserId);
      const recording = await tx.findOpenDeviceRecording(board.id);
      if (!recording) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "There is no unresolved device recording",
        );
      }
      await tx.updateDeviceRecording(recording.id, {
        state: "OVERRIDDEN",
        tokenDigest: createHash("sha256").update(randomBytes(32)).digest("hex"),
        overrideAt: this.now(),
        overrideByUserId: actorUserId,
        overrideReason: input.reason,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  // ----- organizer: optional referee mode -------------------------------------------------------------------------

  async setActivation(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingActivation,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    // Competition fixtures require the official result path. Play is Board-only until its Event result writer exists.
    if (input.enabled && !this.confirmation.enabled && !fixture.playEventId) {
      throw new OfficiatingError(
        "OFFICIATING_CONFIRMATION_NOT_ENABLED",
        "Tracked officiating is unavailable until official result confirmation is enabled",
      );
    }
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      if (!(await tx.isFixtureOrganizer(tournamentId, actorUserId)))
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "Only the organizer may activate the Board",
        );
      this.requireRevision(board, input.expectedRevision);
      if (input.enabled === board.enabled) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Referee Board is already in that state",
        );
      }
      if (input.enabled && fixture.completed) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "A completed fixture cannot start officiating",
        );
      }
      if (!input.enabled) {
        if (board.phase !== "READY") {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Referee Board cannot be turned off after kickoff",
          );
        }
        const open = await tx.openAssignment(board.id);
        if (open) await tx.setAssignmentStatus(open.id, "REVOKED", now, null);
      }
      await tx.saveBoard(board.id, {
        enabled: input.enabled,
        revision: board.revision + 1,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  // ----- organizer: appointment -----------------------------------------------------------------------------------

  async appoint(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingAppointment,
  ): Promise<OfficiatingState> {
    await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      if (!(await tx.isFixtureOrganizer(tournamentId, actorUserId))) {
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "Only the authorized organizer can appoint a referee",
        );
      }
      this.requireRevision(board, input.expectedRevision);
      this.requireEnabled(board);
      await writeRefereeAppointment(tx, board, actorUserId, input, now);
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  async revoke(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingRevoke,
  ): Promise<OfficiatingState> {
    await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      if (!(await tx.isFixtureOrganizer(tournamentId, actorUserId)))
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "Only the organizer may revoke the assignment",
        );
      this.requireRevision(board, input.expectedRevision);
      if (board.phase !== "READY" || board.kickedOffAt) {
        throw new OfficiatingError(
          "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE",
          "An official cannot be removed after kickoff yet",
        );
      }
      const open = await tx.openAssignment(board.id);
      const invites = await tx.revokeOpenRefereeInvites(board.id, now);
      if (!open && !invites) {
        throw new OfficiatingError("OFFICIATING_ASSIGNMENT_CONFLICT", "No appointment to revoke");
      }
      if (open) await tx.setAssignmentStatus(open.id, "REVOKED", now, null);
      await tx.saveBoard(board.id, { revision: board.revision + 1 });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  // ----- appointed official: accept or decline ----------------------------------------------------------------------

  async respond(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingResponse,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      this.requireEnabled(board);
      const open = await tx.openAssignment(board.id);
      if (!open || open.status !== "PENDING" || open.officialUserId !== actorUserId) {
        throw new OfficiatingError(
          "OFFICIATING_FORBIDDEN",
          "Only the appointed official can respond",
        );
      }
      if (input.decision === "ACCEPT") {
        await tx.setAssignmentStatus(open.id, "ACTIVE", now, now);
      } else {
        await tx.setAssignmentStatus(open.id, "DECLINED", now, now);
        await tx.releaseDeclinedAppointment?.(tournamentMatchId);
      }
      await tx.saveBoard(board.id, {
        revision: board.revision + 1,
        ...(input.decision === "DECLINE" && tx.releaseDeclinedAppointment && { enabled: false }),
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  // ----- active official: clock, stoppage, added time, events -----------------------------------------------------

  async period(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingPeriod,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    // Play kickoff uses its own Event result path independently of the competition rollout flag.
    if (input.command === "KICKOFF" && !this.confirmation.enabled && !fixture.playEventId) {
      throw new OfficiatingError(
        "OFFICIATING_CONFIRMATION_NOT_ENABLED",
        "Tracked officiating cannot kick off until official result confirmation is enabled",
      );
    }
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(
        tournamentId,
        tournamentMatchId,
        Boolean(fixture.playEventId && input.command === "SEAL_REPORT"),
      );
      const now = tx.deviceCommandTime?.() ?? this.now();
      if (
        fixture.privateFixtureId &&
        input.command !== "SEAL_REPORT" &&
        (await tx.findReport(board.id))?.status === "CONFIRMED"
      )
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "The private report is sealed",
        );
      if (input.command === "SAVE_PREPARATION" && input.preparation) {
        if (tx.deviceCommandTime?.())
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Preparation is saved directly online",
          );
        await this.requireActiveOfficial(tx, board, actorUserId, now, true);
        const { key, kitColours, ...selection } = input.preparation;
        const digest = createHash("sha256")
          .update(
            JSON.stringify([
              actorUserId,
              selection.template,
              selection.winner,
              selection.choice,
              selection.winnerAttacks,
              // Keep old receipts valid when the legacy command did not send colours.
              ...(kitColours ? [kitColours.HOME, kitColours.AWAY] : []),
            ]),
          )
          .digest("hex");
        const receipts = board.preparation?.receipts ?? [];
        const receipt = receipts.find((item) => item.key === key);
        if (receipt) {
          if (receipt.digest === digest) return;
          throw new OfficiatingError(
            "OFFICIATING_REVISION_CONFLICT",
            "That preparation command was already used",
          );
        }
        this.requireRevision(board, input.expectedRevision);
        if (
          board.phase !== "READY" ||
          board.kickedOffAt ||
          fixture.completed ||
          fixture.abandonedAt
        )
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Preparation can only change before kickoff",
          );
        if (
          !matchRuleTemplates(fixture).some((rule) => rule.template === selection.template) ||
          receipts.length >= 64
        )
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "This preparation change is not supported",
          );
        const savedKitColours = kitColours ?? board.preparation?.kitColours;
        await tx.saveBoard(board.id, {
          revision: board.revision + 1,
          preparation: {
            ...selection,
            ...(savedKitColours && { kitColours: savedKitColours }),
            revision: board.revision + 1,
            recordedAt: now.toISOString(),
            receipts: [...receipts, { key, digest }],
          },
        });
        return;
      }
      if (input.command === "SHOOTOUT" && input.shootoutCommand) {
        await this.editShootout(
          tx,
          board,
          fixture,
          actorUserId,
          tournamentMatchId,
          now,
          input.expectedRevision,
          input.shootoutCommand,
        );
        return;
      }
      if (
        board.shootoutLedger &&
        (input.shootout ||
          input.command === "ANNOUNCE_WINNER" ||
          input.command === "START_EXTRA_TIME")
      ) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "This shootout is recorded kick by kick",
        );
      }
      if (input.command === "SEAL_REPORT" && tx.finalizeResult) {
        const official = await this.requireActiveOfficial(tx, board, actorUserId, now, true);
        const report = await tx.findReport(board.id);
        if (fixture.playEventId && (input.reportId !== report?.id || !report || input.shootout)) {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Choose the current Play report",
          );
        }
        if (report?.status === "CONFIRMED") {
          if (fixture.playEventId)
            this.requireRevision(
              { ...board, revision: report.boardRevision - 1 },
              input.expectedRevision,
            );
          if (
            input.shootout &&
            (input.shootout.home !== report.homePenalties ||
              input.shootout.away !== report.awayPenalties)
          ) {
            throw new OfficiatingError(
              "OFFICIATING_INVALID_TRANSITION",
              "The sealed shootout cannot be changed",
            );
          }
          return;
        }
        this.requireRevision(board, input.expectedRevision);
        if (
          board.phase !== "FULL_TIME" ||
          report?.status !== "SUBMITTED" ||
          (!board.reviewDeadlineAt && !board.timedOutAt)
        ) {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "The report is not in review",
          );
        }
        await this.sealReview(
          tx,
          board,
          report,
          fixture,
          tournamentId,
          tournamentMatchId,
          official.officialUserId,
          actorUserId,
          now,
          input.shootout,
        );
        return;
      }
      if (input.command === "ANNOUNCE_WINNER") {
        await this.requireActiveOfficial(tx, board, actorUserId, now, true);
        if (!(await this.hasResolvedDeviceEvidence(tx, board))) {
          throw new OfficiatingError(
            "OFFICIATING_DEVICE_CONFLICT",
            "The original recording must be synchronized and closed before advancement",
          );
        }
        const announcement = input.announcement;
        const existingReport = await tx.findReport(board.id);
        if (
          announcement &&
          existingReport?.status === "SUBMITTED" &&
          existingReport.advancementWinnerSide &&
          existingReport.advancementMethod
        ) {
          const events = await tx.listEvents(board.id);
          const sameRecordedDecision =
            existingReport.factsDigest === eventLogDigest(events) &&
            existingReport.advancementMethod === "ADVANCEMENT_REFEREE_DECISION" &&
            existingReport.advancementWinnerSide === announcement.winnerSide &&
            existingReport.advancementEvidence?.decisionRevision === input.expectedRevision &&
            existingReport.advancementEvidence?.actorUserId === actorUserId &&
            existingReport.advancementEvidence?.reason === announcement.reason &&
            existingReport.advancementEvidence?.note === (announcement.note ?? "");
          if (sameRecordedDecision) return;
          if (existingReport.factsDigest === eventLogDigest(events)) {
            throw new OfficiatingError(
              "OFFICIATING_INVALID_TRANSITION",
              "A referee may replace an advancement only when a review correction invalidated its basis",
            );
          }
          this.requireRevision(board, input.expectedRevision);
          const correctedScore = goalsFor(effectiveMatchEvents(events));
          if (
            fixture.competition !== "KNOCKOUT" ||
            correctedScore.home !== correctedScore.away ||
            existingReport.homeScore !== existingReport.awayScore
          ) {
            throw new OfficiatingError(
              "OFFICIATING_INVALID_TRANSITION",
              "The corrected score must remain tied before referee advancement can be resolved",
            );
          }
          const previous = {
            winnerSide: existingReport.advancementWinnerSide,
            method: existingReport.advancementMethod,
            evidence: existingReport.advancementEvidence,
          };
          const evidence = {
            reason: announcement.reason,
            note: announcement.note ?? "",
            actorUserId,
            decidedAt: now.toISOString(),
            matchId: tournamentMatchId,
            decisionRevision: board.revision,
            homeGoals: correctedScore.home,
            awayGoals: correctedScore.away,
            supersedes: JSON.stringify(previous),
          };
          const revisedDigest = eventLogDigest(events);
          const updated = await tx.updateReport(existingReport.id, {
            homeScore: correctedScore.home,
            awayScore: correctedScore.away,
            eventCount: events.length,
            factsDigest: revisedDigest,
            boardRevision: board.revision + 1,
            advancementWinnerSide: announcement.winnerSide,
            advancementMethod: "ADVANCEMENT_REFEREE_DECISION",
            advancementEvidence: evidence,
          });
          await tx.saveBoard(board.id, { revision: board.revision + 1 });
          await tx.insertReportAction(updated.id, {
            action: "ADVANCEMENT_RESOLVED",
            actorUserId,
            reason: JSON.stringify({
              previous,
              replacement: {
                winnerSide: announcement.winnerSide,
                method: "ADVANCEMENT_REFEREE_DECISION",
                evidence,
              },
            }),
            boardRevision: board.revision + 1,
            factsDigest: revisedDigest,
            createdAt: now,
          });
          return;
        }
        const report = existingReport;
        if (announcement && report?.advancementMethod === "ADVANCEMENT_REFEREE_DECISION") {
          const evidence = report.advancementEvidence;
          if (
            evidence?.decisionRevision === input.expectedRevision &&
            evidence.actorUserId === actorUserId &&
            evidence.reason === announcement.reason &&
            evidence.note === (announcement.note ?? "") &&
            report.advancementWinnerSide === announcement.winnerSide
          )
            return;
        }
        this.requireRevision(board, input.expectedRevision);
        const score = goalsFor(effectiveMatchEvents(await tx.listEvents(board.id)));
        if (
          !tx.finalizeResult ||
          !announcement ||
          fixture.competition !== "KNOCKOUT" ||
          board.phase !== "FULL_TIME" ||
          !board.knockoutDecisionDeadlineAt ||
          board.knockoutDecisionDeadlineAt <= now ||
          (report && report.status !== "RETURNED") ||
          score.home !== score.away ||
          !fixture.homeEntryId ||
          !fixture.awayEntryId
        ) {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "A winner can be announced only during an open knockout decision window",
          );
        }
        const resolved = await tx.saveBoard(board.id, {
          knockoutDecisionDeadlineAt: null,
          revision: board.revision + 1,
        });
        await this.openReview(
          tx,
          resolved,
          fixture.competition,
          actorUserId,
          now,
          undefined,
          {
            winnerSide: announcement.winnerSide,
            method: "ADVANCEMENT_REFEREE_DECISION",
            evidence: {
              reason: announcement.reason,
              note: announcement.note ?? "",
              actorUserId,
              decidedAt: now.toISOString(),
              matchId: tournamentMatchId,
              decisionRevision: board.revision,
              homeGoals: score.home,
              awayGoals: score.away,
            },
          },
          actorUserId,
        );
        return;
      }
      const extraTimeShootout =
        input.command === "FULL_TIME" &&
        input.shootout &&
        board.phase === "FULL_TIME" &&
        board.extraTimeStartedAt &&
        fixture.competition === "KNOCKOUT";
      await this.requireActiveOfficial(
        tx,
        board,
        actorUserId,
        now,
        input.command === "START_EXTRA_TIME" || Boolean(extraTimeShootout),
      );
      if (input.command !== "SEAL_REPORT") await this.invalidateClosedDeviceReceipt(tx, board);
      if (input.command === "START_EXTRA_TIME") {
        this.requireRevision(board, input.expectedRevision);
        const rules = board.rules?.extraTime;
        if (
          fixture.competition !== "KNOCKOUT" ||
          !rules ||
          board.timedOutAt ||
          board.extraTimeStartedAt ||
          !board.knockoutDecisionDeadlineAt ||
          board.knockoutDecisionDeadlineAt <= now ||
          (await tx.findReport(board.id))
        ) {
          throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Extra time is unavailable");
        }
        const next = startExtraTime(board, now);
        const base = Math.max(now.getTime(), board.operationalDeadlineAt?.getTime() ?? 0);
        await tx.saveBoard(board.id, {
          ...toPatch(next),
          extraTimeStartedAt: now,
          extraTimePeriodStartSeconds: board.elapsedBeforePeriodSeconds,
          knockoutDecisionDeadlineAt: null,
          operationalDeadlineAt: new Date(base + (2 * rules.halfDurationMinutes + 30) * 60_000),
        });
        return;
      }
      if (input.command === "SEAL_REPORT") {
        throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The report cannot be sealed");
      }
      if (input.command === "FULL_TIME" && board.reviewDeadlineAt) {
        const report = await tx.findReport(board.id);
        if (
          report?.boardRevision === input.expectedRevision + 1 &&
          board.revision === report.boardRevision &&
          (input.shootout?.home ?? null) === report.homePenalties &&
          (input.shootout?.away ?? null) === report.awayPenalties
        )
          return;
      }
      if (
        input.command === "FULL_TIME" &&
        !input.shootout &&
        board.knockoutDecisionDeadlineAt &&
        board.revision === input.expectedRevision + 1
      ) {
        return;
      }
      this.requireRevision(board, input.expectedRevision);
      if (extraTimeShootout && board.knockoutDecisionDeadlineAt && tx.finalizeResult) {
        const resolved = await tx.saveBoard(board.id, {
          knockoutDecisionDeadlineAt: null,
          revision: board.revision + 1,
        });
        await this.openReview(tx, resolved, fixture.competition, actorUserId, now, input.shootout);
        return;
      }
      if (input.command === "PAUSE") {
        if (!isRunningPhase(board.phase) || board.pausedAt || !board.operationalDeadlineAt) {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Only a running period can be paused",
          );
        }
        const stopped = board.stoppageStartedAt ? endStoppage(board, now) : board;
        const closedStoppage = await this.closeStoppageRecord(tx, board, now);
        await tx.saveBoard(board.id, {
          ...toPatch(stopped),
          ...closedStoppage,
          periodStartedAt: null,
          elapsedBeforePeriodSeconds: clockSecondsAt(board, now),
          pausedAt: now,
          remainingOperationalMs: board.operationalDeadlineAt.getTime() - now.getTime(),
          operationalDeadlineAt: new Date(now.getTime() + OPERATIONAL_LIMIT_MS),
          revision: board.revision + 1,
        });
        return;
      }
      if (input.command === "RESUME") {
        if (!board.pausedAt || board.remainingOperationalMs === null) {
          throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The match is not paused");
        }
        await tx.saveBoard(board.id, {
          pausedAt: null,
          remainingOperationalMs: null,
          periodStartedAt: now,
          operationalDeadlineAt: new Date(now.getTime() + board.remainingOperationalMs),
          revision: board.revision + 1,
        });
        return;
      }
      if (board.pausedAt && input.command !== "FULL_TIME") {
        throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Resume the match first");
      }
      if (
        isExtraTimeRunning(board.phase) &&
        (input.command === "END_FIRST_PERIOD" || input.command === "FULL_TIME") &&
        (board.pausedAt ||
          clockSecondsAt(board, now) - (board.extraTimePeriodStartSeconds ?? 0) <
            ((board.rules?.extraTime?.halfDurationMinutes ?? 15) + board.announcedAddedMinutes) *
              60)
      ) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Extra-time period has not finished",
        );
      }
      let next: ClockState;
      if (input.command === "KICKOFF") {
        // Rules and the toss are optional: an unsaved sheet starts with the standard template.
        const selected = matchRuleTemplates(fixture).find(
          (rule) => rule.template === (board.preparation?.template ?? "STANDARD"),
        );
        if (!selected)
          throw new OfficiatingError("OFFICIATING_NOT_READY", "This match has no rules template.");
        const { periodSeconds, ...regulation } = selected;
        const tournament = await tx.tournamentKickoffFixture?.(tournamentId, tournamentMatchId);
        const home = tournament ? tournament.home : fixture.homeEntryId;
        const away = tournament ? tournament.away : fixture.awayEntryId;
        if (!home || !away)
          throw new OfficiatingError(
            "OFFICIATING_NOT_READY",
            "Set a home and away side before kickoff.",
          );
        const lineup = tx.prepareKickoff
          ? await tx.prepareKickoff(tournamentMatchId, actorUserId, now)
          : await tx.frozenLineup(tournamentMatchId);
        const hasStarters = (entryId: string) =>
          lineup.some((row) => row.entryId === entryId && row.role === "STARTER");
        const ready =
          (Boolean(fixture.playEventId) ||
            Boolean(fixture.teamGameId) ||
            Boolean(tournament) ||
            (fixture.privateFixtureId && lineup.length === 0) ||
            (hasStarters(home) && hasStarters(away))) &&
          (tx.prepareKickoff !== undefined ||
            (tournament ? tournament.ready : fixture.tournamentStatus === "IN_PROGRESS")) &&
          !fixture.completed;
        next = kickoff(
          board,
          now,
          ready,
          fixture.competition === "KNOCKOUT"
            ? tournament
              ? tournament.extraTime
              : fixture.extraTime
            : undefined,
          { revision: board.preparation?.revision ?? board.revision, periodSeconds, regulation },
        );
      } else if (input.command === "END_FIRST_PERIOD") {
        next = endFirstPeriod(board, now);
      } else if (input.command === "START_SECOND_HALF") {
        if (board.phase === "HALF_TIME" && board.halfTimeEndsAt && board.halfTimeEndsAt > now)
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "The half-time interval has not finished",
          );
        if (
          board.phase === "ET_HALF_TIME" &&
          board.extraTimeHalfTimeEndsAt &&
          board.extraTimeHalfTimeEndsAt > now
        ) {
          throw new OfficiatingError(
            "OFFICIATING_INVALID_TRANSITION",
            "Extra-time interval has not finished",
          );
        }
        next = startSecondHalf(board, now);
      } else {
        next = fullTime(
          board.stoppageStartedAt
            ? { ...endStoppage(board, now), revision: board.revision }
            : board,
          now,
        );
      }
      const closedStoppage =
        input.command === "FULL_TIME" && board.stoppageStartedAt
          ? await this.closeStoppageRecord(tx, board, now)
          : {};
      const updated = await tx.saveBoard(board.id, {
        ...toPatch(next),
        ...closedStoppage,
        ...(input.command === "KICKOFF" && {
          operationalDeadlineAt: new Date(now.getTime() + OPERATIONAL_LIMIT_MS),
        }),
        ...(next.phase === "HALF_TIME" && {
          halfTimeEndsAt: new Date(
            now.getTime() + (board.rules?.regulation?.halfTimeMinutes ?? 0) * 60_000,
          ),
        }),
        ...(board.phase === "HALF_TIME" && next.phase !== "HALF_TIME" && { halfTimeEndsAt: null }),
        ...(board.phase === "HALF_TIME" &&
          next.phase === "SECOND_HALF" && {
            regulationSecondHalfOffsetSeconds: board.elapsedBeforePeriodSeconds,
          }),
        ...(next.phase === "ET_HALF_TIME" && {
          extraTimeHalfTimeEndsAt: new Date(
            now.getTime() + (board.rules?.extraTime?.halfTimeMinutes ?? 5) * 60_000,
          ),
        }),
        ...(next.phase === "ET_SECOND_HALF" &&
          board.phase === "ET_HALF_TIME" && {
            extraTimeHalfTimeEndsAt: null,
            extraTimePeriodStartSeconds: board.elapsedBeforePeriodSeconds,
          }),
        ...(input.command === "FULL_TIME" && {
          operationalDeadlineAt: null,
          pausedAt: null,
          remainingOperationalMs: null,
        }),
      });
      if (input.command === "FULL_TIME") {
        const events = await tx.listEvents(updated.id);
        const score = goalsFor(effectiveMatchEvents(events));
        if (fixture.competition === "KNOCKOUT" && score.home === score.away && !input.shootout) {
          await tx.saveBoard(updated.id, {
            knockoutDecisionDeadlineAt: new Date(now.getTime() + KNOCKOUT_DECISION_WINDOW_MS),
            ...(board.rules?.extraTime &&
              !board.extraTimeStartedAt && {
                operationalDeadlineAt:
                  board.remainingOperationalMs === null
                    ? board.operationalDeadlineAt
                    : new Date(now.getTime() + board.remainingOperationalMs),
              }),
          });
        } else if (tx.finalizeResult) {
          await this.openReview(tx, updated, fixture.competition, actorUserId, now, input.shootout);
        }
      }
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  private async editShootout(
    tx: FixtureTx,
    board: BoardRow,
    fixture: RefereeFixture,
    actorUserId: string,
    matchId: string,
    now: Date,
    expectedRevision: number,
    command: NonNullable<OfficiatingPeriod["shootoutCommand"]>,
  ) {
    await this.requireActiveOfficial(tx, board, actorUserId, now, true);
    await this.invalidateClosedDeviceReceipt(tx, board);
    const ledger = board.shootoutLedger;
    const report = await tx.findReport(board.id);
    const { action, key } = command;
    if (ledger?.start.id === key) {
      if (
        action.kind === "START" &&
        ledger.firstSide === action.firstSide &&
        ledger.start.actorUserId === actorUserId
      )
        return;
      throw new OfficiatingError(
        "OFFICIATING_COMMAND_CONFLICT",
        "The shootout command key was already used",
      );
    }
    const receipt = ledger?.records.find((item) => item.id === key);
    if (receipt) {
      if (receipt.actorUserId === actorUserId && isDeepStrictEqual(receipt.action, action)) return;
      throw new OfficiatingError(
        "OFFICIATING_COMMAND_CONFLICT",
        "The shootout command key was already used",
      );
    }
    this.requireRevision(board, expectedRevision);
    if (
      fixture.competition !== "KNOCKOUT" ||
      board.phase !== "FULL_TIME" ||
      fixture.completed ||
      !tx.finalizeResult ||
      report?.status === "CONFIRMED" ||
      report?.status === "CONFIRMING"
    ) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        "This shootout cannot be edited",
      );
    }
    const revision = board.revision + 1;
    if (action.kind === "START") {
      if (
        ledger ||
        !board.knockoutDecisionDeadlineAt ||
        (!board.extraTimeStartedAt && board.knockoutDecisionDeadlineAt <= now) ||
        (report && report.status !== "RETURNED")
      ) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "There is no undecided match to start a shootout",
        );
      }
      const events = await tx.listEvents(board.id);
      const score = goalsFor(effectiveMatchEvents(events));
      if (score.home !== score.away)
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Only a tied match can start a shootout",
        );
      const frozen = toFrozen(await tx.frozenLineup(matchId), fixture);
      const field = replayField(frozen, events);
      const eligibility = (side: "HOME" | "AWAY") => {
        const used = new Set(
          events
            .filter((event) => event.kind === "SUB" && event.side === side)
            .map((event) => event.incomingUserId),
        );
        return frozen
          .filter(
            (player) =>
              player.side === side &&
              player.role === "BENCH" &&
              !used.has(player.userId) &&
              !field.dismissed.has(player.userId),
          )
          .map((player) => player.userId);
      };
      const remaining = (side: "HOME" | "AWAY") => substitutionRemaining(board, events, side) ?? 0;
      const setup = {
        firstSide: action.firstSide,
        initialKicks: board.rules?.extraTime?.shootoutInitialKicks ?? 5,
        players: {
          HOME: [...field.onField.HOME],
          AWAY: [...field.onField.AWAY],
        },
        namedSubstitutes: {
          HOME: eligibility("HOME"),
          AWAY: eligibility("AWAY"),
        },
        substitutionRemaining: {
          HOME: remaining("HOME"),
          AWAY: remaining("AWAY"),
        },
      };
      deriveShootout(setup, []);
      await tx.saveBoard(board.id, {
        shootoutLedger: {
          ...setup,
          start: { id: key, actorUserId, at: now.toISOString(), revision },
          records: [],
        },
        knockoutDecisionDeadlineAt: null,
        operationalDeadlineAt: null,
        lastShootoutActivityAt: now,
        shootoutInterruptedAt: null,
        revision,
      });
      return;
    }
    if (
      !ledger ||
      (report?.status === "SUBMITTED" &&
        (action.kind !== "CORRECT_KICK" ||
          !board.reviewDeadlineAt ||
          board.reviewDeadlineAt <= now))
    ) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        "There is no active shootout for that action",
      );
    }
    const records = [
      ...ledger.records,
      { id: key, actorUserId, at: now.toISOString(), revision, action },
    ];
    const state = deriveShootout(
      ledger,
      records.map((item) => ({ id: item.id, ...item.action })),
    );
    if (report?.status === "SUBMITTED") {
      const reason = JSON.stringify({
        kind: "SHOOTOUT_CORRECTED",
        key,
        previousHomePenalties: report.homePenalties,
        previousAwayPenalties: report.awayPenalties,
      });
      await tx.insertReportAction(report.id, {
        action: "RETURNED",
        actorUserId,
        boardRevision: revision,
        factsDigest: report.factsDigest,
        reason,
        createdAt: now,
      });
      await tx.updateReport(report.id, {
        status: "RETURNED",
        returnReason: reason,
        returnedAt: now,
        returnedByUserId: actorUserId,
      });
    }
    const updated = await tx.saveBoard(board.id, {
      shootoutLedger: { ...ledger, records },
      lastShootoutActivityAt: now,
      shootoutInterruptedAt: null,
      reviewDeadlineAt: null,
      revision,
    });
    if (state.winningSide) {
      await this.openReview(
        tx,
        updated,
        fixture.competition,
        actorUserId,
        now,
        {
          home: state.goals.HOME,
          away: state.goals.AWAY,
        },
        undefined,
        actorUserId,
      );
    }
  }

  /** The Worker advances the same lifecycle under the same owner-first lock. */
  async expire(
    context: Parameters<OfficialResultWriter["apply"]>[0]["context"],
    cutoff: Date,
    competition?: RefereeFixture["competition"],
  ): Promise<boolean> {
    const ownerId =
      context.type === "PRIVATE"
        ? context.fixtureId
        : context.type === "TEAM_GAME"
          ? context.gameId
          : context.type === "PLAY"
            ? context.eventId
            : context.tournamentId;
    const matchId =
      context.type === "PRIVATE"
        ? context.fixtureId
        : context.type === "TEAM_GAME"
          ? context.gameId
          : context.type === "PLAY"
            ? context.eventId
            : context.matchId;
    return this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(ownerId, matchId, context.type === "PLAY");
      if (!tx.finalizeResult || !board.kickedOffAt) return false;
      const official = await tx.openAssignment(board.id);
      if (official?.status !== "ACTIVE") return false;
      if (
        board.shootoutLedger &&
        board.lastShootoutActivityAt &&
        !board.shootoutInterruptedAt &&
        board.lastShootoutActivityAt.getTime() + SHOOTOUT_INACTIVITY_MS <= cutoff.getTime()
      ) {
        const shootout = deriveShootout(
          board.shootoutLedger,
          board.shootoutLedger.records.map((record) => ({
            id: record.id,
            ...record.action,
          })),
        );
        const recording = await tx.latestDeviceRecording(board.id);
        if (
          !shootout.winningSide &&
          recording &&
          (await this.hasResolvedDeviceEvidence(tx, board))
        ) {
          const interruptedAt = new Date(
            board.lastShootoutActivityAt.getTime() + SHOOTOUT_INACTIVITY_MS,
          );
          await tx.saveBoard(board.id, {
            shootoutInterruptedAt: interruptedAt,
            revision: board.revision + 1,
          });
          return true;
        }
        if (!shootout.winningSide) return false;
      }
      if (
        board.phase === "ET_HALF_TIME" &&
        board.extraTimeHalfTimeEndsAt &&
        board.extraTimeHalfTimeEndsAt <= cutoff &&
        board.operationalDeadlineAt &&
        board.extraTimeHalfTimeEndsAt < board.operationalDeadlineAt
      ) {
        await tx.saveBoard(board.id, { extraTimeHalfTimeEndsAt: null });
        return true;
      }
      if (board.phase === "FULL_TIME") {
        if (board.knockoutDecisionDeadlineAt) {
          if (board.knockoutDecisionDeadlineAt > cutoff || board.extraTimeStartedAt) return false;
          if (competition !== "KNOCKOUT") return false;
          if (!(await this.hasResolvedDeviceEvidence(tx, board))) return false;
          const report = await tx.findReport(board.id);
          if (report && report.status !== "RETURNED") return false;
          const events = await tx.listEvents(board.id);
          const score = goalsFor(effectiveMatchEvents(events));
          if (score.home !== score.away) return false;
          const advancement = resolveKnockoutAdvancement(events, randomInt(0, 2) as 0 | 1);
          const resolved = await tx.saveBoard(board.id, {
            knockoutDecisionDeadlineAt: null,
            revision: board.revision + 1,
          });
          await this.openReview(
            tx,
            resolved,
            competition,
            official.officialUserId,
            cutoff,
            undefined,
            advancement,
          );
          return true;
        }
        if (!board.reviewDeadlineAt || board.reviewDeadlineAt > cutoff) return false;
        const report = await tx.findReport(board.id);
        if (report?.status !== "SUBMITTED") return false;
        if (
          competition === "KNOCKOUT" &&
          report.homeScore === report.awayScore &&
          (report.homePenalties == null || report.awayPenalties == null) &&
          !report.advancementMethod
        )
          return false;
        if (context.type === "PLAY" && !(await this.hasResolvedDeviceEvidence(tx, board, false)))
          return false;
        const fixture = {
          ...(context.type === "PLAY" && { playEventId: context.eventId }),
          ...(context.type === "TEAM_GAME" && { teamGameId: context.gameId }),
          ...(context.type === "PRIVATE" && {
            privateFixtureId: context.fixtureId,
          }),
          ...(competition && { competition }),
        };
        await this.sealReview(
          tx,
          board,
          report,
          fixture,
          ownerId,
          matchId,
          official.officialUserId,
          null,
          cutoff,
        );
        return true;
      }
      const deadline = board.operationalDeadlineAt;
      if (!deadline || deadline > cutoff || board.timedOutAt) return false;
      const stopped = board.stoppageStartedAt ? endStoppage(board, deadline) : board;
      const closedStoppage = await this.closeStoppageRecord(tx, board, deadline);
      const atWhistle = await tx.saveBoard(board.id, {
        ...toPatch(retainCurrentAnnouncement(stopped)),
        ...closedStoppage,
        phase: "FULL_TIME",
        elapsedBeforePeriodSeconds: clockSecondsAt(board, deadline),
        periodStartedAt: null,
        pausedAt: null,
        remainingOperationalMs: null,
        operationalDeadlineAt: null,
        timedOutAt: deadline,
        extraTimeHalfTimeEndsAt: null,
        revision: board.revision + 1,
      });
      const events = await tx.listEvents(board.id);
      const score = goalsFor(effectiveMatchEvents(events));
      if (competition === "KNOCKOUT" && score.home === score.away) {
        await tx.saveBoard(atWhistle.id, {
          knockoutDecisionDeadlineAt: new Date(cutoff.getTime() + KNOCKOUT_DECISION_WINDOW_MS),
        });
      } else {
        await this.openReview(tx, atWhistle, competition, official.officialUserId, deadline);
      }
      return true;
    });
  }

  private async openReview(
    tx: FixtureTx,
    board: BoardRow,
    competition: RefereeFixture["competition"],
    officialUserId: string,
    whistleAt: Date,
    shootout?: { home: number; away: number },
    advancement?: {
      winnerSide: NonNullable<ReportRow["advancementWinnerSide"]>;
      method: NonNullable<ReportRow["advancementMethod"]>;
      evidence:
        ReturnType<typeof resolveKnockoutAdvancement>["evidence"] | Record<string, string | number>;
    },
    submittedByActor?: string,
  ): Promise<void> {
    const events = await tx.listEvents(board.id);
    const score = goalsFor(effectiveMatchEvents(events));
    if (shootout && (competition !== "KNOCKOUT" || score.home !== score.away)) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        "Only a tied knockout match can record a shootout",
      );
    }
    const prior = await tx.findReport(board.id);
    const data = {
      submittedByUserId: officialUserId,
      submittedAt: whistleAt,
      boardRevision: board.revision,
      homeScore: score.home,
      awayScore: score.away,
      homePenalties: shootout?.home ?? null,
      awayPenalties: shootout?.away ?? null,
      firstHalfStoppageSeconds: board.firstHalfStoppageSeconds,
      secondHalfStoppageSeconds: board.secondHalfStoppageSeconds,
      eventCount: events.length,
      factsDigest: eventLogDigest(events),
      ...(advancement && {
        advancementWinnerSide: advancement.winnerSide,
        advancementMethod: advancement.method,
        advancementEvidence: { ...advancement.evidence },
      }),
    };
    const report =
      prior?.status === "RETURNED"
        ? await tx.updateReport(prior.id, {
            ...data,
            status: "SUBMITTED",
            returnReason: null,
          })
        : await tx.insertReport(board.id, data);
    const automatic = board.timedOutAt !== null;
    await tx.insertReportAction(report.id, {
      action: prior?.status === "RETURNED" ? "RESUBMITTED" : "SUBMITTED",
      actorUserId: submittedByActor ?? (automatic ? null : officialUserId),
      reason: null,
      boardRevision: report.boardRevision,
      factsDigest: report.factsDigest,
      createdAt: whistleAt,
    });
    await tx.saveBoard(board.id, {
      reviewDeadlineAt: new Date(whistleAt.getTime() + REVIEW_WINDOW_MS),
    });
  }

  private async sealReview(
    tx: FixtureTx,
    board: BoardRow,
    report: ReportRow,
    fixture: Pick<
      RefereeFixture,
      "teamGameId" | "privateFixtureId" | "playEventId" | "competition"
    >,
    tournamentId: string,
    matchId: string,
    officialUserId: string,
    actorUserId: string | null,
    now: Date,
    shootout?: { home: number; away: number },
  ): Promise<void> {
    if (!(await this.hasResolvedDeviceEvidence(tx, board, !fixture.playEventId))) {
      throw new OfficiatingError(
        "OFFICIATING_DEVICE_CONFLICT",
        "The original recording must be synchronized and closed before sealing",
      );
    }
    const events = await tx.listEvents(board.id);
    const effective = effectiveMatchEvents(events);
    const score = goalsFor(effective);
    const advancement =
      report.advancementMethod && report.advancementWinnerSide
        ? {
            winnerSide: report.advancementWinnerSide,
            method: report.advancementMethod,
          }
        : undefined;
    if (advancement && (score.home !== report.homeScore || score.away !== report.awayScore)) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        "The score changed after advancement was determined and requires resolution before sealing",
      );
    }
    const requiresShootout =
      fixture.competition === "KNOCKOUT" && score.home === score.away && !advancement;
    const recordedShootout =
      report.homePenalties != null && report.awayPenalties != null
        ? { home: report.homePenalties, away: report.awayPenalties }
        : undefined;
    const penalties = shootout ?? recordedShootout;
    if (requiresShootout !== Boolean(penalties)) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        requiresShootout
          ? "A tied knockout needs a recorded shootout"
          : "Only a tied knockout match can record a shootout",
      );
    }

    const revision = board.revision + 1;
    const factsDigest = eventLogDigest(events);
    await tx.finalizeResult!({
      context: fixture.playEventId
        ? { type: "PLAY", eventId: fixture.playEventId }
        : fixture.privateFixtureId
          ? { type: "PRIVATE", fixtureId: fixture.privateFixtureId }
          : fixture.teamGameId
            ? { type: "TEAM_GAME", gameId: fixture.teamGameId }
            : { type: "TOURNAMENT", tournamentId, matchId },
      homeScore: score.home,
      awayScore: score.away,
      reportRef: report.id,
      ...(penalties && { shootout: penalties }),
      ...(advancement && { advancement }),
      recordedByUserId: officialUserId,
      // Private fixture-local participants are never input to a registered career/result projection.
      facts: fixture.privateFixtureId
        ? []
        : officialFacts({
            lineup: await tx.frozenLineup(matchId),
            events: effective,
            refereeUserId: officialUserId,
            matchClockSeconds: board.elapsedBeforePeriodSeconds,
          }),
    });
    await tx.updateReport(report.id, {
      status: "CONFIRMED",
      boardRevision: revision,
      homeScore: score.home,
      awayScore: score.away,
      homePenalties: penalties?.home ?? null,
      awayPenalties: penalties?.away ?? null,
      eventCount: events.length,
      factsDigest,
      confirmedByUserId: actorUserId,
      confirmedAt: now,
    });
    await tx.insertReportAction(report.id, {
      action: "CONFIRMED",
      actorUserId,
      reason: null,
      boardRevision: revision,
      factsDigest,
      createdAt: now,
    });
    await tx.saveBoard(board.id, { revision, reviewDeadlineAt: null });
  }

  async stoppage(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingStoppage,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const now = tx.deviceCommandTime?.() ?? this.now();
      await this.requireActiveOfficial(tx, board, actorUserId, now);
      const commandDigest = devicePayloadDigest({
        kind: "STOPPAGE",
        payload: input,
      });
      if (input.commandKey) {
        const existing = await this.findStoppageCommand(tx, board.id, input.commandKey);
        if (existing) {
          if (
            existing.receipt.command !== input.command ||
            existing.receipt.payloadDigest !== commandDigest ||
            (input.command === "SET_REASON" && existing.stoppage.id !== input.stoppageId)
          ) {
            throw new OfficiatingError(
              "OFFICIATING_INVALID_TRANSITION",
              "This stoppage command key was already used for different content",
            );
          }
          return;
        }
      }
      this.requireRevision(board, input.expectedRevision);
      await this.invalidateClosedDeviceReceipt(tx, board);
      if (board.pausedAt) {
        throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Resume the match first");
      }
      if (input.command === "START") {
        const next = startStoppage(board, now);
        const stoppageId = randomUUID();
        const commandReceipts = input.commandKey
          ? [stoppageCommandReceipt(input.commandKey, "START", commandDigest)]
          : [];
        await tx.createStoppage(board.id, {
          id: stoppageId,
          periodNumber: periodNumber(board.phase),
          reason: input.reason ?? null,
          startedAt: now,
          endedAt: null,
          elapsedSeconds: null,
          commandReceipts,
        });
        await tx.saveBoard(board.id, {
          ...toPatch(next),
          activeStoppageId: stoppageId,
          activeStoppageReason: input.reason ?? null,
        });
        return;
      }

      if (input.command === "SET_REASON") {
        if (
          !board.stoppageStartedAt ||
          board.activeStoppageId !== input.stoppageId ||
          board.pausedAt
        ) {
          throw new OfficiatingError(
            "OFFICIATING_STOPPAGE_CONFLICT",
            "The identified stoppage is not active",
          );
        }
        const stoppage = await tx.findStoppage(board.id, input.stoppageId);
        if (!stoppage || stoppage.endedAt) {
          throw new OfficiatingError(
            "OFFICIATING_STOPPAGE_CONFLICT",
            "The identified stoppage is closed or unavailable",
          );
        }
        const receipt = stoppageCommandReceipt(input.commandKey, "SET_REASON", commandDigest);
        await tx.updateStoppage(stoppage.id, {
          reason: input.reason,
          commandReceipts: [...stoppage.commandReceipts, receipt],
        });
        await tx.saveBoard(board.id, {
          activeStoppageReason: input.reason,
          revision: board.revision + 1,
        });
        return;
      }

      if (
        !board.stoppageStartedAt ||
        !board.activeStoppageId ||
        (input.stoppageId && input.stoppageId !== board.activeStoppageId)
      ) {
        throw new OfficiatingError(
          "OFFICIATING_STOPPAGE_CONFLICT",
          "The identified stoppage is not active",
        );
      }
      const activeStoppage = await tx.findStoppage(board.id, board.activeStoppageId);
      if (!activeStoppage || activeStoppage.endedAt) {
        throw new OfficiatingError(
          "OFFICIATING_STOPPAGE_CONFLICT",
          "The active stoppage record is unavailable",
        );
      }
      const next = endStoppage(board, now);
      const endReceipts = input.commandKey
        ? [stoppageCommandReceipt(input.commandKey, "END", commandDigest)]
        : [];
      await tx.updateStoppage(activeStoppage.id, {
        endedAt: now,
        elapsedSeconds: activeStoppageSeconds(board, now) ?? 0,
        commandReceipts: [...activeStoppage.commandReceipts, ...endReceipts],
      });
      await tx.saveBoard(board.id, {
        ...toPatch(next),
        activeStoppageId: null,
        activeStoppageReason: null,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  async addedTime(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingAddedTime,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const now = tx.deviceCommandTime?.() ?? this.now();
      this.requireRevision(board, input.expectedRevision);
      await this.requireActiveOfficial(tx, board, actorUserId, now);
      await this.invalidateClosedDeviceReceipt(tx, board);
      if (board.pausedAt) {
        throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Resume the match first");
      }
      await tx.saveBoard(board.id, toPatch(announceAddedTime(board, input.minutes)));
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  /**
   * The active official submits the report at full time, once. The facts are taken from the board's own event log and
   * stored with a digest of that log. A retry after an unknown outcome finds the stored report and writes nothing more.
   * Result application is not part of this command: it waits for the confirmation policy.
   */
  async submitReport(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingReportSubmit,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      await this.requireActiveOfficial(tx, board, actorUserId);
      const existing = await tx.findReport(board.id);
      // Only a returned report can change. Submitted, confirming and confirmed reports are returned as they are.
      if (existing && existing.status !== "RETURNED") return;
      if (!(await this.hasResolvedDeviceEvidence(tx, board))) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "Synchronize and close the original recording before submitting the report",
        );
      }
      if (board.phase !== "FULL_TIME" || board.knockoutDecisionDeadlineAt || board.shootoutLedger) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "The official report opens once the match and any knockout decision are complete",
        );
      }
      this.requireRevision(board, input.expectedRevision);
      const events = await tx.listEvents(board.id);
      const score = goalsFor(effectiveMatchEvents(events));
      const reportRevision = tx.assertReviewer ? board.revision + 1 : board.revision;
      if (tx.assertReviewer) await tx.saveBoard(board.id, { revision: reportRevision });
      const facts: NewReport = {
        submittedByUserId: actorUserId,
        submittedAt: now,
        boardRevision: reportRevision,
        homeScore: score.home,
        awayScore: score.away,
        firstHalfStoppageSeconds: board.firstHalfStoppageSeconds,
        secondHalfStoppageSeconds: board.secondHalfStoppageSeconds,
        eventCount: events.length,
        factsDigest: eventLogDigest(events),
      };
      const action = {
        boardRevision: reportRevision,
        factsDigest: facts.factsDigest,
        createdAt: now,
      };
      if (existing) {
        // The return reason is cleared on resubmission; the return's actor and time stay as the last return record.
        await tx.updateReport(existing.id, {
          ...facts,
          status: "SUBMITTED",
          returnReason: null,
        });
        await tx.insertReportAction(existing.id, {
          ...action,
          action: "RESUBMITTED",
          actorUserId,
          reason: null,
        });
        return;
      }
      const report = await tx.insertReport(board.id, facts);
      await tx.insertReportAction(report.id, {
        ...action,
        action: "SUBMITTED",
        actorUserId,
        reason: null,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  /** The organizer returns a submitted report with a reason. The official may then resubmit it. */
  async returnReport(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingReportReturn,
  ): Promise<OfficiatingState> {
    await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      if (board.reviewDeadlineAt) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Use the official report seal",
        );
      }
      await tx.assertReviewer?.(tournamentMatchId, actorUserId);
      this.requireConfirmationFor(board);
      const report = await this.reviewedReport(
        tx,
        board,
        input.factsDigest,
        input.expectedReportRevision,
      );
      if (report.status !== "SUBMITTED") {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Only a submitted report can be returned",
        );
      }
      await tx.updateReport(report.id, {
        status: "RETURNED",
        returnReason: input.reason,
        returnedByUserId: actorUserId,
        returnedAt: now,
      });
      await tx.insertReportAction(report.id, {
        action: "RETURNED",
        actorUserId,
        reason: input.reason,
        boardRevision: report.boardRevision,
        factsDigest: report.factsDigest,
        createdAt: now,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  /**
   * The organizer confirms the report they reviewed (matched by its facts digest). Three steps, so a failure never
   * leaves a half-written result: reserve CONFIRMING under the locks; Tournament applies the result and projects the
   * facts in its own transaction (idempotent by report reference); then mark CONFIRMED. A retry from CONFIRMING
   * re-applies harmlessly.
   */
  async confirmReport(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingReportConfirm,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();

    let results: OfficialResultWriter | null = null;
    const reserved = await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      if (!(await this.hasResolvedDeviceEvidence(tx, board))) {
        throw new OfficiatingError(
          "OFFICIATING_DEVICE_CONFLICT",
          "The original recording must be synchronized and closed before report confirmation",
        );
      }
      if (board.reviewDeadlineAt) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Use the official report seal",
        );
      }
      await tx.assertReviewer?.(tournamentMatchId, actorUserId);
      results = this.requireConfirmationFor(board);
      const report = await this.reviewedReport(
        tx,
        board,
        input.factsDigest,
        input.expectedReportRevision,
      );
      if (report.status === "CONFIRMED") return null;
      if (report.status !== "SUBMITTED" && report.status !== "CONFIRMING") {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Only a submitted report can be confirmed",
        );
      }
      const events = await tx.listEvents(board.id);
      if (eventLogDigest(events) !== report.factsDigest) {
        throw new OfficiatingError(
          "OFFICIATING_REVISION_CONFLICT",
          "The board changed after the report was submitted",
        );
      }
      if (report.status === "SUBMITTED") {
        await tx.updateReport(report.id, { status: "CONFIRMING" });
        await tx.insertReportAction(report.id, {
          action: "CONFIRMING",
          actorUserId,
          reason: null,
          boardRevision: report.boardRevision,
          factsDigest: report.factsDigest,
          createdAt: now,
        });
      }
      const lineup = await tx.frozenLineup(tournamentMatchId);
      return { report, events, lineup };
    });
    if (!reserved) return this.state(actorUserId, tournamentId, tournamentMatchId);

    const { report, events, lineup } = reserved;
    try {
      await results!.apply({
        context: fixture.teamGameId
          ? { type: "TEAM_GAME", gameId: fixture.teamGameId }
          : { type: "TOURNAMENT", tournamentId, matchId: tournamentMatchId },
        homeScore: report.homeScore,
        awayScore: report.awayScore,
        reportRef: report.id,
        recordedByUserId: actorUserId,
        facts: officialFacts({
          lineup,
          events: effectiveMatchEvents(events),
          refereeUserId: report.submittedByUserId,
        }),
      });
    } catch (error) {
      // The result owner refused the write and rolled its transaction back. Return the report to
      // SUBMITTED so the review stays open with the refusal visible; a CONFIRMING report with no route forward would
      // otherwise be stranded. Infrastructure failures keep CONFIRMING, which a retry completes.
      if (results!.isRefusal(error)) {
        await this.store.transaction(async (tx) => {
          const board = await tx.lockBoard(tournamentId, tournamentMatchId);
          const current = await tx.findReport(board.id);
          if (current?.status === "CONFIRMING")
            await tx.updateReport(current.id, { status: "SUBMITTED" });
        });
      }
      throw error;
    }

    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const current = await tx.findReport(board.id);
      if (!current || current.status !== "CONFIRMING") return;
      await tx.updateReport(current.id, {
        status: "CONFIRMED",
        confirmedByUserId: actorUserId,
        confirmedAt: now,
      });
      await tx.insertReportAction(current.id, {
        action: "CONFIRMED",
        actorUserId,
        reason: null,
        boardRevision: current.boardRevision,
        factsDigest: current.factsDigest,
        createdAt: now,
      });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  /**
   * Review is open when the deployment enables confirmation, or for a fixture already kicked off under it. Turning new
   * tracked matches off therefore never strands a live fixture: its report can still be returned, resubmitted and
   * confirmed. Kickoff itself needs the flag (see `period`), so a fixture kicked off without it cannot exist.
   */
  private requireConfirmationFor(board: { kickedOffAt: Date | null }): OfficialResultWriter {
    const open = this.confirmation.enabled || board.kickedOffAt !== null;
    if (!open || !this.confirmation.results) {
      throw new OfficiatingError(
        "OFFICIATING_CONFIRMATION_NOT_ENABLED",
        "Official report confirmation is not enabled",
      );
    }
    return this.confirmation.results;
  }

  /** The report the reviewer saw: it must still exist and carry the same facts digest. */
  private async reviewedReport(
    tx: FixtureTx,
    board: BoardRow,
    factsDigest: string,
    expectedReportRevision?: number,
  ): Promise<ReportRow> {
    const report = await tx.findReport(board.id);
    if (!report) {
      throw new OfficiatingError(
        "OFFICIATING_INVALID_TRANSITION",
        "There is no official report to review",
      );
    }
    if (
      report.factsDigest !== factsDigest ||
      ((tx.assertReviewer || expectedReportRevision !== undefined) &&
        expectedReportRevision !== report.boardRevision)
    ) {
      throw new OfficiatingError(
        "OFFICIATING_REVISION_CONFLICT",
        "The report changed since it was reviewed",
      );
    }
    return report;
  }

  async recordEvent(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingEvent,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentId, tournamentMatchId);
      const now = tx.deviceCommandTime?.() ?? this.now();
      const reviewCorrection = Boolean(
        board.phase === "FULL_TIME" &&
        board.reviewDeadlineAt &&
        now < board.reviewDeadlineAt &&
        input.kind === "GOAL" &&
        input.correctsEventId,
      );
      await this.requireActiveOfficial(tx, board, actorUserId, now, reviewCorrection);
      await this.invalidateClosedDeviceReceipt(tx, board);

      // A retry of a recorded command returns that record. It must come from the current official and repeat the
      // same command; a reused key with different content is a conflict, never a silent overwrite.
      const existing = await tx.findEventByKey(board.id, input.commandKey);
      if (existing) {
        if (!sameCommand(existing, input)) {
          throw new OfficiatingError(
            "OFFICIATING_COMMAND_CONFLICT",
            "That command key was already used for a different event",
          );
        }
        return;
      }

      this.requireRevision(board, input.expectedRevision);
      if (board.pausedAt) {
        throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "Resume the match first");
      }
      if (!reviewCorrection) assertEventsAllowed(board);

      const side = input.side;
      const sideEntryId = side === "HOME" ? fixture.homeEntryId : fixture.awayEntryId;
      if (!sideEntryId) {
        throw new OfficiatingError(
          "OFFICIATING_PARTICIPANT_INVALID",
          "That side is not decided yet",
        );
      }

      // Eligibility is the frozen lineup, read under the lock. The events so far give the current field state.
      const frozen = toFrozen(await tx.frozenLineup(tournamentMatchId), fixture);
      const events = await tx.listEvents(board.id);
      const original =
        input.kind === "GOAL" && input.correctsEventId
          ? await tx.findEvent(board.id, input.correctsEventId)
          : null;
      if (
        input.kind === "GOAL" &&
        input.correctsEventId &&
        (!original ||
          original.kind !== "GOAL" ||
          original.correctsEventId ||
          original.side !== side)
      ) {
        throw new OfficiatingError(
          "OFFICIATING_EVENT_NOT_ALLOWED",
          "Choose an original goal for this side",
        );
      }
      const field = replayField(
        frozen,
        original ? events.filter((event) => event.revision < original.revision) : events,
      );

      let playerUserId: string | null = null;
      let incomingUserId: string | null = null;
      let cardKind: EventRow["cardKind"] = null;
      let foulEventId: string | null = null;

      if (input.kind === "SUB") {
        if (substitutionRemaining(board, events, side) === 0)
          throw new OfficiatingError(
            "OFFICIATING_SUBSTITUTION_INVALID",
            "This side has used its configured substitutions",
          );
        assertFrozenParticipant(field, side, input.playerUserId);
        assertFrozenParticipant(field, side, input.incomingUserId);
        assertSubstitution(field, side, input.playerUserId, input.incomingUserId);
        playerUserId = input.playerUserId;
        incomingUserId = input.incomingUserId;
      } else {
        playerUserId = input.playerUserId ?? null;
        const ownGoal = input.kind === "GOAL" && input.ownGoal;
        const playerSide = ownGoal ? (side === "HOME" ? "AWAY" : "HOME") : side;
        assertFrozenParticipant(field, playerSide, playerUserId);
        if (input.kind === "GOAL") {
          if (playerUserId && !field.onField[playerSide].has(playerUserId)) {
            throw new OfficiatingError(
              "OFFICIATING_PARTICIPANT_INVALID",
              "The scorer must be on the pitch",
            );
          }
          if (
            input.assistUserId &&
            (ownGoal ||
              !playerUserId ||
              input.assistUserId === playerUserId ||
              !field.onField[side].has(input.assistUserId))
          ) {
            throw new OfficiatingError(
              "OFFICIATING_PARTICIPANT_INVALID",
              "Choose a different player on the scoring side for the assist",
            );
          }
        }
        if (playerUserId && field.dismissed.has(playerUserId)) {
          throw new OfficiatingError(
            "OFFICIATING_EVENT_NOT_ALLOWED",
            "That player has been sent off",
          );
        }
      }

      if (input.kind === "CARD") {
        cardKind = input.cardKind;
        if (input.foulEventId) {
          const foul = await tx.findEvent(board.id, input.foulEventId);
          if (!foul || foul.kind !== "FOUL") {
            throw new OfficiatingError(
              "OFFICIATING_CARD_LINK_INVALID",
              "The linked foul was not found",
            );
          }
          // A card belongs to a foul on the same side against the same player; otherwise the link is wrong.
          if (foul.side !== side || foul.playerUserId !== playerUserId) {
            throw new OfficiatingError(
              "OFFICIATING_CARD_LINK_INVALID",
              "The card must name the same side and player as the linked foul",
            );
          }
          if (events.some((event) => event.kind === "CARD" && event.foulEventId === foul.id)) {
            // One foul carries at most one card, so the foul is counted once.
            throw new OfficiatingError(
              "OFFICIATING_EVENT_NOT_ALLOWED",
              "That foul already has a card",
            );
          }
          foulEventId = foul.id;
        }
      }

      const voidGoal = input.kind === "GOAL" && input.voidGoal === true;
      const goldenGoalReport = voidGoal ? await tx.findReport(board.id) : null;
      if (
        voidGoal &&
        (!reviewCorrection ||
          !original ||
          goldenGoalReport?.status !== "SUBMITTED" ||
          board.goldenGoalEventId !== original.id ||
          board.goldenGoalRemainingMs === null ||
          (original.periodNumber !== 3 && original.periodNumber !== 4) ||
          input.playerUserId ||
          input.assistUserId ||
          input.ownGoal)
      ) {
        throw new OfficiatingError(
          "OFFICIATING_INVALID_TRANSITION",
          "Only the decisive golden goal in review can be voided",
        );
      }
      const revision = board.revision + 1;
      const recorded = await tx.insertEvent(board.id, {
        commandKey: input.commandKey,
        kind: input.kind,
        side,
        playerUserId,
        incomingUserId,
        cardKind,
        foulEventId,
        ...(input.kind === "GOAL" && {
          ownGoal: input.ownGoal ?? false,
          assistUserId: input.assistUserId ?? null,
          correctsEventId: original?.id ?? null,
          voidGoal,
        }),
        periodNumber: original?.periodNumber ?? periodNumber(board.phase),
        clockSeconds: original?.clockSeconds ?? clockSecondsAt(board, now),
        revision,
        recordedByUserId: actorUserId,
        recordedAt: now,
      });
      if (voidGoal && goldenGoalReport && original) {
        const reason = JSON.stringify({
          kind: "GOLDEN_GOAL_VOIDED",
          goalEventId: original.id,
          correctionEventId: recorded.id,
          previousHomeScore: goldenGoalReport.homeScore,
          previousAwayScore: goldenGoalReport.awayScore,
          previousReviewDeadlineAt: board.reviewDeadlineAt?.toISOString(),
        });
        await tx.insertReportAction(goldenGoalReport.id, {
          action: "RETURNED",
          actorUserId,
          reason,
          boardRevision: revision,
          factsDigest: goldenGoalReport.factsDigest,
          createdAt: now,
        });
        await tx.updateReport(goldenGoalReport.id, {
          status: "RETURNED",
          returnReason: reason,
          returnedAt: now,
          returnedByUserId: actorUserId,
        });
        await tx.saveBoard(board.id, {
          phase: original.periodNumber === 3 ? "ET_FIRST_HALF" : "ET_SECOND_HALF",
          periodStartedAt: now,
          operationalDeadlineAt: new Date(now.getTime() + board.goldenGoalRemainingMs!),
          reviewDeadlineAt: null,
          goldenGoalEventId: null,
          goldenGoalRemainingMs: null,
          revision,
        });
      } else if (
        input.kind === "GOAL" &&
        !original &&
        isExtraTimeRunning(board.phase) &&
        board.rules?.extraTime?.mode === "GOLDEN_GOAL"
      ) {
        const stopped = board.stoppageStartedAt ? endStoppage(board, now) : board;
        const closedStoppage = await this.closeStoppageRecord(tx, board, now);
        const closed = await tx.saveBoard(board.id, {
          ...toPatch(fullTime(stopped, now, true)),
          ...closedStoppage,
          operationalDeadlineAt: null,
          goldenGoalRemainingMs: Math.max(
            0,
            (board.operationalDeadlineAt?.getTime() ?? now.getTime()) - now.getTime(),
          ),
          goldenGoalEventId: recorded.id,
          revision,
        });
        await this.openReview(tx, closed, fixture.competition, actorUserId, now);
      } else {
        await tx.saveBoard(board.id, { revision });
      }
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  private async findStoppageCommand(
    tx: FixtureTx,
    boardId: string,
    commandKey: string,
  ): Promise<{
    stoppage: StoppageRow;
    receipt: StoppageCommandReceipt;
  } | null> {
    for (const stoppage of await tx.listStoppages(boardId)) {
      const receipt = stoppage.commandReceipts.find((item) => item.commandKey === commandKey);
      if (receipt) return { stoppage, receipt };
    }
    return null;
  }

  /** Closes the interval record when an existing authorized flow also closes its running stopwatch. */
  private async closeStoppageRecord(
    tx: FixtureTx,
    board: BoardRow,
    endedAt: Date,
  ): Promise<Pick<BoardRow, "activeStoppageId" | "activeStoppageReason"> | Record<string, never>> {
    if (!board.stoppageStartedAt) return {};
    if (!board.activeStoppageId) {
      throw new OfficiatingError(
        "OFFICIATING_STOPPAGE_CONFLICT",
        "The active stoppage identity is unavailable",
      );
    }
    const stoppage = await tx.findStoppage(board.id, board.activeStoppageId);
    if (!stoppage || stoppage.endedAt) {
      throw new OfficiatingError(
        "OFFICIATING_STOPPAGE_CONFLICT",
        "The active stoppage record is unavailable",
      );
    }
    await tx.updateStoppage(stoppage.id, {
      reason: board.activeStoppageReason ?? stoppage.reason,
      endedAt,
      elapsedSeconds: activeStoppageSeconds(board, endedAt) ?? 0,
    });
    return { activeStoppageId: null, activeStoppageReason: null };
  }

  // ----- authorization helpers --------------------------------------------------------------------------------------

  private async requireFixture(
    viewerUserId: string | null,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<RefereeFixture> {
    const fixture = await this.fixtures.load(viewerUserId, tournamentId, tournamentMatchId);
    if (!fixture) {
      throw new OfficiatingError("OFFICIATING_FIXTURE_NOT_FOUND", "Fixture not found");
    }
    return fixture;
  }

  private async requireOrganizer(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<RefereeFixture> {
    const fixture = await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    if (!fixture.isOrganizer) {
      throw new OfficiatingError(
        "OFFICIATING_FORBIDDEN",
        "Only the authorized reviewer can manage this report",
      );
    }
    return fixture;
  }

  private async requireDeviceRecording(
    tx: FixtureTx,
    board: BoardRow,
    actorUserId: string,
    epoch: string,
    token: string,
  ) {
    const recording = await tx.findDeviceRecording(board.id, epoch);
    const expected = recording ? Buffer.from(recording.tokenDigest, "hex") : Buffer.alloc(32);
    const received = Buffer.from(createHash("sha256").update(token).digest("hex"), "hex");
    if (
      !recording ||
      recording.officialUserId !== actorUserId ||
      expected.length !== received.length ||
      !timingSafeEqual(expected, received)
    ) {
      throw new OfficiatingError(
        "OFFICIATING_FORBIDDEN",
        "This device is not authorized for the recording",
      );
    }
    return recording;
  }

  private mapDeviceTime(
    recording: { clientClockAnchor: Date; serverClockAnchor: Date },
    clientRecordedAt: Date,
  ): Date {
    const mapped = new Date(
      recording.serverClockAnchor.getTime() +
        (clientRecordedAt.getTime() - recording.clientClockAnchor.getTime()),
    );
    if (mapped < recording.serverClockAnchor) {
      throw new OfficiatingError(
        "OFFICIATING_DEVICE_CONFLICT",
        "The device command predates its authenticated recording epoch",
      );
    }
    return mapped;
  }

  private deviceReceipt(recording: {
    id: string;
    lastAcceptedSequence: number;
    lastAcknowledgedSequence: number;
    lastCommandBoardRevision: number;
    state: "DIRTY_UNCONFIRMED" | "SYNCED" | "CLOSED" | "OVERRIDDEN";
    closureSequence: number | null;
    closureBoardRevision: number | null;
  }): OfficiatingDeviceReceipt {
    return {
      epoch: recording.id,
      acceptedSequence: recording.lastAcceptedSequence,
      acknowledgedSequence: recording.lastAcknowledgedSequence,
      boardRevision: recording.lastCommandBoardRevision,
      syncState: recording.state,
      closureReceipt:
        recording.state === "CLOSED" &&
        recording.closureSequence !== null &&
        recording.closureBoardRevision !== null
          ? {
              epoch: recording.id,
              lastSequence: recording.closureSequence,
              boardRevision: recording.closureBoardRevision,
            }
          : null,
    };
  }

  private async hasResolvedDeviceEvidence(
    tx: FixtureTx,
    board: BoardRow,
    allowOverride = true,
  ): Promise<boolean> {
    const recording = await tx.latestDeviceRecording(board.id);
    if (!recording) return true;
    if (recording.state === "OVERRIDDEN") return allowOverride;
    if (
      recording.state !== "CLOSED" ||
      recording.closureSequence === null ||
      recording.closureBoardRevision === null ||
      recording.closedAt === null ||
      board.revision < recording.closureBoardRevision
    ) {
      return false;
    }
    return hasCurrentDeviceClosure(
      {
        epoch: recording.id,
        lastAcceptedSequence: recording.lastAcceptedSequence,
        lastAcknowledgedSequence: recording.lastAcknowledgedSequence,
        state: "SYNCED",
      },
      {
        epoch: recording.id,
        lastSequence: recording.closureSequence,
        boardRevision: recording.closureBoardRevision,
        closedAt: recording.closedAt!,
      },
      recording.closureBoardRevision,
    );
  }

  private async invalidateClosedDeviceReceipt(tx: FixtureTx, board: BoardRow): Promise<void> {
    if (tx.deviceCommandTime?.()) return;
    const recording = await tx.latestDeviceRecording(board.id);
    if (recording?.state === "DIRTY_UNCONFIRMED" || recording?.state === "SYNCED") {
      throw new OfficiatingError(
        "OFFICIATING_DEVICE_CONFLICT",
        "This fixture must be controlled through its original device recording",
      );
    }
    if (recording?.state === "CLOSED") {
      throw new OfficiatingError(
        "OFFICIATING_DEVICE_CONFLICT",
        "Prepare a new original-device recording epoch before recording another command",
      );
    }
  }

  private requireEnabled(board: BoardRow): void {
    if (!board.enabled) {
      throw new OfficiatingError(
        "OFFICIATING_NOT_ENABLED",
        "Referee Board is not enabled for this fixture",
      );
    }
  }

  private requireRevision(board: BoardRow, expected: number): void {
    if (board.revision !== expected) {
      throw new OfficiatingError(
        "OFFICIATING_REVISION_CONFLICT",
        "The fixture changed since you loaded it; reload before acting",
      );
    }
  }

  /** Only the current ACTIVE official may control the fixture. A pending appointment never grants control. */
  private async requireActiveOfficial(
    tx: FixtureTx,
    board: BoardRow,
    actorUserId: string,
    now = this.now(),
    allowReview = false,
  ): Promise<AssignmentRow> {
    this.requireEnabled(board);
    const open = await tx.openAssignment(board.id);
    if (!open || open.status !== "ACTIVE" || open.officialUserId !== actorUserId) {
      throw new OfficiatingError(
        "OFFICIATING_FORBIDDEN",
        "Only the active official can control this fixture",
      );
    }
    if (
      !allowReview &&
      (board.timedOutAt || (board.operationalDeadlineAt && board.operationalDeadlineAt <= now))
    ) {
      throw new OfficiatingError("OFFICIATING_INVALID_TRANSITION", "The Referee Card has expired");
    }
    return open;
  }

  // ----- read model ----------------------------------------------------------------------------------------------

  private async build(
    viewerUserId: string | null,
    fixture: RefereeFixture,
    snapshot: Awaited<ReturnType<RefereeBoardStore["readBoard"]>>,
    now: Date,
  ): Promise<OfficiatingState> {
    const { board, open, events, lineup, report, reportActions, deviceRecording, stoppageHistory } =
      snapshot;
    const clock: ClockState = board ?? EMPTY_CLOCK;
    const ledger = board?.shootoutLedger;
    const shootout =
      ledger &&
      deriveShootout(
        ledger,
        ledger.records.map((entry) => ({ id: entry.id, ...entry.action })),
      );
    const enabled = board?.enabled ?? false;
    const frozen = toFrozen(lineup, fixture);
    const field = replayField(frozen, events);

    const isActiveOfficial = open?.status === "ACTIVE" && open.officialUserId === viewerUserId;
    const isPendingOfficial =
      open?.status === "PENDING" && open.officialUserId === viewerUserId && !fixture.completed;
    const role = isActiveOfficial
      ? "OFFICIAL"
      : isPendingOfficial
        ? "PENDING_OFFICIAL"
        : fixture.isOrganizer
          ? "ORGANIZER"
          : "VIEWER";
    // Assignment identities and disciplinary facts are for the people running the board, not every viewer.
    const privileged = role !== "VIEWER";
    // Tournament spectators use the authorized team-level projection, not individual roster/attribution data.
    const teamOnly = !privileged && !fixture.teamGameId && !fixture.privateFixtureId;

    const preMatch =
      enabled && clock.phase === "READY" && !fixture.completed && !fixture.abandonedAt;
    const teamReadiness =
      preMatch && fixture.teamGameId && isActiveOfficial && viewerUserId
        ? await this.store.preMatchTeamRoster?.(fixture.teamGameId, viewerUserId, now)
        : undefined;
    const prepRoster = teamReadiness?.lineup ?? lineup;
    const teamOnlyPrivate = Boolean(fixture.privateFixtureId && prepRoster.length === 0);
    const rosterReady =
      teamOnlyPrivate ||
      [fixture.homeEntryId, fixture.awayEntryId].every(
        (entryId) =>
          entryId !== null &&
          prepRoster.some((row) => row.entryId === entryId && row.role === "STARTER"),
      );
    const contextReady = fixture.teamGameId
      ? teamReadiness?.ready === true
      : fixture.privateFixtureId
        ? fixture.privateConsentAttested === true
        : Boolean(fixture.playEventId) || fixture.tournamentStatus === "IN_PROGRESS";
    // One ordered rule. The first failing condition is the display reason; availability is "no reason".
    const kickoffBlockedBy: KickoffBlockReason | null =
      !preMatch || !isActiveOfficial
        ? null
        : !contextReady
          ? "CONTEXT_NOT_READY"
          : !(fixture.homeEntryId && fixture.awayEntryId)
            ? "ENTRIES_MISSING"
            : fixture.privateFixtureId && !rosterReady
              ? "ROSTER_NOT_READY"
              : !(this.confirmation.enabled || fixture.playEventId)
                ? "CONFIRMATION_DISABLED"
                : null;
    const kickoffAvailable = preMatch && isActiveOfficial && kickoffBlockedBy === null;

    const names = await this.store.displayNames(
      [
        ...(privileged && open ? [open.officialUserId] : []),
        ...(!teamOnly
          ? events.flatMap((event) => [
              event.playerUserId,
              event.incomingUserId,
              event.assistUserId,
            ])
          : []),
        ...(!teamOnly ? lineup.map((row) => row.userId) : []),
        ...(preMatch && isActiveOfficial ? prepRoster.map((row) => row.userId) : []),
        ...(privileged && report
          ? [
              report.submittedByUserId,
              report.returnedByUserId,
              report.confirmedByUserId,
              ...reportActions.map((action) => action.actorUserId),
            ]
          : []),
      ].filter((value): value is string => Boolean(value)),
      fixture.privateFixtureId,
    );

    const deadline = board?.operationalDeadlineAt;
    const expiredAt =
      board?.timedOutAt ??
      (clock.phase !== "FULL_TIME" && deadline && deadline <= now ? deadline : null);
    const asOf = fixture.abandonedAt ?? expiredAt ?? now;
    const elapsed = clockSecondsAt(clock, asOf);
    const periodOffset =
      clock.phase === "FIRST_HALF" || clock.phase === "HALF_TIME"
        ? 0
        : clock.phase === "SECOND_HALF" ||
            (clock.phase === "FULL_TIME" && !board?.extraTimeStartedAt)
          ? board?.regulationSecondHalfOffsetSeconds
          : isExtraTimeRunning(clock.phase) || clock.phase === "ET_HALF_TIME"
            ? board?.extraTimePeriodStartSeconds
            : null;
    const intervalEnd =
      clock.phase === "HALF_TIME"
        ? board?.halfTimeEndsAt
        : clock.phase === "ET_HALF_TIME"
          ? board?.extraTimeHalfTimeEndsAt
          : null;
    const stoppageElapsed =
      fixture.abandonedAt || expiredAt ? null : activeStoppageSeconds(clock, asOf);
    const score = goalsFor(effectiveMatchEvents(events));
    const effective = effectiveMatchEvents(events);
    const cautions = new Set<string>();
    const secondCautions = new Set<string>();
    for (const event of effective) {
      if (event.kind !== "CARD" || event.cardKind !== "YELLOW" || !event.playerUserId) continue;
      if (cautions.has(event.playerUserId)) secondCautions.add(event.id);
      cautions.add(event.playerUserId);
    }
    const visibleEvents =
      privileged || fixture.privateFixtureId
        ? effective
        : effective.filter((event) => event.kind === "GOAL" || event.kind === "SUB");
    const timeline = [...visibleEvents]
      .sort((a, b) => b.revision - a.revision)
      .map((event) => ({
        id: event.id,
        ownGoal: event.ownGoal ?? false,
        assistName: event.assistUserId ? (names.get(event.assistUserId) ?? null) : null,
        corrected: Boolean(event.correctsEventId),
        secondCaution: secondCautions.has(event.id),
        kind: event.kind,
        side: event.side,
        cardKind: event.cardKind,
        periodNumber: event.periodNumber,
        clockSeconds: event.clockSeconds,
        revision: event.revision,
        playerName: event.playerUserId ? (names.get(event.playerUserId) ?? null) : null,
        incomingName: event.incomingUserId ? (names.get(event.incomingUserId) ?? null) : null,
        playerUserId: privileged ? event.playerUserId : null,
        incomingUserId: privileged ? event.incomingUserId : null,
        ...(fixture.privateFixtureId && {
          externalPlayerId: event.playerUserId,
          externalIncomingId: event.incomingUserId,
          externalAssistId: event.assistUserId ?? null,
        }),
        commandKey: privileged ? event.commandKey : null,
        foulEventId: privileged ? event.foulEventId : null,
        recordedAt: event.recordedAt.toISOString(),
      }));

    const preparationToss = board?.preparation ? actualToss(board.preparation) : null;
    return {
      tournamentId: fixture.tournamentId,
      tournamentMatchId: fixture.tournamentMatchId,
      tournamentStatus: fixture.tournamentStatus,
      ...(fixture.isOrganizer &&
        !fixture.completed &&
        !board?.kickedOffAt &&
        !fixture.teamGameId &&
        !fixture.privateFixtureId && {
          appointmentCandidates: fixture.playEventId
            ? fixture.playAppointmentCandidates
            : await this.store.appointmentCandidates?.(
                [fixture.homeTeamId, fixture.awayTeamId].filter((id): id is string => id !== null),
              ),
        }),
      ...(fixture.playEventId && { playEventId: fixture.playEventId }),
      ...(fixture.competition && { competition: fixture.competition }),
      ...(fixture.privateFixtureId && {
        privateFixtureId: fixture.privateFixtureId,
      }),
      ...(fixture.teamGameId && {
        teamGameId: fixture.teamGameId,
        abandoned: Boolean(fixture.abandonedAt),
      }),
      fixture: {
        home: {
          name: fixture.homeName,
          entryId: fixture.homeEntryId,
          badgeUrl: fixture.homeBadgeUrl,
        },
        away: {
          name: fixture.awayName,
          entryId: fixture.awayEntryId,
          badgeUrl: fixture.awayBadgeUrl,
        },
        scheduledAt: fixture.scheduledAt?.toISOString() ?? null,
        venueLabel: fixture.venueLabel,
        completed: fixture.completed,
      },
      enabled,
      phase: clock.phase,
      periodNumber: periodNumber(clock.phase),
      clockSeconds: elapsed,
      ...(periodOffset != null && { periodElapsedSeconds: Math.max(0, elapsed - periodOffset) }),
      ...(intervalEnd &&
        !expiredAt && {
          intervalRemainingSeconds: Math.max(
            0,
            Math.ceil((intervalEnd.getTime() - now.getTime()) / 1000),
          ),
        }),
      clockRunning: clock.periodStartedAt !== null && !fixture.abandonedAt && !expiredAt,
      clockAnchorAt:
        fixture.abandonedAt || expiredAt ? null : (clock.periodStartedAt?.toISOString() ?? null),
      kickedOffAt: clock.kickedOffAt?.toISOString() ?? null,
      timedOutAt: expiredAt?.toISOString() ?? null,
      reviewDeadlineAt: board?.reviewDeadlineAt?.toISOString() ?? null,
      knockoutDecisionDeadlineAt: board?.knockoutDecisionDeadlineAt?.toISOString() ?? null,
      lastShootoutActivityAt: board?.lastShootoutActivityAt?.toISOString() ?? null,
      shootoutInterruptedAt: board?.shootoutInterruptedAt?.toISOString() ?? null,
      ...(privileged && {
        deviceEvidencePending: Boolean(
          deviceRecording &&
          deviceRecording.state !== "CLOSED" &&
          deviceRecording.state !== "OVERRIDDEN",
        ),
      }),
      pausedAt: board?.pausedAt?.toISOString() ?? null,
      ...(shootout &&
        ledger &&
        privileged && {
          penaltySeries: {
            initialKicks: ledger.initialKicks,
            goals: shootout.goals,
            counts: shootout.counts,
            nextSide: shootout.nextSide,
            eligible: shootout.eligible,
            nextKickers: shootout.nextKickers,
            winningSide: shootout.winningSide,
            lastKickId: shootout.kicks.at(-1)?.id ?? null,
            kicks: shootout.kicks,
            keepers: shootout.keepers,
            replacements: shootout.replacements,
          },
        }),
      rules: clock.rules,
      ...(privileged &&
        board?.preparation &&
        !preMatch && {
          ...(preparationToss && { matchToss: preparationToss }),
          ...(board.preparation.kitColours && {
            matchKitColours: board.preparation.kitColours,
          }),
        }),
      ...(board?.halfTimeEndsAt && { halfTimeEndsAt: board.halfTimeEndsAt.toISOString() }),
      ...(preMatch &&
        isActiveOfficial && {
          preparation: {
            officialAccepted: open?.status === "ACTIVE",
            rosterReady,
            kickoffAvailable,
            kickoffBlockedBy,
            templates: matchRuleTemplates(fixture),
            selectedTemplate: board?.preparation?.template ?? "STANDARD",
            savedRevision: board?.preparation?.revision ?? null,
            ...(board?.preparation?.kitColours && { kitColours: board.preparation.kitColours }),
            ...(fixture.extraTime && { extraTime: fixture.extraTime }),
            toss: board?.preparation ? actualToss(board.preparation) : null,
            roster: {
              HOME: preparationNames(prepRoster, fixture.homeEntryId, names),
              AWAY: preparationNames(prepRoster, fixture.awayEntryId, names),
            },
          },
        }),
      stoppage:
        stoppageElapsed === null || !clock.stoppageStartedAt || !board?.activeStoppageId
          ? null
          : {
              id: board.activeStoppageId,
              reason: board.activeStoppageReason ?? null,
              periodNumber: periodNumber(clock.phase),
              startedAt: clock.stoppageStartedAt.toISOString(),
              elapsedSeconds: stoppageElapsed,
            },
      stoppageHistory: stoppageHistory.map((item) => ({
        id: item.id,
        reason: item.reason,
        periodNumber: item.periodNumber,
        startedAt: item.startedAt.toISOString(),
        endedAt: item.endedAt?.toISOString() ?? null,
        elapsedSeconds:
          item.elapsedSeconds ?? (board?.activeStoppageId === item.id ? stoppageElapsed : null),
      })),
      stoppageTotals: {
        firstHalfSeconds: clock.firstHalfStoppageSeconds,
        secondHalfSeconds: clock.secondHalfStoppageSeconds,
        ...(board?.extraTimeStartedAt && {
          extraTimeFirstHalfSeconds: clock.extraTimeFirstHalfStoppageSeconds ?? 0,
          extraTimeSecondHalfSeconds: clock.extraTimeSecondHalfStoppageSeconds ?? 0,
        }),
      },
      announcedAddedMinutes: clock.announcedAddedMinutes,
      announcedAddedMinutesByPeriod: {
        firstHalf: clock.firstHalfAnnouncedAddedMinutes ?? null,
        secondHalf: clock.secondHalfAnnouncedAddedMinutes ?? null,
        extraTimeFirstHalf: clock.extraTimeFirstHalfAnnouncedAddedMinutes ?? null,
        extraTimeSecondHalf: clock.extraTimeSecondHalfAnnouncedAddedMinutes ?? null,
      },
      score,
      lineup: {
        home: teamOnly
          ? {
              frozen:
                fixture.homeEntryId !== null &&
                lineup.some((row) => row.entryId === fixture.homeEntryId),
              players: [],
            }
          : sideLineup(
              "HOME",
              fixture.homeEntryId,
              lineup,
              field,
              names,
              Boolean(fixture.privateFixtureId),
            ),
        away: teamOnly
          ? {
              frozen:
                fixture.awayEntryId !== null &&
                lineup.some((row) => row.entryId === fixture.awayEntryId),
              players: [],
            }
          : sideLineup(
              "AWAY",
              fixture.awayEntryId,
              lineup,
              field,
              names,
              Boolean(fixture.privateFixtureId),
            ),
      },
      revision: board?.revision ?? 0,
      assignment:
        open && privileged
          ? {
              id: open.id,
              status: open.status,
              officialUserId: open.officialUserId,
              officialName: names.get(open.officialUserId) ?? null,
            }
          : null,
      viewer: {
        role,
        canControl:
          role === "OFFICIAL" &&
          enabled &&
          !fixture.abandonedAt &&
          !fixture.completed &&
          clock.phase !== "FULL_TIME" &&
          !board?.timedOutAt &&
          (!board?.operationalDeadlineAt || board.operationalDeadlineAt > now),
        canKickoff: kickoffAvailable,
        canCorrectReview:
          role === "OFFICIAL" &&
          !fixture.abandonedAt &&
          !fixture.completed &&
          Boolean(board?.reviewDeadlineAt && board.reviewDeadlineAt > now),
        canRecordExtraTimeShootout:
          role === "OFFICIAL" &&
          fixture.competition === "KNOCKOUT" &&
          !fixture.completed &&
          Boolean(
            board?.extraTimeStartedAt &&
            board.knockoutDecisionDeadlineAt &&
            (!report || report.status === "RETURNED"),
          ),
        canStartShootout:
          role === "OFFICIAL" &&
          fixture.competition === "KNOCKOUT" &&
          !fixture.completed &&
          Boolean(
            board?.knockoutDecisionDeadlineAt &&
            !ledger &&
            (board.extraTimeStartedAt || board.knockoutDecisionDeadlineAt > now),
          ),
        canEditShootout:
          role === "OFFICIAL" &&
          !fixture.completed &&
          Boolean(
            ledger &&
            (!shootout?.winningSide ||
              (report?.status === "SUBMITTED" &&
                board?.reviewDeadlineAt &&
                board.reviewDeadlineAt > now)),
          ),
        canStartExtraTime:
          role === "OFFICIAL" &&
          fixture.competition === "KNOCKOUT" &&
          !fixture.completed &&
          Boolean(
            board?.rules?.extraTime &&
            !board.extraTimeStartedAt &&
            board.knockoutDecisionDeadlineAt &&
            board.knockoutDecisionDeadlineAt > now &&
            !report,
          ),
        ...(role === "OFFICIAL" &&
          board?.goldenGoalEventId &&
          report?.status === "SUBMITTED" &&
          board.reviewDeadlineAt &&
          board.reviewDeadlineAt > now && {
            canVoidGoldenGoal: board.goldenGoalEventId,
          }),
        canAnnounceWinner:
          role === "OFFICIAL" &&
          !fixture.abandonedAt &&
          !fixture.completed &&
          Boolean(
            (board?.knockoutDecisionDeadlineAt && board.knockoutDecisionDeadlineAt > now) ||
            (report?.status === "SUBMITTED" &&
              report.advancementWinnerSide &&
              report.advancementMethod &&
              report.factsDigest !== eventLogDigest(events)),
          ),
        canSealReport:
          role === "OFFICIAL" &&
          !fixture.abandonedAt &&
          !fixture.completed &&
          report?.status === "SUBMITTED" &&
          Boolean(board?.reviewDeadlineAt || board?.timedOutAt),
        canManage: fixture.isOrganizer && !fixture.teamGameId && !fixture.completed,
        canReviewReport: false,
        canActivate:
          fixture.isOrganizer &&
          !fixture.teamGameId &&
          !fixture.completed &&
          (this.confirmation.enabled || Boolean(fixture.playEventId)),
      },
      // The report is an official record: only the people running the board see it.
      report:
        privileged && report
          ? {
              ...(fixture.playEventId && { id: report.id }),
              submittedAt: report.submittedAt.toISOString(),
              submittedByName: names.get(report.submittedByUserId) ?? null,
              boardRevision: report.boardRevision,
              homeScore: report.homeScore,
              awayScore: report.awayScore,
              shootout:
                report.homePenalties != null && report.awayPenalties != null
                  ? { home: report.homePenalties, away: report.awayPenalties }
                  : null,
              firstHalfStoppageSeconds: report.firstHalfStoppageSeconds,
              secondHalfStoppageSeconds: report.secondHalfStoppageSeconds,
              eventCount: report.eventCount,
              factsDigest: report.factsDigest,
              advancement:
                report.advancementMethod && report.advancementWinnerSide
                  ? {
                      winnerSide: report.advancementWinnerSide,
                      method: report.advancementMethod,
                      evidence: Object.fromEntries(
                        Object.entries(report.advancementEvidence ?? {}).filter(
                          ([key]) => key !== "actorUserId",
                        ),
                      ),
                    }
                  : null,
              status: report.status,
              returnReason: report.returnReason,
              confirmedByName: report.confirmedByUserId
                ? (names.get(report.confirmedByUserId) ?? null)
                : null,
              confirmedAt: report.confirmedAt?.toISOString() ?? null,
              history: reportActions.map((action) => ({
                action: action.action,
                actorName: action.actorUserId ? (names.get(action.actorUserId) ?? null) : null,
                reason: action.reason,
                boardRevision: action.boardRevision,
                createdAt: action.createdAt.toISOString(),
              })),
            }
          : null,
      timeline,
    };
  }
}

// ----- helpers ----------------------------------------------------------------------------------------------------

/** A digest of the event log as stored: any later change to a recorded event changes it. */
function eventLogDigest(events: ReadonlyArray<EventRow>): string {
  const canonical = events.map((event) => [
    event.revision,
    event.commandKey,
    event.kind,
    event.side,
    event.playerUserId,
    event.incomingUserId,
    event.cardKind,
    event.foulEventId,
    event.periodNumber,
    event.clockSeconds,
    ...(event.voidGoal ? [true] : []),
    ...(event.ownGoal || event.assistUserId || event.correctsEventId
      ? [event.ownGoal ?? false, event.assistUserId ?? null, event.correctsEventId ?? null]
      : []),
  ]);
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function substitutionRemaining(
  board: BoardRow,
  events: readonly EventRow[],
  side: "HOME" | "AWAY",
): number | undefined {
  const rules = board.rules?.extraTime;
  if (rules?.substitutionLimit === undefined) return undefined;
  const additional = board.extraTimeStartedAt && rules.additionalSubstitution ? 1 : 0;
  const used = events.filter((event) => event.kind === "SUB" && event.side === side).length;
  return Math.max(0, rules.substitutionLimit + additional - used);
}

function toPatch(state: ClockState): Partial<Omit<BoardRow, "id">> {
  return {
    rules: state.rules,
    phase: state.phase,
    periodStartedAt: state.periodStartedAt,
    elapsedBeforePeriodSeconds: state.elapsedBeforePeriodSeconds,
    kickedOffAt: state.kickedOffAt,
    stoppageStartedAt: state.stoppageStartedAt,
    firstHalfStoppageSeconds: state.firstHalfStoppageSeconds,
    secondHalfStoppageSeconds: state.secondHalfStoppageSeconds,
    extraTimeFirstHalfStoppageSeconds: state.extraTimeFirstHalfStoppageSeconds ?? 0,
    extraTimeSecondHalfStoppageSeconds: state.extraTimeSecondHalfStoppageSeconds ?? 0,
    announcedAddedMinutes: state.announcedAddedMinutes,
    firstHalfAnnouncedAddedMinutes: state.firstHalfAnnouncedAddedMinutes ?? null,
    secondHalfAnnouncedAddedMinutes: state.secondHalfAnnouncedAddedMinutes ?? null,
    extraTimeFirstHalfAnnouncedAddedMinutes: state.extraTimeFirstHalfAnnouncedAddedMinutes ?? null,
    extraTimeSecondHalfAnnouncedAddedMinutes:
      state.extraTimeSecondHalfAnnouncedAddedMinutes ?? null,
    revision: state.revision,
  };
}

function stoppageCommandReceipt(
  commandKey: string,
  command: StoppageCommandKind,
  payloadDigest: string,
): StoppageCommandReceipt {
  return { commandKey, command, payloadDigest };
}

function parseDeviceRecoveryPublicKey(encoded: string) {
  try {
    const key = createPublicKey({
      key: Buffer.from(encoded, "base64url"),
      format: "der",
      type: "spki",
    });
    const canonical = (key.export({ format: "der", type: "spki" }) as Buffer).toString("base64url");
    if (
      key.asymmetricKeyType !== "rsa" ||
      (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048 ||
      canonical !== encoded
    ) {
      throw new Error("Unsupported recovery key");
    }
    return { key, encoded: canonical };
  } catch {
    throw new OfficiatingError("OFFICIATING_DEVICE_CONFLICT", "The device recovery key is invalid");
  }
}

/** Maps Tournament's lineup rows to sides by entry. A lineup row for neither side of the fixture is ignored. */
function toFrozen(rows: readonly LineupRow[], fixture: RefereeFixture): FrozenPlayer[] {
  const frozen: FrozenPlayer[] = [];
  for (const row of rows) {
    const side: LineupSide | null =
      row.entryId === fixture.homeEntryId
        ? "HOME"
        : row.entryId === fixture.awayEntryId
          ? "AWAY"
          : null;
    if (side) frozen.push({ userId: row.userId, side, role: row.role });
  }
  return frozen;
}

function sideLineup(
  side: LineupSide,
  entryId: string | null,
  rows: readonly LineupRow[],
  field: ReturnType<typeof replayField>,
  names: ReadonlyMap<string, string>,
  privateFixture = false,
) {
  const players = rows
    .filter((row) => entryId !== null && row.entryId === entryId)
    .map((row) => ({
      userId: row.userId,
      ...(privateFixture && { externalPlayerId: row.userId }),
      name: names.get(row.userId) ?? null,
      role: row.role,
      onField: field.onField[side].has(row.userId),
      dismissed: field.dismissed.has(row.userId),
    }));
  return { frozen: players.length > 0, players };
}

function preparationNames(
  rows: readonly LineupRow[],
  entryId: string | null,
  names: ReadonlyMap<string, string>,
) {
  return rows
    .filter((row) => row.entryId === entryId)
    .map((row) => ({
      name: names.get(row.userId) ?? null,
      role: row.role,
    }));
}

/** Whether a stored event is the same command as a retried request. */
function sameCommand(stored: EventRow, input: OfficiatingEvent): boolean {
  if (stored.kind !== input.kind || stored.side !== input.side) return false;
  const incoming = input.kind === "SUB" ? input.incomingUserId : null;
  const card = input.kind === "CARD" ? input.cardKind : null;
  const foul = input.kind === "CARD" ? (input.foulEventId ?? null) : null;
  return (
    stored.playerUserId === (input.playerUserId ?? null) &&
    stored.incomingUserId === incoming &&
    stored.cardKind === card &&
    stored.foulEventId === foul &&
    (input.kind !== "GOAL" ||
      ((stored.ownGoal ?? false) === (input.ownGoal ?? false) &&
        (stored.assistUserId ?? null) === (input.assistUserId ?? null) &&
        (stored.correctsEventId ?? null) === (input.correctsEventId ?? null) &&
        Boolean(stored.voidGoal) === Boolean(input.voidGoal)))
  );
}
