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
} from "@hooma/contracts/officiating";
import {
  EMPTY_CLOCK,
  activeStoppageSeconds,
  announceAddedTime,
  assertEventsAllowed,
  clockSecondsAt,
  endFirstPeriod,
  endStoppage,
  fullTime,
  goalsFor,
  kickoff,
  startSecondHalf,
  startStoppage,
  type ClockState,
} from "../domain/match-clock.js";
import { OfficiatingError } from "../domain/officiating-error.js";
import type {
  AssignmentRow,
  BoardRow,
  EventRow,
  FixtureTx,
  RefereeBoardStore,
  RefereeFixture,
  RefereeFixturePort,
  RefereeRosterPort,
} from "./referee-board.store.js";

type Clock = () => Date;

/**
 * The Referee Board. The fixture owner (Tournament) keeps identity and result authority; this service owns only
 * officiating state: the assignment, the authoritative clock anchor, the stoppage stopwatch and the event log.
 * Every mutation locks the fixture's board row, checks the caller's current authority and the expected revision,
 * and returns the authoritative state after commit. Nothing is written to TournamentMatch here.
 */
export class RefereeBoardService {
  constructor(
    private readonly store: RefereeBoardStore,
    private readonly fixtures: RefereeFixturePort,
    private readonly roster: RefereeRosterPort,
    private readonly now: Clock = () => new Date(),
  ) {}

  async state(
    viewerUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireFixture(viewerUserId, tournamentId, tournamentMatchId);
    const { board, open, events } = await this.store.readBoard(tournamentMatchId);
    return this.build(viewerUserId, fixture, board, open, events, this.now());
  }

  // ----- organizer: optional referee mode -------------------------------------------------------------------------

