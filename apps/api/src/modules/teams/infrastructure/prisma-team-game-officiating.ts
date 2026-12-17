import type {
  MatchRefereeCandidate,
  TeamGameOfficiatingSetup,
  TeamGameOfficiatingSetupState,
} from "@hooma/contracts/officiating";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type { Prisma, PrismaClient } from "@hooma/database";
import { TeamError } from "../domain/team-error.js";
import {
  frozenTeamGameRoster,
  lockTeamGame,
  readOfficiatingLineups,
} from "./team-game-officiating-roster.js";

type Tx = Prisma.TransactionClient;

/** The existing Board supplies these capabilities in the shared TeamGame transaction. */
export interface TeamGameBoardSetupPort {
  snapshot(
    tx: Tx,
    gameId: string,
  ): Promise<{
    started: boolean;
    inReview: boolean;
    reportStatus: string | null;
  } | null>;
  eligible(tx: Tx, userId: string): Promise<boolean>;
  resolveUsername(tx: Tx, username: string): Promise<string | null>;
  candidates(teamIds: readonly string[]): Promise<MatchRefereeCandidate[]>;
  appoint(tx: Tx, gameId: string, referee: string | null, actor: string, now: Date): Promise<void>;
}

const gameSelect = {
  id: true,
  format: true,
  kind: true,
  status: true,
  scheduledAt: true,
  venueName: true,
  homeTeamId: true,
  awayTeamId: true,
  challengeId: true,
  homeTeam: { select: { name: true, badgeUrl: true } },
  awayTeam: { select: { name: true, badgeUrl: true } },
  officiatingAgreement: true,
} as const;
type Game = Prisma.TeamGameGetPayload<{ select: typeof gameSelect }>;

const notFound = () => new TeamError(404, "TEAM_GAME_NOT_FOUND", "Challenge match not found");
function refuse(message: string): never {
  throw new TeamError(409, "TEAM_GAME_OFFICIATING_CONFLICT", message);
}
function forbidden(): never {
  throw new TeamError(403, "TEAM_GAME_OFFICIATING_FORBIDDEN", "You cannot officiate this match");
}

async function challengeGame(tx: Tx, id: string): Promise<Game> {
  const game = await tx.teamGame.findUnique({
    where: { id },
    select: gameSelect,
  });
  if (
    !game ||
    game.kind !== "CHALLENGE" ||
    !game.challengeId ||
    game.homeTeamId === game.awayTeamId
  )
    throw notFound();
  return game;
}

async function coachedSides(tx: Tx, game: Game, userId: string): Promise<TeamGameSide[]> {
  const teams = await tx.team.findMany({
    where: {
      id: { in: [game.homeTeamId, game.awayTeamId] },
      status: "ACTIVE",
      responsibilities: { some: { userId, role: "COACH", revokedAt: null } },
    },
    select: { id: true },
  });
  return teams.map(({ id }) => (id === game.homeTeamId ? "HOME" : "AWAY"));
}

async function viewerFor(tx: Tx, game: Game, userId: string) {
  const sides = await coachedSides(tx, game, userId);
  const agreement = game.officiatingAgreement;
  const referee = agreement?.refereeUserId === userId;
  const reviewer = agreement?.reviewerUserId === userId && sides.length === 0;
  if (!sides.length && !referee && !reviewer) throw notFound();
  return {
    coachSide: sides.length === 1 ? sides[0]! : null,
    referee,
    reviewer,
  };
}

