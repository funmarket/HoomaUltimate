import { lockTeamGame } from "./team-game-officiating-roster.js";
import type { PrismaClient } from "@hooma/database";
import type {
  ProposalDetails,
  ScheduleWriteResult,
  TeamGameScheduleGame,
  TeamGameScheduleProposalRecord,
  TeamGameScheduleRepository,
} from "../application/team-game-schedule.repository.js";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";

const proposalSelect = {
  id: true,
  gameId: true,
  proposedByTeamId: true,
  proposedByUserId: true,
  startsAt: true,
  endsAt: true,
  placeId: true,
  venueName: true,
  address: true,
  venueCity: true,
  venueCountryCode: true,
  place: { select: { city: true, countryCode: true } },
  status: true,
  respondedAt: true,
  createdAt: true,
} as const;

export class PrismaTeamGameScheduleRepository implements TeamGameScheduleRepository {
  constructor(private readonly db: PrismaClient) {}

  getGame(gameId: string): Promise<TeamGameScheduleGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: { id: true, status: true, homeTeamId: true, awayTeamId: true },
    });
  }

  list(gameId: string): Promise<TeamGameScheduleProposalRecord[]> {
    return this.db.teamGameScheduleProposal.findMany({
      where: { gameId },
      orderBy: { createdAt: "desc" },
      select: proposalSelect,
    });
  }

  getProposal(gameId: string, proposalId: string) {
    return this.db.teamGameScheduleProposal.findFirst({
      where: { id: proposalId, gameId },
      select: proposalSelect,
    });
  }

  propose(input: {
    gameId: string;
    teamId: string;
    userId: string;
    details: ProposalDetails;
  }): Promise<ScheduleWriteResult<TeamGameScheduleProposalRecord>> {
    const { gameId, teamId, userId, details } = input;
    return this.db.$transaction(async (tx) => {
      const gameStatus = await lockTeamGame(tx, gameId);
      if (!gameStatus) return { status: "GAME_NOT_FOUND" } as const;
      if (
        (gameStatus !== "SCHEDULING" && gameStatus !== "CONFIRMED") ||
        (
          await tx.teamGameOfficiatingAgreement.findUnique({
            where: { gameId },
            select: { frozenRoster: true },
          })
        )?.frozenRoster
      )
        return { status: "GAME_CLOSED" } as const;
      const venue = details.placeId
        ? {
            placeId: details.placeId,
            venueName: null,
            address: null,
            venueCity: null,
            venueCountryCode: null,
          }
        : details.address || details.venueName
          ? {
              placeId: null,
              venueName: details.venueName,
              address: details.address,
              venueCity: details.address ? (details.venueCity ?? null) : null,
              venueCountryCode: details.address ? (details.venueCountryCode ?? null) : null,
            }
          : await tx.teamGame.findUniqueOrThrow({
              where: { id: gameId },
              select: {
                placeId: true,
                venueName: true,
                address: true,
                venueCity: true,
                venueCountryCode: true,
              },
            });
      if (details.placeId) {
        const place = await tx.place.findUnique({
          where: {
            id: details.placeId,
            archivedAt: null,
            moderationStatus: "APPROVED",
            capabilities: { some: { kind: "PITCH", status: "APPROVED" } },
          },
          select: { id: true },
        });
        if (!place) return { status: "PLACE_NOT_FOUND" } as const;
      }
      await tx.teamGameScheduleProposal.updateMany({
        where: { gameId, status: "PENDING" },
        data: { status: "SUPERSEDED", respondedAt: new Date() },
      });
      const value = await tx.teamGameScheduleProposal.create({
        data: {
          gameId,
          proposedByTeamId: teamId,
          proposedByUserId: userId,
          startsAt: details.startsAt,
          endsAt: details.endsAt,
          ...venue,
        },
        select: proposalSelect,
      });
      await enqueueTeamGameNotice(tx, {
        type: "TEAM_GAME_SCHEDULE_PROPOSED",
        gameId,
        referenceId: value.id,
        actorUserId: userId,
      });
      return { status: "OK", value } as const;
    });
  }

  respond(input: {
    gameId: string;
    proposalId: string;
    userId: string;
    decision: "ACCEPT" | "DECLINE" | "WITHDRAW";
    now: Date;
  }): Promise<ScheduleWriteResult<TeamGameScheduleProposalRecord>> {
    const { gameId, proposalId, userId, decision, now } = input;
    return this.db.$transaction(async (tx) => {
      const gameStatus = await lockTeamGame(tx, gameId);
      if (!gameStatus) return { status: "GAME_NOT_FOUND" } as const;
      const proposal = await tx.teamGameScheduleProposal.findFirst({
        where: { id: proposalId, gameId },
        select: proposalSelect,
      });
      if (!proposal) return { status: "PROPOSAL_NOT_FOUND" } as const;
      if (proposal.status !== "PENDING") return { status: "NOT_PENDING" } as const;
      if (decision === "ACCEPT") {
        if (
          (gameStatus !== "SCHEDULING" && gameStatus !== "CONFIRMED") ||
          (
            await tx.teamGameOfficiatingAgreement.findUnique({
              where: { gameId },
              select: { frozenRoster: true },
            })
          )?.frozenRoster
        )
          return { status: "GAME_CLOSED" } as const;
        await tx.teamGame.update({
          where: { id: gameId },
          data: {
            scheduledAt: proposal.startsAt,
            endsAt: proposal.endsAt,
            placeId: proposal.placeId,
            venueName: proposal.venueName,
            address: proposal.address,
            venueCity: proposal.placeId ? null : proposal.venueCity,
            venueCountryCode: proposal.placeId ? null : proposal.venueCountryCode,
            status: "CONFIRMED",
          },
        });
      }
      const status =
        decision === "ACCEPT" ? "ACCEPTED" : decision === "DECLINE" ? "DECLINED" : "WITHDRAWN";
      const value = await tx.teamGameScheduleProposal.update({
        where: { id: proposalId },
        data: { status, respondedByUserId: userId, respondedAt: now },
        select: proposalSelect,
      });
      if (decision !== "WITHDRAW")
        await enqueueTeamGameNotice(tx, {
          type:
            decision === "ACCEPT" ? "TEAM_GAME_SCHEDULE_CONFIRMED" : "TEAM_GAME_SCHEDULE_DECLINED",
          gameId,
          referenceId: proposalId,
          actorUserId: userId,
        });
      return { status: "OK", value } as const;
    });
  }
}
