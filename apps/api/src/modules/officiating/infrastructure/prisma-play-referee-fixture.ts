import type { MatchRefereeCandidate } from "@hooma/contracts/officiating";
import type { Prisma, PrismaClient } from "@hooma/database";
import { z } from "zod";
import { canManageCommunity } from "../../communities/domain/community-access.js";
import type { EventService } from "../../events/application/event.service.js";
import type { RefereeFixturePort, LineupRow } from "../application/referee-board.store.js";
import { readRefereeCandidatePresentations } from "./prisma-referee-roster.reader.js";

type Db = Prisma.TransactionClient;

/** Recheck the Event creator/community coach authority in the Event owner transaction. */
export async function playOrganizer(db: Db, eventId: string, userId: string, activeOnly = false) {
  const event = await db.event.findFirst({
    where: { id: eventId, type: "PLAY", ...(activeOnly && { status: "PUBLISHED" }) },
    select: { createdByUserId: true, communityId: true },
  });
  if (!event) return false;
  if (event.createdByUserId === userId) return true;
  if (!event.communityId) return false;
  const membership = await db.communityMembership.findFirst({
    where: {
      communityId: event.communityId,
      userId,
      leftAt: null,
      community: { status: "ACTIVE" },
    },
    select: { role: true },
  });
  return canManageCommunity(membership?.role ?? null);
}

const frozenLineup = z.array(
  z.object({
    userId: z.string(),
    entryId: z.enum(["HOME", "AWAY"]),
    role: z.enum(["STARTER", "BENCH"]),
  }),
);
export async function playLineup(db: Db, eventId: string): Promise<LineupRow[]> {
  const board = await db.officiatingMatch.findUnique({
    where: { playEventId: eventId },
    select: { playFrozenLineup: true },
  });
  if (board?.playFrozenLineup != null) return frozenLineup.parse(board.playFrozenLineup);
  const formation = await db.formation.findFirst({
    where: { eventId, published: true },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    select: {
      slots: { select: { userId: true, team: true } },
      event: {
        select: {
          rsvps: { where: { status: { in: ["CONFIRMED", "ATTENDED"] } }, select: { userId: true } },
        },
      },
    },
  });
  if (!formation) return [];
  const confirmed = new Set(formation.event.rsvps.map((row) => row.userId));
  const seen = new Set<string>();
  return formation.slots.flatMap(({ userId, team }): LineupRow[] => {
    if (!userId || !confirmed.has(userId) || seen.has(userId)) return [];
    seen.add(userId);
    return [{ userId, entryId: team === "A" ? "HOME" : "AWAY", role: "STARTER" }];
  });
}

/** Play retains Event identity and authority; this port only presents a Board context. */
export function playRefereeFixturePort(db: PrismaClient, events: EventService): RefereeFixturePort {
  return {
    async load(viewerUserId, ownerId, eventId) {
      if (ownerId !== eventId) return null;
      const event = await db.event.findFirst({
        where: { id: eventId, type: "PLAY" },
        select: {
          id: true,
          type: true,
          status: true,
          createdByUserId: true,
          communityId: true,
          startsAt: true,
          venueName: true,
          address: true,
          officiatingMatch: {
            select: {
              kickedOffAt: true,
              assignments: {
                where: {
                  officialUserId: viewerUserId ?? "",
                  status: { in: ["PENDING", "ACTIVE"] },
                },
                select: { id: true },
              },
            },
          },
        },
      });
      if (!event) return null;
      const isOrganizer =
        viewerUserId !== null && (await events.canManageGame(viewerUserId, event));
      if (!isOrganizer && !event.officiatingMatch?.assignments.length) {
        try {
          await events.getVisiblePlay(eventId, viewerUserId);
        } catch (error) {
          if (
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "EVENT_NOT_FOUND"
          )
            return null;
          throw error;
        }
      }
      let playAppointmentCandidates: MatchRefereeCandidate[] | undefined;
      if (isOrganizer && event.status === "PUBLISHED" && !event.officiatingMatch?.kickedOffAt) {
        const roles = new Map<string, Set<MatchRefereeCandidate["roles"][number]>>();
        const add = (id: string, role: MatchRefereeCandidate["roles"][number]) => {
          const set = roles.get(id) ?? new Set();
          set.add(role);
          roles.set(id, set);
        };
        add(event.createdByUserId, "ORGANIZER");
        const players = await db.eventRsvp.findMany({
          where: { eventId, status: { in: ["CONFIRMED", "ATTENDED"] } },
          select: { userId: true },
        });
        for (const player of players) add(player.userId, "PLAYER");
        if (event.communityId) {
          const managers = await db.communityMembership.findMany({
            where: {
              communityId: event.communityId,
              leftAt: null,
              role: { in: ["FOUNDER", "COACH"] },
              community: { status: "ACTIVE" },
            },
            select: { userId: true, role: true },
          });
          for (const manager of managers)
            add(manager.userId, manager.role === "COACH" ? "COACH" : "MANAGER");
        }
        playAppointmentCandidates = await readRefereeCandidatePresentations(db, roles);
      }
      return {
        tournamentId: null,
        tournamentMatchId: null,
        tournamentStatus: null,
        playEventId: eventId,
        ...(playAppointmentCandidates && { playAppointmentCandidates }),
        isOrganizer,
        homeEntryId: "HOME",
        awayEntryId: "AWAY",
        homeName: "Team A",
        awayName: "Team B",
        homeTeamId: null,
        awayTeamId: null,
        homeBadgeUrl: null,
        awayBadgeUrl: null,
        scheduledAt: event.startsAt,
        venueLabel: event.venueName ?? event.address,
        completed: event.status !== "PUBLISHED",
      };
    },
  };
}