  async setActivation(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingActivation,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireOrganizer(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentMatchId);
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
      await tx.saveBoard(board.id, { enabled: input.enabled, revision: board.revision + 1 });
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
      const board = await tx.lockBoard(tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      this.requireEnabled(board);
      if (input.mode === "APPOINT" && !(await tx.userExists(input.officialUserId))) {
        throw new OfficiatingError(
          "OFFICIATING_OFFICIAL_NOT_FOUND",
          "That HOOMA user does not exist",
        );
      }
      if (board.phase !== "READY") {
        // Live replacement needs a policy decision (Plan A §E). It is isolated here and not improvised.
        throw new OfficiatingError(
          "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE",
          "An official cannot be replaced after kickoff yet",
        );
      }
      if (await tx.openAssignment(board.id)) {
        throw new OfficiatingError(
          "OFFICIATING_ASSIGNMENT_CONFLICT",
          "Revoke the current appointment before appointing another official",
        );
      }
      const self = input.mode === "SELF";
      const officialUserId = self ? actorUserId : input.officialUserId;
      await tx.createAssignment(board.id, {
        officialUserId,
        appointedByUserId: actorUserId,
        // The organizer officiates their own game without a separate acceptance; an external appointee must accept.
        status: self ? "ACTIVE" : "PENDING",
        respondedAt: self ? now : null,
      });
      await tx.saveBoard(board.id, { revision: board.revision + 1 });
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
      const board = await tx.lockBoard(tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      if (board.phase !== "READY") {
        throw new OfficiatingError(
          "OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE",
          "An official cannot be removed after kickoff yet",
        );
      }
      const open = await tx.openAssignment(board.id);
      if (!open)
        throw new OfficiatingError("OFFICIATING_ASSIGNMENT_CONFLICT", "No appointment to revoke");
      await tx.setAssignmentStatus(open.id, "REVOKED", now, null);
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
      const board = await tx.lockBoard(tournamentMatchId);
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
      }
      await tx.saveBoard(board.id, { revision: board.revision + 1 });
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
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      await this.requireActiveOfficial(tx, board, actorUserId);
      let next: ClockState;
      if (input.command === "KICKOFF") {
        const ready =
          Boolean(fixture.homeEntryId && fixture.awayEntryId) &&
          fixture.tournamentStatus === "IN_PROGRESS" &&
          !fixture.completed;
        next = kickoff(board, now, ready);
      } else if (input.command === "END_FIRST_PERIOD") {
        next = endFirstPeriod(board, now);
      } else if (input.command === "START_SECOND_HALF") {
        next = startSecondHalf(board, now);
      } else {
        next = fullTime(board, now);
      }
      await tx.saveBoard(board.id, toPatch(next));
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  async stoppage(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingStoppage,
  ): Promise<OfficiatingState> {
    await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      await this.requireActiveOfficial(tx, board, actorUserId);
      const next = input.command === "START" ? startStoppage(board, now) : endStoppage(board, now);
      await tx.saveBoard(board.id, toPatch(next));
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
      const board = await tx.lockBoard(tournamentMatchId);
      this.requireRevision(board, input.expectedRevision);
      await this.requireActiveOfficial(tx, board, actorUserId);
      await tx.saveBoard(board.id, toPatch(announceAddedTime(board, input.minutes)));
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  async recordEvent(
    actorUserId: string,
    tournamentId: string,
    tournamentMatchId: string,
    input: OfficiatingEvent,
  ): Promise<OfficiatingState> {
    const fixture = await this.requireFixture(actorUserId, tournamentId, tournamentMatchId);
    const now = this.now();
    await this.store.transaction(async (tx) => {
      const board = await tx.lockBoard(tournamentMatchId);
      // A retried command returns the stored event; it is never recorded twice.
      const existing = await tx.findEventByKey(board.id, input.commandKey);
      if (existing) return;
      this.requireRevision(board, input.expectedRevision);
      await this.requireActiveOfficial(tx, board, actorUserId);
      assertEventsAllowed(board);

      const side = input.side;
      const teamId = side === "HOME" ? fixture.homeTeamId : fixture.awayTeamId;
      if (!teamId) {
        throw new OfficiatingError(
          "OFFICIATING_PARTICIPANT_INVALID",
          "That side is not decided yet",
        );
      }
      const eligible = await this.roster.activePlayerIds(teamId);
      const requirePlayer = async (userId: string | null) => {
        if (userId && !eligible.has(userId)) {
          throw new OfficiatingError(
            "OFFICIATING_PARTICIPANT_INVALID",
            "That player is not an active member of this side",
          );
        }
      };

      let playerUserId: string | null = null;
      let incomingUserId: string | null = null;
      let cardKind: EventRow["cardKind"] = null;
      let foulEventId: string | null = null;

      if (input.kind === "SUB") {
        await requirePlayer(input.playerUserId);
        await requirePlayer(input.incomingUserId);
        playerUserId = input.playerUserId;
        incomingUserId = input.incomingUserId;
      } else {
        playerUserId = input.playerUserId ?? null;
        await requirePlayer(playerUserId);
      }

      if (input.kind === "CARD") {
        cardKind = input.cardKind;
        if (input.foulEventId) {
          const foul = await tx.findEvent(board.id, input.foulEventId);
          if (!foul || foul.kind !== "FOUL") {
            throw new OfficiatingError(
              "OFFICIATING_EVENT_NOT_ALLOWED",
              "The linked foul was not found",
            );
          }
          const events = await tx.listEvents(board.id);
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

      const next = { ...board, revision: board.revision + 1 };
      await tx.insertEvent(board.id, {
        commandKey: input.commandKey,
        kind: input.kind,
        side,
        playerUserId,
        incomingUserId,
        cardKind,
        foulEventId,
        periodNumber: periodNumberFor(board),
        clockSeconds: clockSecondsAt(board, now),
        revision: next.revision,
        recordedByUserId: actorUserId,
        recordedAt: now,
      });
      await tx.saveBoard(board.id, { revision: next.revision });
    });
    return this.state(actorUserId, tournamentId, tournamentMatchId);
  }

  // ----- authorization helpers --------------------------------------------------------------------------------------

  private async requireFixture(
    viewerUserId: string,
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
        "Only the organizer can manage officiating",
      );
    }
    return fixture;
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
  ): Promise<AssignmentRow> {
    this.requireEnabled(board);
    const open = await tx.openAssignment(board.id);
    if (!open || open.status !== "ACTIVE" || open.officialUserId !== actorUserId) {
      throw new OfficiatingError(
        "OFFICIATING_FORBIDDEN",
        "Only the active official can control this fixture",
      );
    }
    return open;
  }

  // ----- read model ----------------------------------------------------------------------------------------------

  private async build(
    viewerUserId: string,
    fixture: RefereeFixture,
    board: BoardRow | null,
    open: AssignmentRow | null,
    events: readonly EventRow[],
    now: Date,
  ): Promise<OfficiatingState> {
    const clock: ClockState = board ?? EMPTY_CLOCK;
    const enabled = board?.enabled ?? false;
    const names = await this.store.displayNames(
      [
        ...(open ? [open.officialUserId] : []),
        ...events.flatMap((event) => [event.playerUserId, event.incomingUserId]),
      ].filter((value): value is string => Boolean(value)),
    );

    const isActiveOfficial = open?.status === "ACTIVE" && open.officialUserId === viewerUserId;
    const isPendingOfficial = open?.status === "PENDING" && open.officialUserId === viewerUserId;
    const role = isActiveOfficial
      ? "OFFICIAL"
      : isPendingOfficial
        ? "PENDING_OFFICIAL"
        : fixture.isOrganizer
          ? "ORGANIZER"
          : "VIEWER";

    const stoppageElapsed = activeStoppageSeconds(clock, now);
    const score = goalsFor(events);
    const timeline = [...events]
      .sort((a, b) => b.revision - a.revision)
      .map((event) => ({
        id: event.id,
        kind: event.kind,
        side: event.side,
        cardKind: event.cardKind,
        periodNumber: event.periodNumber,
        clockSeconds: event.clockSeconds,
        revision: event.revision,
        playerName: event.playerUserId ? (names.get(event.playerUserId) ?? null) : null,
        incomingName: event.incomingUserId ? (names.get(event.incomingUserId) ?? null) : null,
        foulEventId: event.foulEventId,
        recordedAt: event.recordedAt.toISOString(),
      }));

    return {
      tournamentId: fixture.tournamentId,
      tournamentMatchId: fixture.tournamentMatchId,
      tournamentStatus: fixture.tournamentStatus,
      fixture: {
        home: { name: fixture.homeName, entryId: fixture.homeEntryId },
        away: { name: fixture.awayName, entryId: fixture.awayEntryId },
        scheduledAt: fixture.scheduledAt?.toISOString() ?? null,
        venueLabel: fixture.venueLabel,
        completed: fixture.completed,
      },
      enabled,
      phase: clock.phase,
      periodNumber: clock.phase === "SECOND_HALF" || clock.phase === "FULL_TIME" ? 2 : 1,
      clockSeconds: clockSecondsAt(clock, now),
      clockRunning: clock.periodStartedAt !== null,
      clockAnchorAt: clock.periodStartedAt?.toISOString() ?? null,
      kickedOffAt: clock.kickedOffAt?.toISOString() ?? null,
      stoppage:
        stoppageElapsed === null || !clock.stoppageStartedAt
          ? null
          : {
              startedAt: clock.stoppageStartedAt.toISOString(),
              accumulatedSeconds: clock.stoppageSeconds + stoppageElapsed,
            },
      announcedAddedMinutes: clock.announcedAddedMinutes,
      score,
      revision: board?.revision ?? 0,
      assignment: open
        ? {
            id: open.id,
            status: open.status,
            officialUserId: open.officialUserId,
            officialName: names.get(open.officialUserId) ?? null,
          }
        : null,
      viewer: {
        role,
        canControl: role === "OFFICIAL" && enabled,
        canManage: fixture.isOrganizer,
      },
      timeline,
    };
  }
}

function toPatch(state: ClockState): Partial<Omit<BoardRow, "id" | "tournamentMatchId">> {
  return {
    phase: state.phase,
    periodStartedAt: state.periodStartedAt,
    elapsedBeforePeriodSeconds: state.elapsedBeforePeriodSeconds,
    kickedOffAt: state.kickedOffAt,
    stoppageStartedAt: state.stoppageStartedAt,
    stoppageSeconds: state.stoppageSeconds,
    announcedAddedMinutes: state.announcedAddedMinutes,
    revision: state.revision,
  };
}

function periodNumberFor(board: ClockState): number {
  return board.phase === "SECOND_HALF" || board.phase === "FULL_TIME" ? 2 : 1;
}