export class PrismaTeamGameOfficiating {
  constructor(
    private readonly db: PrismaClient,
    private readonly board: TeamGameBoardSetupPort,
    private readonly enabled: boolean,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async fixture(viewerId: string, gameId: string) {
    try {
      const game = await challengeGame(this.db, gameId);
      const viewer = await viewerFor(this.db, game, viewerId);
      return { game, reviewer: viewer.reviewer };
    } catch (error) {
      if (error instanceof TeamError && error.statusCode === 404) return null;
      throw error;
    }
  }

  async lockBoardOwner(tx: Tx, gameId: string) {
    const status = await lockTeamGame(tx, gameId);
    if (!status) throw notFound();
    if (status !== "CONFIRMED" && status !== "COMPLETED") refuse("This match is closed");
  }

  async assertReviewer(tx: Tx, gameId: string, actor: string) {
    const game = await challengeGame(tx, gameId);
    if (!(await viewerFor(tx, game, actor)).reviewer) forbidden();
  }

  async releaseDeclinedAppointment(tx: Tx, gameId: string) {
    await tx.teamGameOfficiatingAgreement.update({
      where: { gameId },
      data: {
        homeApprovedBy: null,
        awayApprovedBy: null,
        homeReadyDigest: null,
        awayReadyDigest: null,
        revision: { increment: 1 },
      },
    });
  }

  async lineup(tx: Tx, gameId: string) {
    const agreement = await tx.teamGameOfficiatingAgreement.findUnique({
      where: { gameId },
      select: { frozenRoster: true },
    });
    return frozenTeamGameRoster(agreement?.frozenRoster ?? null).map(({ side, ...row }) => ({
      ...row,
      entryId: side,
    }));
  }

  private async kickoffRoster(
    tx: Tx,
    game: Game,
    officialId: string,
    now: Date,
    currentLineups?: Awaited<ReturnType<typeof readOfficiatingLineups>>,
  ) {
    const agreement = game.officiatingAgreement;
    if (
      !agreement ||
      agreement.refereeUserId !== officialId ||
      !agreement.homeApprovedBy ||
      !agreement.awayApprovedBy ||
      agreement.frozenRoster ||
      game.status !== "CONFIRMED" ||
      !game.scheduledAt ||
      game.scheduledAt > now
    ) {
      refuse("Both coaches must approve before the scheduled match can start");
    }
    const [home, away, reviewer, lineups] = await Promise.all([
      coachedSides(tx, game, agreement.homeApprovedBy),
      coachedSides(tx, game, agreement.awayApprovedBy),
      coachedSides(tx, game, agreement.reviewerUserId),
      currentLineups ?? readOfficiatingLineups(tx, game),
    ]);
    if (
      home.length !== 1 ||
      home[0] !== "HOME" ||
      away.length !== 1 ||
      away[0] !== "AWAY" ||
      reviewer.length ||
      !(await this.board.eligible(tx, officialId)) ||
      !(await this.board.eligible(tx, agreement.reviewerUserId))
    ) {
      refuse("Coaches must reconfirm eligible match officials and approvals");
    }
    if (
      !lineups.HOME ||
      !lineups.AWAY ||
      lineups.HOME.digest !== agreement.homeReadyDigest ||
      lineups.AWAY.digest !== agreement.awayReadyDigest
    ) {
      refuse("Both coaches must confirm their current eligible published lineup");
    }
    return [...lineups.HOME.players, ...lineups.AWAY.players];
  }

  async preMatch(db: Tx, gameId: string, actor: string, now: Date) {
    const game = await challengeGame(db, gameId);
    if (game.officiatingAgreement?.refereeUserId !== actor) return { lineup: [], ready: false };
    const lineups = await readOfficiatingLineups(db, game);
    let ready = false;
    try {
      await this.kickoffRoster(db, game, actor, now, lineups);
      ready = true;
    } catch (error) {
      if (!(error instanceof TeamError && error.statusCode === 409)) throw error;
    }
    const lineup = [...(lineups.HOME?.players ?? []), ...(lineups.AWAY?.players ?? [])].map(
      ({ side, ...row }) => ({ ...row, entryId: side }),
    );
    return { lineup, ready };
  }

  async freezeAtKickoff(tx: Tx, gameId: string, officialId: string, now: Date) {
    const game = await challengeGame(tx, gameId);
    const roster = await this.kickoffRoster(tx, game, officialId, now);
    await tx.teamGameOfficiatingAgreement.update({
      where: { gameId },
      data: { frozenRoster: roster, revision: { increment: 1 } },
    });
    return roster.map(({ side, ...row }) => ({ ...row, entryId: side }));
  }

  async state(actor: string, gameId: string): Promise<TeamGameOfficiatingSetupState> {
    const game = await challengeGame(this.db, gameId);
    const { coachSide, reviewer, referee } = await viewerFor(this.db, game, actor);
    const agreement = game.officiatingAgreement;
    const started = Boolean(agreement?.frozenRoster);
    const open = game.status === "CONFIRMED";
    const inReview =
      open && started && Boolean((await this.board.snapshot(this.db, gameId))?.inReview);
    const lineups =
      open && !started && agreement?.homeApprovedBy && agreement.awayApprovedBy
        ? await readOfficiatingLineups(this.db, game)
        : null;
    let canKickoff = false;
    if (this.enabled && referee && open && !started) {
      try {
        await this.kickoffRoster(this.db, game, actor, this.now(), lineups ?? undefined);
        canKickoff = true;
      } catch (error) {
        if (!(error instanceof TeamError && error.statusCode === 409)) throw error;
      }
    }
    const abandonment = agreement?.abandonmentRequestReason
      ? {
          requestReason: agreement.abandonmentRequestReason,
          closeReason: agreement.abandonmentReason,
        }
      : null;
    const nomineeIds = [
      agreement?.refereeUserId,
      agreement?.reviewerUserId,
      agreement?.replacementReviewerId,
    ].filter((id): id is string => Boolean(id));
    const names = new Map(
      nomineeIds.length
        ? (
            await this.db.userPresentation.findMany({
              where: { userId: { in: nomineeIds } },
              select: { userId: true, displayName: true, username: true },
            })
          ).map((row) => [row.userId, `${row.displayName} (@${row.username})`])
        : [],
    );
    return {
      revision: agreement?.revision ?? 0,
      status:
        game.status === "ABANDONED" ? "ABANDONED" : !open ? "CLOSED" : started ? "LIVE" : "SETUP",
      coachSide,
      refereeUserId: agreement?.refereeUserId ?? null,
      reviewerUserId: agreement?.reviewerUserId ?? null,
      refereeName: names.get(agreement?.refereeUserId ?? "") ?? null,
      reviewerName: names.get(agreement?.reviewerUserId ?? "") ?? null,
      agreed: {
        HOME: Boolean(agreement?.homeApprovedBy),
        AWAY: Boolean(agreement?.awayApprovedBy),
      },
      ready: {
        HOME:
          started || Boolean(lineups?.HOME && lineups.HOME.digest === agreement?.homeReadyDigest),
        AWAY:
          started || Boolean(lineups?.AWAY && lineups.AWAY.digest === agreement?.awayReadyDigest),
      },
      replacement:
        agreement?.replacementReviewerId && agreement.replacementSide
          ? {
              reviewerUserId: agreement.replacementReviewerId,
              reviewerName: names.get(agreement.replacementReviewerId) ?? null,
              side: agreement.replacementSide,
            }
          : null,
      abandonment,
      canRequestAbandon:
        open && started && !inReview && !abandonment && (Boolean(coachSide) || referee),
      canCloseAbandoned: open && started && !inReview && Boolean(abandonment) && reviewer,
      canReplaceReviewer: open && started && !inReview && coachSide !== null,
      canStartSetup: this.enabled && open && !started && coachSide !== null,
      ...(this.enabled &&
        open &&
        !started &&
        coachSide !== null && {
          appointmentCandidates: await this.board.candidates([game.homeTeamId, game.awayTeamId]),
        }),
      canReady: open && !started && coachSide !== null && Boolean(lineups?.[coachSide]),
      canKickoff,
    };
  }

  async apply(actor: string, gameId: string, input: TeamGameOfficiatingSetup) {
    await this.db.$transaction(async (tx) => {
      // Setup, roster writes, Board commands, and result storage all acquire the game row first.
      if (!(await lockTeamGame(tx, gameId))) throw notFound();
      const game = await challengeGame(tx, gameId);
      const viewer = await viewerFor(tx, game, actor);
      const agreement = game.officiatingAgreement;
      if ((agreement?.revision ?? 0) !== input.expectedRevision)
        refuse("The officiating setup changed. Refresh it before acting");
      if (game.status !== "CONFIRMED") refuse("This match is closed for officiating setup");
      const now = this.now();
      const side = viewer.coachSide;
      const update = (data: Prisma.TeamGameOfficiatingAgreementUpdateInput) =>
        tx.teamGameOfficiatingAgreement.update({
          where: { gameId },
          data: { ...data, revision: { increment: 1 } },
        });

      if (input.command === "PROPOSE") {
        if (!side) forbidden();
        if (!this.enabled || agreement?.frozenRoster)
          refuse("New tracked officiating is unavailable");
        const refereeUserId = input.refereeUsername
          ? await this.resolveNomineeUsername(tx, input.refereeUsername, "referee")
          : input.refereeUserId!;
        const reviewerUserId = input.reviewerUsername
          ? await this.resolveNomineeUsername(tx, input.reviewerUsername, "reviewer")
          : input.reviewerUserId!;
        await this.assertNominees(tx, game, refereeUserId, reviewerUserId);
        const proposal = {
          refereeUserId,
          reviewerUserId,
          homeApprovedBy: side === "HOME" ? actor : null,
          awayApprovedBy: side === "AWAY" ? actor : null,
          homeReadyDigest: null,
          awayReadyDigest: null,
        };
        await tx.teamGameOfficiatingAgreement.upsert({
          where: { gameId },
          create: { gameId, ...proposal },
          update: { ...proposal, revision: { increment: 1 } },
        });
        await this.board.appoint(tx, gameId, null, actor, now);
        return;
      }
      if (!agreement) refuse("Propose a referee and reviewer first");

      if (
        input.command === "REQUEST_ABANDON" ||
        input.command === "CLOSE_ABANDON" ||
        input.command === "PROPOSE_REVIEWER" ||
        input.command === "APPROVE_REVIEWER"
      ) {
        const state = await this.board.snapshot(tx, gameId);
        if (!state?.started || !agreement.frozenRoster) refuse("The match has not started");
        if (
          state.inReview ||
          state.reportStatus === "CONFIRMING" ||
          state.reportStatus === "CONFIRMED" ||
          (await tx.teamGameOfficialResult.findFirst({
            where: { gameId },
            select: { id: true },
          }))
        ) {
          refuse("Resolve the official result before changing match review or closing the match");
        }
        if (input.command === "REQUEST_ABANDON") {
          if (!side && !viewer.referee) forbidden();
          if (agreement.abandonmentRequestedBy) refuse("Closure has already been requested");
          await update({
            abandonmentRequestedBy: actor,
            abandonmentRequestReason: input.reason,
          });
          return;
        }
        if (input.command === "CLOSE_ABANDON") {
          if (!viewer.reviewer) forbidden();
          if (!agreement.abandonmentRequestedBy)
            refuse("Request closure before abandoning the match");
          await tx.teamGame.update({
            where: { id: gameId },
            data: { status: "ABANDONED" },
          });
          await tx.teamGameGuestInvite.updateMany({
            where: { gameId, status: "PENDING" },
            data: { status: "CANCELLED", respondedAt: now },
          });
          await tx.teamGameScheduleProposal.updateMany({
            where: { gameId, status: "PENDING" },
            data: { status: "WITHDRAWN", respondedAt: now },
          });
          await update({
            abandonedBy: actor,
            abandonmentReason: input.reason,
            abandonedAt: now,
          });
          return;
        }
        if (!side) forbidden();
        if (input.command === "PROPOSE_REVIEWER") {
          const reviewerUserId = input.reviewerUsername
            ? await this.resolveNomineeUsername(tx, input.reviewerUsername, "reviewer")
            : input.reviewerUserId!;
          if (reviewerUserId === agreement.reviewerUserId) refuse("Select a different reviewer");
          await this.assertNominees(tx, game, agreement.refereeUserId, reviewerUserId);
          await update({
            replacementReviewerId: reviewerUserId,
            replacementProposedBy: actor,
            replacementSide: side,
          });
          return;
        }
        if (
          !agreement.replacementReviewerId ||
          !agreement.replacementSide ||
          agreement.replacementSide === side ||
          !agreement.replacementProposedBy ||
          agreement.replacementProposedBy === actor
        ) {
          refuse("The other side's coach must approve the replacement");
        }
        const proposer = await coachedSides(tx, game, agreement.replacementProposedBy);
        if (proposer.length !== 1 || proposer[0] !== agreement.replacementSide)
          refuse("The proposing coach must still represent the other side");
        await this.assertNominees(
          tx,
          game,
          agreement.refereeUserId,
          agreement.replacementReviewerId,
        );
        await update({
          reviewerUserId: agreement.replacementReviewerId,
          replacementReviewerId: null,
          replacementProposedBy: null,
          replacementSide: null,
        });
        return;
      }

      if (!side) forbidden();
      if (agreement.frozenRoster) refuse("The official lineup is already frozen");
      if (input.command === "WITHDRAW") {
        await this.board.appoint(tx, gameId, null, actor, now);
        await update({
          homeApprovedBy: null,
          awayApprovedBy: null,
          homeReadyDigest: null,
          awayReadyDigest: null,
        });
        return;
      }

      if (input.command === "APPROVE") {
        if (!this.enabled) refuse("New tracked officiating is unavailable");
        const otherActor = side === "HOME" ? agreement.awayApprovedBy : agreement.homeApprovedBy;
        if (
          !otherActor ||
          otherActor === actor ||
          (agreement.homeApprovedBy && agreement.awayApprovedBy)
        )
          refuse("A pending proposal from the other side is required");
        const otherSides = await coachedSides(tx, game, otherActor);
        if (otherSides.length !== 1 || otherSides[0] === side)
          refuse("The proposing coach must still represent the other side");
        await this.assertNominees(tx, game, agreement.refereeUserId, agreement.reviewerUserId);
        await this.board.appoint(tx, gameId, agreement.refereeUserId, actor, now);
        await update(side === "HOME" ? { homeApprovedBy: actor } : { awayApprovedBy: actor });
        return;
      }

      if (!agreement.homeApprovedBy || !agreement.awayApprovedBy)
        refuse("Both coaches must agree before confirming their lineups");
      const lineup = (await readOfficiatingLineups(tx, game))[side];
      if (!lineup) refuse("Publish a complete eligible lineup before confirming readiness");
      await update(
        side === "HOME" ? { homeReadyDigest: lineup.digest } : { awayReadyDigest: lineup.digest },
      );
    });
    return this.state(actor, gameId);
  }

  private async resolveNomineeUsername(
    tx: Tx,
    username: string,
    role: "referee" | "reviewer",
  ): Promise<string> {
    const userId = await this.board.resolveUsername(tx, username);
    if (!userId) refuse(`That HOOMA username is unavailable. Choose another ${role}.`);
    return userId;
  }

  private async assertNominees(tx: Tx, game: Game, referee: string, reviewer: string) {
    if (
      referee === reviewer ||
      (await coachedSides(tx, game, reviewer)).length ||
      !(await this.board.eligible(tx, referee)) ||
      !(await this.board.eligible(tx, reviewer))
    ) {
      refuse(
        "Choose an eligible referee and a different eligible reviewer outside the coaching sides",
      );
    }
  }
}
