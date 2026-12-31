import { fixtureSeasonBounds, type FixtureFilters } from "@hooma/contracts/team-games";
import { parseStreamLink } from "@hooma/contracts/arena-live";
import type { PublicTournamentFixture } from "../application/tournament.repository.js";
import { tournamentVenueSchema } from "@hooma/contracts/tournaments";
import { extraTimeRulesSchema } from "@hooma/contracts/officiating";
import {
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
  type TournamentInvitationNotification,
} from "@hooma/contracts/notifications";
import { publicTeamWhere } from "../../teams/infrastructure/public-team-visibility.js";
import { Prisma, teamCapabilityTeamFilters, type PrismaClient } from "@hooma/database";
import type {
  TournamentFrozenLineup,
  TournamentEntryDecision,
  TournamentInvitationDecision,
  TournamentListQuery,
  TournamentMatch,
  TournamentMatchResult,
  TournamentResultCorrection,
  TournamentResultRevision,
} from "@hooma/contracts/tournaments";
import { TournamentError } from "../domain/tournament-error.js";
import type { FixtureOfficiationGuard } from "../application/fixture-officiation-guard.js";
import { assertDrawCurrent, validateSeedOrder } from "../domain/draw.js";
import { leagueChampion, leagueStandings, roundRobin } from "../domain/league.js";
import {
  advancementSlot,
  bracketRounds,
  buildKnockoutBracket,
  decideWinner,
} from "../domain/knockout-bracket.js";
import type {
  ConfirmedFactRecord,
  ConfirmedFactView,
  OfficialResultRecord,
  TeamEntryHistoryRecord,
  TournamentDetailRecord,
  TournamentEntryRecord,
  TournamentRecord,
  TournamentRepository,
  TournamentCreateRecord,
  TournamentScheduleRecord,
} from "../application/tournament.repository.js";

type AdvancementMethod = NonNullable<OfficialResultRecord["advancement"]>["method"];

const entrySelect = {
  id: true,
  teamId: true,
  registeredByUserId: true,
  revision: true,
  status: true,
  seed: true,
  createdAt: true,
} satisfies Prisma.TournamentEntrySelect;

const matchSelect = {
  id: true,
  round: true,
  position: true,
  homeEntryId: true,
  awayEntryId: true,
  scheduledAt: true,
  venueLabel: true,
  venue: true,
  homeScore: true,
  awayScore: true,
  homePenalties: true,
  awayPenalties: true,
  winnerEntryId: true,
  advancementMethod: true,
  completedAt: true,
  revisions: { orderBy: { revision: "desc" }, take: 1, select: { source: true } },
  _count: { select: { revisions: true } },
} satisfies Prisma.TournamentMatchSelect;

const tournamentSelect = {
  id: true,
  organizerUserId: true,
  name: true,
  competition: true,
  extraTimeRules: true,
  description: true,
  venue: true,
  format: true,
  maxTeams: true,
  timezone: true,
  status: true,
  championEntryId: true,
  createdAt: true,
  _count: { select: { entries: { where: { status: "ACCEPTED" } } } },
} satisfies Prisma.TournamentSelect;

type TournamentRow = Prisma.TournamentGetPayload<{ select: typeof tournamentSelect }>;
type EntryRow = Prisma.TournamentEntryGetPayload<{ select: typeof entrySelect }>;
type MatchRow = Prisma.TournamentMatchGetPayload<{ select: typeof matchSelect }>;

function serializeTournament(row: TournamentRow): TournamentRecord {
  return {
    id: row.id,
    organizerUserId: row.organizerUserId,
    name: row.name,
    description: row.description,
    ...(row.venue !== null && { venue: tournamentVenueSchema.parse(row.venue) }),
    format: row.format,
    competition: row.competition,
    ...(row.extraTimeRules !== null && {
      extraTime: extraTimeRulesSchema.parse(row.extraTimeRules),
    }),
    maxTeams: row.maxTeams,
    timezone: row.timezone,
    status: row.status,
    acceptedTeams: row._count.entries,
    championEntryId: row.championEntryId,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeEntry(row: EntryRow): TournamentEntryRecord {
  return {
    id: row.id,
    teamId: row.teamId,
    registeredByUserId: row.registeredByUserId,
    status: row.status,
    revision: row.revision,
    seed: row.seed,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeMatch({
  _count,
  revisions,
  venue: storedVenue,
  ...row
}: MatchRow): TournamentMatch {
  const venue = storedVenue === null ? null : tournamentVenueSchema.parse(storedVenue);
  return {
    ...row,
    ...(venue && { venue }),
    venueLabel: venue
      ? (venue.name ?? (venue.kind === "ADDRESS" ? venue.address : null))
      : row.venueLabel,
    resultRevisions: _count.revisions,
    resultSource: revisions[0]?.source ?? null,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

interface LockedTournament {
  readonly id: string;
  readonly organizerUserId: string;
  readonly status: "REGISTRATION_OPEN" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  readonly maxTeams: number;
  readonly venue: Prisma.JsonValue | null;
  readonly competition: "KNOCKOUT" | "LEAGUE";
}

/** Serializes every transition of one Tournament. */
async function lockTournament(
  tx: Prisma.TransactionClient,
  tournamentId: string,
): Promise<LockedTournament> {
  const rows = await tx.$queryRaw<LockedTournament[]>(
    Prisma.sql`SELECT id, status, "organizerUserId", "maxTeams" AS "maxTeams", competition::text AS competition, venue FROM "Tournament" WHERE id = ${tournamentId} FOR UPDATE`,
  );
  const row = rows[0];
  if (!row) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
  return row;
}

async function findMatch(
  db: Prisma.TransactionClient | PrismaClient,
  tournamentId: string,
  matchId: string,
): Promise<MatchRow> {
  const match = await db.tournamentMatch.findFirst({
    where: { id: matchId, tournamentId },
    select: matchSelect,
  });
  if (!match) throw new TournamentError("TOURNAMENT_MATCH_NOT_FOUND", "Match not found");
  return match;
}

function sameResult(match: MatchRow, input: TournamentMatchResult): boolean {
  return (
    match.homeScore === input.homeScore &&
    match.awayScore === input.awayScore &&
    match.homePenalties === (input.homePenalties ?? null) &&
    match.awayPenalties === (input.awayPenalties ?? null)
  );
}

function winnerOf(
  match: MatchRow,
  input: TournamentMatchResult,
  advancement?: OfficialResultRecord["advancement"],
): string {
  const side = advancement
    ? input.homeScore === input.awayScore && input.homePenalties == null
      ? advancement.winnerSide === "HOME"
        ? "home"
        : "away"
      : null
    : decideWinner(input);
  if (!side || !match.homeEntryId || !match.awayEntryId) {
    throw new TournamentError(
      "TOURNAMENT_RESULT_INVALID",
      "A knockout match needs a winner: add distinct penalty scores for a level match, and only then",
    );
  }
  return side === "home" ? match.homeEntryId : match.awayEntryId;
}

/**
 * A league match has no shootout: a level score is a confirmed draw with no winner. Penalty scores are refused
 * rather than silently ignored, so the official record never carries a decision the competition does not use.
 */
function leagueWinnerOf(match: MatchRow, input: TournamentMatchResult): string | null {
  if (input.homePenalties != null || input.awayPenalties != null) {
    throw new TournamentError("TOURNAMENT_RESULT_INVALID", "A league match has no shootout");
  }
  if (input.homeScore === input.awayScore) return null;
  if (!match.homeEntryId || !match.awayEntryId) {
    throw new TournamentError("TOURNAMENT_MATCH_NOT_READY", "Both teams are not decided yet");
  }
  return input.homeScore > input.awayScore ? match.homeEntryId : match.awayEntryId;
}

/**
 * Recomputes the league table from official results and settles the tournament: the champion is declared only
 * when every fixture is complete and one Team stands alone at the top; the tournament completes once every
 * fixture has a result. Runs in the same transaction as the result write, so the table never lags a result.
 */
async function settleLeague(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  now: Date,
): Promise<void> {
  const matches = await tx.tournamentMatch.findMany({
    where: { tournamentId },
    select: {
      homeEntryId: true,
      awayEntryId: true,
      homeScore: true,
      awayScore: true,
      completedAt: true,
    },
  });
  const entryIds = [
    ...new Set(matches.flatMap((match) => [match.homeEntryId, match.awayEntryId]).filter(Boolean)),
  ] as string[];
  const tournament = await tx.tournament.findUniqueOrThrow({
    where: { id: tournamentId },
    select: { status: true },
  });
  const allCompleted = matches.length > 0 && matches.every((match) => match.completedAt !== null);
  const standings = leagueStandings(entryIds, matches);
  const champion = leagueChampion(standings, allCompleted);
  await tx.tournament.update({
    where: { id: tournamentId },
    data: {
      championEntryId: champion,
      ...(allCompleted && tournament.status === "IN_PROGRESS"
        ? { status: "COMPLETED", completedAt: now }
        : {}),
    },
  });
}

/** The winner moves into the next slot, or becomes the champion when the match was the final. */
async function advanceBracket(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  match: MatchRow,
  winnerEntryId: string,
  now: Date,
): Promise<void> {
  const entryCount = await tx.tournamentEntry.count({
    where: { tournamentId, status: "ACCEPTED" },
  });
  const next = advancementSlot(match.round, match.position, bracketRounds(entryCount));
  if (next) {
    await placeInSlot(tx, tournamentId, next, winnerEntryId);
  } else {
    await tx.tournament.update({
      where: { id: tournamentId },
      data: { status: "COMPLETED", completedAt: now, championEntryId: winnerEntryId },
    });
  }
}

function writeResult(
  tx: Prisma.TransactionClient,
  matchId: string,
  input: TournamentMatchResult,
  winnerEntryId: string | null,
  completedAt: Date,
  advancementMethod: AdvancementMethod | null = null,
) {
  return tx.tournamentMatch.update({
    where: { id: matchId },
    data: {
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      homePenalties: input.homePenalties ?? null,
      awayPenalties: input.awayPenalties ?? null,
      winnerEntryId,
      advancementMethod,
      completedAt,
    },
  });
}

function appendRevision(
  tx: Prisma.TransactionClient,
  matchId: string,
  revision: number,
  input: TournamentMatchResult,
  winnerEntryId: string | null,
  recordedByUserId: string,
  reason: string | null,
  origin: {
    source: "MANUAL" | "OFFICIAL";
    officialReportRef: string | null;
    advancementMethod?: AdvancementMethod | null;
  } = {
    source: "MANUAL",
    officialReportRef: null,
    advancementMethod: null,
  },
) {
  return tx.tournamentMatchResultRevision.create({
    data: {
      matchId,
      revision,
      source: origin.source,
      officialReportRef: origin.officialReportRef,
      homeScore: input.homeScore,
      awayScore: input.awayScore,
      homePenalties: input.homePenalties ?? null,
      awayPenalties: input.awayPenalties ?? null,
      winnerEntryId,
      advancementMethod: origin.advancementMethod ?? null,
      recordedByUserId,
      reason,
    },
  });
}

function placeInSlot(
  tx: Prisma.TransactionClient,
  tournamentId: string,
  slot: { round: number; position: number; side: "home" | "away" },
  entryId: string,
) {
  return tx.tournamentMatch.update({
    where: {
      tournamentId_round_position: { tournamentId, round: slot.round, position: slot.position },
    },
    data: slot.side === "home" ? { homeEntryId: entryId } : { awayEntryId: entryId },
  });
}

function requireStatus(
  tournament: LockedTournament,
  status: LockedTournament["status"],
  code: "TOURNAMENT_NOT_OPEN" | "TOURNAMENT_NOT_IN_PROGRESS",
): void {
  if (tournament.status !== status) {
    throw new TournamentError(
      code,
      code === "TOURNAMENT_NOT_OPEN"
        ? "Registration is not open for this tournament"
        : "This tournament is not in progress",
    );
  }
}

async function requireEntryCapacity(tx: Prisma.TransactionClient, tournament: LockedTournament) {
  const accepted = await tx.tournamentEntry.count({
    where: { tournamentId: tournament.id, status: "ACCEPTED" },
  });
  if (accepted >= tournament.maxTeams) {
    throw new TournamentError("TOURNAMENT_FULL", "This tournament has no places left");
  }
}

async function enqueueInvitationNotice(
  tx: Prisma.TransactionClient,
  input: Omit<TournamentInvitationNotification, "occurredAt">,
) {
  await tx.outboxEvent.create({
    data: {
      topic: TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
      aggregateType: "TournamentEntry",
      aggregateId: input.entryId,
      payload: { ...input, occurredAt: new Date().toISOString() },
    },
  });
}

export class PrismaTournamentRepository implements TournamentRepository {
  /**
   * `guard` is Officiating's implementation of the consumer-owned port. Lock order inside every transaction here:
   * the Tournament row (lockTournament) first, then the guard reads OfficiatingMatch rows without locking them.
   */
  constructor(
    private readonly db: PrismaClient,
    private readonly guard: FixtureOfficiationGuard,
  ) {}

  async create(organizerUserId: string, input: TournamentCreateRecord): Promise<TournamentRecord> {
    const extraTimeRules =
      input.extraTime &&
      extraTimeRulesSchema.parse({
        ...input.extraTime,
        additionalSubstitution:
          input.extraTime.additionalSubstitution ?? input.format === "ELEVEN_V_ELEVEN",
      });
    if (extraTimeRules && input.competition === "LEAGUE") {
      throw new TournamentError(
        "TOURNAMENT_RESULT_INVALID",
        "Extra time requires a knockout competition",
      );
    }
    const row = await this.db.tournament.create({
      data: {
        organizerUserId,
        name: input.name,
        description: input.description ?? null,
        ...(input.venue && { venue: input.venue }),
        format: input.format,
        competition: input.competition ?? "KNOCKOUT",
        ...(extraTimeRules && { extraTimeRules }),
        maxTeams: input.maxTeams,
        timezone: input.timezone,
      },
      select: tournamentSelect,
    });
    return serializeTournament(row);
  }

  async publicFixtures(
    cursor?: string,
    live = false,
    {
      season,
      format,
      official,
      countryTeamIds,
      venueCountry,
      venuePlaceIds,
      teamId,
    }: Omit<FixtureFilters, "country"> & {
      countryTeamIds?: readonly string[];
      venuePlaceIds?: readonly string[];
    } = {},
  ) {
    const team = countryTeamIds ? { teamId: { in: [...countryTeamIds] } } : undefined;
    const venueCountryConditions: Prisma.TournamentMatchWhereInput[] = venueCountry
      ? [
          ...(venuePlaceIds ?? []).map((placeId) => ({
            venue: { path: ["placeId"], equals: placeId },
          })),
          {
            AND: [
              { venue: { path: ["kind"], equals: "ADDRESS" } },
              { venue: { path: ["venueCountryCode"], equals: venueCountry } },
            ],
          },
        ]
      : [];
    const rows = await this.db.tournamentMatch.findMany({
      where: {
        ...(cursor ? { id: { lt: cursor } } : {}),
        home: { status: "ACCEPTED" },
        away: { status: "ACCEPTED" },
        ...(season === undefined ? {} : { scheduledAt: fixtureSeasonBounds(season) }),
        ...(official
          ? { completedAt: { not: null }, revisions: { some: { source: "OFFICIAL" } } }
          : {}),
        AND: [
          ...(team ? [{ OR: [{ home: team }, { away: team }] }] : []),
          ...(teamId ? [{ OR: [{ home: { teamId } }, { away: { teamId } }] }] : []),
          ...(venueCountry ? [{ OR: venueCountryConditions }] : []),
        ],
        ...(format || live
          ? {
              tournament: {
                ...(format ? { format } : {}),
                ...(live ? { status: "IN_PROGRESS" } : {}),
              },
            }
          : {}),
        ...(live
          ? {
              completedAt: null,
              broadcastLink: { not: null },
            }
          : {}),
      },
      orderBy: { id: "desc" },
      take: 31,
      select: {
        id: true,
        round: true,
        scheduledAt: true,
        completedAt: true,
        broadcastLink: true,
        officiating: { select: { phase: true } },
        homeScore: true,
        awayScore: true,
        home: { select: { teamId: true } },
        away: { select: { teamId: true } },
        venue: true,
        tournament: { select: { id: true, name: true, format: true, status: true } },
        revisions: { orderBy: { revision: "desc" }, take: 1, select: { source: true } },
      },
    });
    const items: PublicTournamentFixture[] = rows.slice(0, 30).flatMap((row) => {
      if (!row.home || !row.away) return [];
      const venue = tournamentVenueSchema.safeParse(row.venue).data;
      const status = row.completedAt
        ? "COMPLETED"
        : row.tournament.status === "CANCELLED"
          ? "CANCELLED"
          : row.scheduledAt
            ? "CONFIRMED"
            : "SCHEDULING";
      return [
        {
          id: row.id,
          kind: "tournament",
          gameId: null,
          tournament: { id: row.tournament.id, name: row.tournament.name, round: row.round },
          homeTeamId: row.home.teamId,
          awayTeamId: row.away.teamId,
          format: row.tournament.format,
          startsAt: row.scheduledAt?.toISOString() ?? null,
          ...(venue?.kind === "PITCH" ? { venuePlaceId: venue.placeId } : {}),
          ...(venue?.kind !== "PITCH" && venue?.venueCity && { venueCity: venue.venueCity }),
          ...(venue?.kind !== "PITCH" &&
            venue?.venueCountryCode && { venueCountryCode: venue.venueCountryCode }),
          status,
          inProgress: Boolean(
            row.tournament.status === "IN_PROGRESS" &&
            !row.completedAt &&
            row.officiating &&
            !["READY", "FULL_TIME"].includes(row.officiating.phase),
          ),
          score:
            row.revisions[0]?.source === "OFFICIAL" &&
            row.homeScore !== null &&
            row.awayScore !== null
              ? { home: row.homeScore, away: row.awayScore }
              : null,
          stream:
            row.tournament.status === "IN_PROGRESS" && !row.completedAt && row.broadcastLink
              ? parseStreamLink(row.broadcastLink)
              : null,
        },
      ];
    });
    return { items, nextCursor: rows.length > 30 ? rows[29]!.id : null };
  }

  async setMatchBroadcast(
    tournamentId: string,
    id: string,
    userId: string,
    broadcastLink: string | null,
  ) {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      if (tournament.organizerUserId !== userId || tournament.status !== "IN_PROGRESS")
        return false;
      const changed = await tx.tournamentMatch.updateMany({
        where: {
          id,
          tournamentId,
          completedAt: null,
          homeEntryId: { not: null },
          awayEntryId: { not: null },
        },
        data: { broadcastLink },
      });
      return changed.count === 1;
    });
  }

  async list(query: TournamentListQuery) {
    const rows = await this.db.tournament.findMany({
      where: query.status ? { status: query.status } : {},
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: tournamentSelect,
    });
    return {
      items: rows.slice(0, query.limit).map(serializeTournament),
      nextCursor: rows.length > query.limit ? (rows[query.limit - 1]?.id ?? null) : null,
    };
  }

  async find(tournamentId: string): Promise<TournamentRecord | null> {
    const row = await this.db.tournament.findUnique({
      where: { id: tournamentId },
      select: tournamentSelect,
    });
    return row ? serializeTournament(row) : null;
  }

  async getDetail(tournamentId: string): Promise<TournamentDetailRecord | null> {
    const row = await this.db.tournament.findUnique({
      where: { id: tournamentId },
      select: {
        ...tournamentSelect,
        entries: {
          where: { status: { not: "WITHDRAWN" } },
          orderBy: [{ seed: "asc" }, { createdAt: "asc" }, { id: "asc" }],
          select: entrySelect,
        },
        matches: { orderBy: [{ round: "asc" }, { position: "asc" }], select: matchSelect },
      },
    });
    if (!row) return null;
    const { entries, matches, ...tournament } = row;
    return {
      ...serializeTournament(tournament),
      entries: entries.map(serializeEntry),
      matches: matches.map(serializeMatch),
    };
  }

  async findEntry(tournamentId: string, entryId: string): Promise<TournamentEntryRecord | null> {
    const row = await this.db.tournamentEntry.findFirst({
      where: { id: entryId, tournamentId },
      select: entrySelect,
    });
    return row ? serializeEntry(row) : null;
  }

  async listTeamEntries(teamId: string): Promise<TeamEntryHistoryRecord[]> {
    const rows = await this.db.tournamentEntry.findMany({
      where: { teamId, status: "ACCEPTED" },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: 100,
      select: { ...entrySelect, tournament: { select: tournamentSelect } },
    });
    if (rows.length === 0) return [];
    const entryIds = new Set(rows.map((row) => row.id));
    // Played fixtures of these entries only; a bye has no score and is never counted.
    const played = await this.db.tournamentMatch.findMany({
      where: {
        homeScore: { not: null },
        awayScore: { not: null },
        OR: [{ homeEntryId: { in: [...entryIds] } }, { awayEntryId: { in: [...entryIds] } }],
      },
      select: { homeEntryId: true, awayEntryId: true, winnerEntryId: true },
    });
    const counts = new Map<string, { played: number; wins: number }>();
    for (const match of played) {
      for (const side of [match.homeEntryId, match.awayEntryId]) {
        if (!side || !entryIds.has(side)) continue;
        const count = counts.get(side) ?? { played: 0, wins: 0 };
        count.played += 1;
        if (match.winnerEntryId === side) count.wins += 1;
        counts.set(side, count);
      }
    }
    return rows.map(({ tournament, ...entry }) => {
      const count = counts.get(entry.id) ?? { played: 0, wins: 0 };
      return {
        tournament: serializeTournament(tournament),
        entryId: entry.id,
        played: count.played,
        wins: count.wins,
        createdAt: entry.createdAt.toISOString(),
      };
    });
  }

  register(tournamentId: string, teamId: string, userId: string): Promise<TournamentEntryRecord> {
    return this.db.$transaction(async (tx) => {
      requireStatus(
        await lockTournament(tx, tournamentId),
        "REGISTRATION_OPEN",
        "TOURNAMENT_NOT_OPEN",
      );
      const existing = await tx.tournamentEntry.findUnique({
        where: { tournamentId_teamId: { tournamentId, teamId } },
        select: entrySelect,
      });
      if (!existing) {
        const created = await tx.tournamentEntry.create({
          data: { tournamentId, teamId, registeredByUserId: userId },
          select: entrySelect,
        });
        return serializeEntry(created);
      }
      // A live request is returned unchanged (idempotent); a withdrawn one may be requested again.
      if (existing.status === "PENDING" || existing.status === "ACCEPTED") {
        return serializeEntry(existing);
      }
      if (existing.status === "INVITED") {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_EXISTS",
          "Respond to this team's invitation instead",
        );
      }
      if (existing.status === "REJECTED") {
        throw new TournamentError("TOURNAMENT_ENTRY_EXISTS", "This team's entry was declined");
      }
      const reopened = await tx.tournamentEntry.update({
        where: { id: existing.id },
        data: {
          status: "PENDING",
          registeredByUserId: userId,
          decidedAt: null,
          revision: { increment: 1 },
        },
        select: entrySelect,
      });
      return serializeEntry(reopened);
    });
  }

  invite(
    tournamentId: string,
    teamId: string,
    organizerId: string,
  ): Promise<TournamentEntryRecord> {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      if (tournament.organizerUserId !== organizerId) {
        throw new TournamentError("TOURNAMENT_FORBIDDEN", "Only the organizer may invite teams");
      }
      requireStatus(tournament, "REGISTRATION_OPEN", "TOURNAMENT_NOT_OPEN");
      if (
        !(await tx.team.findFirst({
          where: { id: teamId, ...publicTeamWhere() },
          select: { id: true },
        }))
      ) {
        throw new TournamentError(
          "TOURNAMENT_TEAM_NOT_AVAILABLE",
          "This team is not eligible for an invitation",
        );
      }
      const existing = await tx.tournamentEntry.findUnique({
        where: { tournamentId_teamId: { tournamentId, teamId } },
        select: entrySelect,
      });
      if (existing && existing.status !== "WITHDRAWN") {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_EXISTS",
          "This team already has a request, invitation, or entry",
        );
      }
      const data = { status: "INVITED" as const, registeredByUserId: organizerId };
      const saved = existing
        ? await tx.tournamentEntry.update({
            where: { id: existing.id },
            data: { ...data, decidedAt: null, revision: { increment: 1 } },
            select: entrySelect,
          })
        : await tx.tournamentEntry.create({
            data: { ...data, tournamentId, teamId, revision: 1 },
            select: entrySelect,
          });
      await enqueueInvitationNotice(tx, {
        type: "TOURNAMENT_TEAM_INVITED",
        tournamentId,
        entryId: saved.id,
        revision: saved.revision,
        actorUserId: organizerId,
      });
      return serializeEntry(saved);
    });
  }

  respondToInvitation(
    tournamentId: string,
    entryId: string,
    managerId: string,
    input: TournamentInvitationDecision,
  ): Promise<TournamentEntryRecord> {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      const entry = await tx.tournamentEntry.findFirst({
        where: { id: entryId, tournamentId },
        select: entrySelect,
      });
      if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
      const managedTeam = await tx.team.findFirst({
        where: {
          id: entry.teamId,
          status: "ACTIVE",
          OR: teamCapabilityTeamFilters(managerId, "MANAGE_TEAM_EVENTS"),
        },
        select: { id: true },
      });
      if (!managedTeam) {
        throw new TournamentError(
          "TOURNAMENT_TEAM_MANAGER_REQUIRED",
          "Only an authorized manager of the invited team can respond",
        );
      }
      requireStatus(tournament, "REGISTRATION_OPEN", "TOURNAMENT_NOT_OPEN");
      if (input.expectedRevision !== entry.revision) {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_REVISION_CONFLICT",
          "This invitation changed; refresh before responding",
        );
      }
      if (entry.status !== "INVITED") {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_NOT_DECIDABLE",
          "This entry is not an open invitation",
        );
      }
      if (input.decision === "ACCEPTED") {
        if (
          !(await tx.team.findFirst({
            where: { id: entry.teamId, ...publicTeamWhere() },
            select: { id: true },
          }))
        ) {
          throw new TournamentError(
            "TOURNAMENT_TEAM_NOT_AVAILABLE",
            "This team can no longer enter the tournament",
          );
        }
        await requireEntryCapacity(tx, tournament);
      }
      const saved = await tx.tournamentEntry.update({
        where: { id: entryId },
        data: { status: input.decision, decidedAt: new Date(), revision: { increment: 1 } },
        select: entrySelect,
      });
      await enqueueInvitationNotice(tx, {
        type:
          input.decision === "ACCEPTED"
            ? "TOURNAMENT_TEAM_INVITE_ACCEPTED"
            : "TOURNAMENT_TEAM_INVITE_DECLINED",
        tournamentId,
        entryId: saved.id,
        revision: saved.revision,
        actorUserId: managerId,
      });
      return serializeEntry(saved);
    });
  }

  decide(
    tournamentId: string,
    entryId: string,
    decision: TournamentEntryDecision["decision"],
  ): Promise<TournamentEntryRecord> {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      requireStatus(tournament, "REGISTRATION_OPEN", "TOURNAMENT_NOT_OPEN");
      const entry = await tx.tournamentEntry.findFirst({
        where: { id: entryId, tournamentId },
        select: entrySelect,
      });
      if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
      if (entry.status === decision) return serializeEntry(entry);
      if (entry.status !== "PENDING") {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_NOT_DECIDABLE",
          "This entry was already decided",
        );
      }
      if (decision === "ACCEPTED") await requireEntryCapacity(tx, tournament);
      const updated = await tx.tournamentEntry.update({
        where: { id: entryId },
        data: { status: decision, decidedAt: new Date(), revision: { increment: 1 } },
        select: entrySelect,
      });
      return serializeEntry(updated);
    });
  }

  withdraw(tournamentId: string, entryId: string): Promise<TournamentEntryRecord> {
    return this.db.$transaction(async (tx) => {
      requireStatus(
        await lockTournament(tx, tournamentId),
        "REGISTRATION_OPEN",
        "TOURNAMENT_NOT_OPEN",
      );
      const entry = await tx.tournamentEntry.findFirst({
        where: { id: entryId, tournamentId },
        select: entrySelect,
      });
      if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
      if (entry.status === "WITHDRAWN") return serializeEntry(entry);
      if (entry.status !== "PENDING" && entry.status !== "ACCEPTED") {
        throw new TournamentError(
          "TOURNAMENT_ENTRY_NOT_DECIDABLE",
          "This entry cannot be withdrawn",
        );
      }
      const updated = await tx.tournamentEntry.update({
        where: { id: entryId },
        data: { status: "WITHDRAWN", decidedAt: new Date(), revision: { increment: 1 } },
        select: entrySelect,
      });
      return serializeEntry(updated);
    });
  }

  start(
    tournamentId: string,
    seedOrder: readonly string[] | undefined,
    fieldFingerprint?: string,
  ): Promise<void> {
    return this.db.$transaction(async (tx) => {
      const locked = await lockTournament(tx, tournamentId);
      requireStatus(locked, "REGISTRATION_OPEN", "TOURNAMENT_NOT_OPEN");
      const entries = await tx.tournamentEntry.findMany({
        where: { tournamentId, status: { in: ["PENDING", "ACCEPTED"] } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { id: true, status: true },
      });
      if (entries.some((entry) => entry.status === "PENDING")) {
        throw new TournamentError(
          "TOURNAMENT_PENDING_ENTRIES",
          "Decide every pending entry before starting",
        );
      }
      const accepted = entries
        .filter((entry) => entry.status === "ACCEPTED")
        .map((entry) => entry.id);
      if (accepted.length < 2) {
        throw new TournamentError("TOURNAMENT_NOT_ENOUGH_TEAMS", "At least two teams are required");
      }
      const order = seedOrder ?? accepted;
      // Revalidated under the tournament lock: the field and seeding that start draws are the ones previewed.
      // Checked before the seed order: a field that changed since the preview is "stale", whatever its seeding.
      assertDrawCurrent(tournamentId, accepted, order, fieldFingerprint);
      validateSeedOrder(accepted, order);
      const now = new Date();
      for (const [index, entryId] of order.entries()) {
        await tx.tournamentEntry.update({ where: { id: entryId }, data: { seed: index + 1 } });
      }
      const defaultVenue =
        locked.venue === null ? undefined : tournamentVenueSchema.parse(locked.venue);
      if (locked.competition === "LEAGUE") {
        // Every Team meets every other once; matchday is the round, and no fixture has a winner yet.
        await tx.tournamentMatch.createMany({
          data: roundRobin(order).map((fixture) => ({
            tournamentId,
            ...(defaultVenue && { venue: defaultVenue }),
            round: fixture.matchday,
            position: fixture.position,
            homeEntryId: fixture.homeEntryId,
            awayEntryId: fixture.awayEntryId,
            winnerEntryId: null,
            completedAt: null,
          })),
        });
      } else {
        await tx.tournamentMatch.createMany({
          data: buildKnockoutBracket(order).map((match) => ({
            tournamentId,
            ...(defaultVenue && !match.winnerEntryId && { venue: defaultVenue }),
            round: match.round,
            position: match.position,
            homeEntryId: match.homeEntryId,
            awayEntryId: match.awayEntryId,
            winnerEntryId: match.winnerEntryId,
            completedAt: match.winnerEntryId ? now : null,
          })),
        });
      }
      await tx.tournament.update({
        where: { id: tournamentId },
        data: { status: "IN_PROGRESS", startedAt: now },
      });
    });
  }

  schedule(
    tournamentId: string,
    matchId: string,
    input: TournamentScheduleRecord,
  ): Promise<TournamentMatch> {
    return this.db.$transaction(async (tx) => {
      requireStatus(
        await lockTournament(tx, tournamentId),
        "IN_PROGRESS",
        "TOURNAMENT_NOT_IN_PROGRESS",
      );
      const match = await tx.tournamentMatch.findFirst({
        where: { id: matchId, tournamentId },
        select: matchSelect,
      });
      if (!match) throw new TournamentError("TOURNAMENT_MATCH_NOT_FOUND", "Match not found");
      if (match.completedAt) {
        throw new TournamentError(
          "TOURNAMENT_MATCH_RESULT_RECORDED",
          "This match is already complete",
        );
      }
      const updated = await tx.tournamentMatch.update({
        where: { id: matchId },
        data: {
          ...(input.scheduledAt !== undefined
            ? { scheduledAt: input.scheduledAt ? new Date(input.scheduledAt) : null }
            : {}),
          // Target only the chosen representation; the DB bridge also handles legacy writers.
          ...(input.venue !== undefined
            ? { venue: input.venue ?? Prisma.DbNull }
            : input.venueLabel !== undefined
              ? { venueLabel: input.venueLabel }
              : {}),
        },
        select: matchSelect,
      });
      return serializeMatch(updated);
    });
  }

  recordResult(
    tournamentId: string,
    matchId: string,
    input: TournamentMatchResult,
    recordedByUserId: string,
  ): Promise<TournamentMatch> {
    return this.db.$transaction(async (tx) => {
      const locked = await lockTournament(tx, tournamentId);
      requireStatus(locked, "IN_PROGRESS", "TOURNAMENT_NOT_IN_PROGRESS");
      const match = await findMatch(tx, tournamentId, matchId);
      await assertNotOfficiated(tx, this.guard, tournamentId, matchId);
      if (!match.homeEntryId || !match.awayEntryId) {
        throw new TournamentError("TOURNAMENT_MATCH_NOT_READY", "Both teams are not decided yet");
      }
      if (match.completedAt) {
        // A repeat of the recorded result is idempotent; a stored result is never overwritten here.
        if (sameResult(match, input)) return serializeMatch(match);
        throw new TournamentError(
          "TOURNAMENT_MATCH_RESULT_RECORDED",
          "A different result is already recorded for this match; correct it instead",
        );
      }
      const now = new Date();
      if (locked.competition === "LEAGUE") {
        const winnerEntryId = leagueWinnerOf(match, input);
        await writeResult(tx, matchId, input, winnerEntryId, now);
        await appendRevision(tx, matchId, 1, input, winnerEntryId, recordedByUserId, null);
        // A league result never advances anyone: the table and champion are recomputed instead.
        await settleLeague(tx, tournamentId, now);
        return serializeMatch(await findMatch(tx, tournamentId, matchId));
      }
      const winnerEntryId = winnerOf(match, input);
      await writeResult(tx, matchId, input, winnerEntryId, now);
      await appendRevision(tx, matchId, 1, input, winnerEntryId, recordedByUserId, null);
      await advanceBracket(tx, tournamentId, match, winnerEntryId, now);
      return serializeMatch(await findMatch(tx, tournamentId, matchId));
    });
  }

  /**
   * Applies a result confirmed from an official report. Everything a manual record does is done the same way (lock,
   * validation, winner, revision, bracket advancement), except the officiated-fixture guard: this is the official path.
   * It is idempotent on the report reference, and the confirmed facts are written in the same transaction, so a fact
   * exists exactly when its result does.
   */
  recordOfficialResult(record: OfficialResultRecord): Promise<TournamentMatch> {
    return this.db.$transaction((tx) => this.recordOfficialResultInTransaction(tx, record));
  }

  async recordOfficialResultInTransaction(
    tx: Prisma.TransactionClient,
    record: OfficialResultRecord,
  ): Promise<TournamentMatch> {
    const { tournamentId, matchId, result, reportRef, recordedByUserId, facts } = record;
    // The Tournament lock comes first. The replay check then runs under it, before the status and completion
    // checks: a concurrent identical replay that waited on the lock must see the stored result, even when the
    // first application has already completed the tournament.
    const locked = await lockTournament(tx, tournamentId);
    const replay = await tx.tournamentMatchResultRevision.findFirst({
      where: { matchId, officialReportRef: reportRef },
    });
    if (replay) return serializeMatch(await findMatch(tx, tournamentId, matchId));

    requireStatus(locked, "IN_PROGRESS", "TOURNAMENT_NOT_IN_PROGRESS");
    const match = await findMatch(tx, tournamentId, matchId);
    if (!match.homeEntryId || !match.awayEntryId) {
      throw new TournamentError("TOURNAMENT_MATCH_NOT_READY", "Both teams are not decided yet");
    }
    if (match.completedAt) {
      throw new TournamentError(
        "TOURNAMENT_MATCH_RESULT_RECORDED",
        "A result is already recorded for this match",
      );
    }
    const now = new Date();
    // Same competition rules as a manual record: a League draw has no winner and never advances anyone; the
    // table and champion are settled instead. Knockout keeps its winner rule and bracket advancement.
    const isLeague = locked.competition === "LEAGUE";
    if (isLeague && record.advancement) {
      throw new TournamentError(
        "TOURNAMENT_RESULT_INVALID",
        "League results cannot carry advancement",
      );
    }
    const winnerEntryId = isLeague
      ? leagueWinnerOf(match, result)
      : winnerOf(match, result, record.advancement);
    await writeResult(tx, matchId, result, winnerEntryId, now, record.advancement?.method ?? null);
    await appendRevision(tx, matchId, 1, result, winnerEntryId, recordedByUserId, null, {
      source: "OFFICIAL",
      officialReportRef: reportRef,
      advancementMethod: record.advancement?.method ?? null,
    });
    if (isLeague) {
      await settleLeague(tx, tournamentId, now);
    } else {
      await advanceBracket(tx, tournamentId, match, winnerEntryId as string, now);
    }
    if (facts.length > 0) {
      await tx.tournamentConfirmedFact.createMany({
        data: facts.map((fact) => ({ tournamentMatchId: matchId, ...fact })),
        skipDuplicates: true,
      });
    }
    return serializeMatch(await findMatch(tx, tournamentId, matchId));
  }

  /**
   * Replaces the current result with a corrected one and appends a revision; the original record stays in
   * the history. A changed winner moves into the next slot (or becomes the champion for the final), but only
   * while that next match has no result of its own: correct the later match first.
   */
  correctResult(
    tournamentId: string,
    matchId: string,
    input: TournamentResultCorrection,
    recordedByUserId: string,
  ): Promise<TournamentMatch> {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      if (tournament.status !== "IN_PROGRESS" && tournament.status !== "COMPLETED") {
        throw new TournamentError(
          "TOURNAMENT_NOT_IN_PROGRESS",
          "Results can be corrected only while a tournament is running or completed",
        );
      }
      const match = await findMatch(tx, tournamentId, matchId);
      const isLeague = tournament.competition === "LEAGUE";
      await assertNotOfficiated(tx, this.guard, tournamentId, matchId);
      // A league draw has a completed fixture with no winner, so completion alone identifies a result there.
      if (!match.completedAt || (!isLeague && !match.winnerEntryId)) {
        throw new TournamentError(
          "TOURNAMENT_MATCH_NOT_COMPLETED",
          "This match has no result to correct",
        );
      }
      if (sameResult(match, input)) return serializeMatch(match);
      if (isLeague) {
        const winnerEntryId = leagueWinnerOf(match, input);
        await writeResult(tx, matchId, input, winnerEntryId, match.completedAt);
        await appendRevision(
          tx,
          matchId,
          match._count.revisions + 1,
          input,
          winnerEntryId,
          recordedByUserId,
          input.reason,
        );
        await settleLeague(tx, tournamentId, new Date());
        return serializeMatch(await findMatch(tx, tournamentId, matchId));
      }
      const winnerEntryId = winnerOf(match, input);
      if (winnerEntryId !== match.winnerEntryId) {
        const entryCount = await tx.tournamentEntry.count({
          where: { tournamentId, status: "ACCEPTED" },
        });
        const next = advancementSlot(match.round, match.position, bracketRounds(entryCount));
        if (next) {
          const downstream = await tx.tournamentMatch.findUniqueOrThrow({
            where: {
              tournamentId_round_position: {
                tournamentId,
                round: next.round,
                position: next.position,
              },
            },
            select: { id: true, completedAt: true },
          });
          if (downstream.completedAt) {
            throw new TournamentError(
              "TOURNAMENT_CORRECTION_BLOCKED",
              "A later match that depends on this winner has already been played; changing the winner after that is not supported yet",
            );
          }
          await assertDownstreamUnprotected(tx, this.guard, downstream.id);
          await placeInSlot(tx, tournamentId, next, winnerEntryId);
        } else {
          await tx.tournament.update({
            where: { id: tournamentId },
            data: { championEntryId: winnerEntryId },
          });
        }
      }
      await writeResult(tx, matchId, input, winnerEntryId, match.completedAt);
      await appendRevision(
        tx,
        matchId,
        match._count.revisions + 1,
        input,
        winnerEntryId,
        recordedByUserId,
        input.reason,
      );
      return serializeMatch(await findMatch(tx, tournamentId, matchId));
    });
  }

  async confirmedFactsForUser(userId: string): Promise<ConfirmedFactView[]> {
    const rows = await this.db.tournamentConfirmedFact.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      include: { match: { select: { tournamentId: true, round: true, completedAt: true } } },
    });
    return rows.map((row) => ({
      tournamentId: row.match.tournamentId,
      tournamentMatchId: row.tournamentMatchId,
      round: row.match.round,
      role: row.role,
      teamEntryId: row.teamEntryId,
      appearance: row.appearance,
      goals: row.goals,
      assists: row.assists,
      playingSeconds: row.playingSeconds,
      yellowCards: row.yellowCards,
      redCards: row.redCards,
      fouls: row.fouls,
      confirmedAt: row.match.completedAt ?? row.createdAt,
    }));
  }

  async confirmedFactsForMatch(tournamentMatchId: string): Promise<ConfirmedFactRecord[]> {
    const rows = await this.db.tournamentConfirmedFact.findMany({
      where: { tournamentMatchId },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    });
    return rows.map((row) => ({
      userId: row.userId,
      role: row.role,
      teamEntryId: row.teamEntryId,
      appearance: row.appearance,
      goals: row.goals,
      assists: row.assists,
      playingSeconds: row.playingSeconds,
      yellowCards: row.yellowCards,
      redCards: row.redCards,
      fouls: row.fouls,
    }));
  }

  async resultHistory(tournamentId: string, matchId: string): Promise<TournamentResultRevision[]> {
    await findMatch(this.db, tournamentId, matchId);
    const rows = await this.db.tournamentMatchResultRevision.findMany({
      where: { matchId },
      orderBy: { revision: "asc" },
      select: {
        revision: true,
        homeScore: true,
        awayScore: true,
        homePenalties: true,
        awayPenalties: true,
        winnerEntryId: true,
        advancementMethod: true,
        reason: true,
        source: true,
        recordedAt: true,
      },
    });
    return rows.map((row) => ({ ...row, recordedAt: row.recordedAt.toISOString() }));
  }

  cancel(tournamentId: string): Promise<void> {
    return this.db.$transaction(async (tx) => {
      const tournament = await lockTournament(tx, tournamentId);
      if (tournament.status === "CANCELLED") return;
      if (tournament.status === "COMPLETED") {
        throw new TournamentError(
          "TOURNAMENT_NOT_CANCELLABLE",
          "A completed tournament cannot be cancelled",
        );
      }
      await assertNotOfficiated(tx, this.guard, tournamentId);
      await tx.tournament.update({ where: { id: tournamentId }, data: { status: "CANCELLED" } });
    });
  }

  async readFrozenLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
  ): Promise<TournamentFrozenLineup> {
    return this.db.$transaction(async (tx) => {
      await lockTournament(tx, tournamentId);
      const match = await findMatch(tx, tournamentId, matchId);
      if (match.homeEntryId !== entryId && match.awayEntryId !== entryId) {
        throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "That team is not in this match");
      }
      const rows = await tx.tournamentMatchLineup.findMany({
        where: { matchId, entryId },
        select: { userId: true, role: true },
        orderBy: { userId: "asc" },
      });
      if (!rows.length) return null;
      return {
        starterUserIds: rows.filter((row) => row.role === "STARTER").map((row) => row.userId),
        benchUserIds: rows.filter((row) => row.role === "BENCH").map((row) => row.userId),
      };
    });
  }

  freezeLineup(
    tournamentId: string,
    matchId: string,
    entryId: string,
    players: readonly { userId: string; role: "STARTER" | "BENCH" }[],
    frozenByUserId: string,
    verifySide: () => Promise<void>,
  ): Promise<void> {
    return this.db.$transaction(async (tx) => {
      requireStatus(
        await lockTournament(tx, tournamentId),
        "IN_PROGRESS",
        "TOURNAMENT_NOT_IN_PROGRESS",
      );
      const match = await findMatch(tx, tournamentId, matchId);
      if (match.homeEntryId !== entryId && match.awayEntryId !== entryId) {
        throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "That team is not in this match");
      }
      if (match.completedAt) {
        throw new TournamentError(
          "TOURNAMENT_LINEUP_LOCKED",
          "A completed match has no lineup to freeze",
        );
      }
      if ((await tx.tournamentMatchLineup.count({ where: { matchId, entryId } })) > 0) {
        throw new TournamentError(
          "TOURNAMENT_LINEUP_FROZEN",
          "This side's lineup is already frozen",
        );
      }
      const board = await tx.officiatingMatch.findUnique({
        where: { tournamentMatchId: matchId },
        select: { kickedOffAt: true },
      });
      if (board?.kickedOffAt) {
        throw new TournamentError(
          "TOURNAMENT_LINEUP_LOCKED",
          "This match already kicked off; its lineup can no longer change",
        );
      }
      // Membership and opposing-side overlap are checked after taking the Tournament lock.
      // This does not restrict the player's membership or lineups in any other match.
      await verifySide();
      const conflicts = await tx.tournamentMatchLineup.findMany({
        where: {
          matchId,
          entryId: { not: entryId },
          userId: { in: players.map(({ userId }) => userId) },
        },
        select: { userId: true },
        orderBy: { userId: "asc" },
      });
      if (conflicts.length) throw lineupOpposingSideError(conflicts.map(({ userId }) => userId));
      try {
        await tx.tournamentMatchLineup.createMany({
          data: players.map((player) => ({
            matchId,
            entryId,
            userId: player.userId,
            role: player.role,
            frozenByUserId,
          })),
        });
      } catch (error) {
        // The database key stays as a final invariant, including if an older writer races this one.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002" &&
          Array.isArray(error.meta?.target) &&
          error.meta.target.length === 2 &&
          error.meta.target.includes("matchId") &&
          error.meta.target.includes("userId")
        ) {
          throw lineupOpposingSideError();
        }
        throw error;
      }
    });
  }
}

function lineupOpposingSideError(conflictingPlayerIds?: readonly string[]) {
  return new TournamentError(
    "TOURNAMENT_LINEUP_OPPOSING_SIDE",
    "A player can only appear on one side in this match. Remove any player already in the opposing lineup from your starters or bench.",
    conflictingPlayerIds?.length ? { conflictingPlayerIds } : undefined,
  );
}

/**
 * A later fixture that depends on a winner is protected once it is officiated, has kicked off, or has a frozen
 * lineup: changing its participants would rewrite officiated or prepared history. Completion alone is not enough.
 */
async function assertDownstreamUnprotected(
  tx: Prisma.TransactionClient,
  guard: FixtureOfficiationGuard,
  downstreamMatchId: string,
): Promise<void> {
  const officiated = await guard.officiatedMatchIds(tx, [downstreamMatchId]);
  const frozen = await tx.tournamentMatchLineup.count({ where: { matchId: downstreamMatchId } });
  if (officiated.length > 0 || frozen > 0) {
    throw new TournamentError(
      "TOURNAMENT_CORRECTION_BLOCKED",
      "A later match that depends on this winner is already officiated or has a frozen lineup; changing the winner is not supported",
    );
  }
}

/** Manual result writes and cancellation stop at a fixture the Referee Board is officiating. The check runs under the tournament lock. */
async function assertNotOfficiated(
  tx: Prisma.TransactionClient,
  guard: FixtureOfficiationGuard,
  tournamentId: string,
  matchId?: string,
): Promise<void> {
  const ids = matchId
    ? [matchId]
    : (
        await tx.tournamentMatch.findMany({
          where: { tournamentId },
          select: { id: true },
        })
      ).map((match) => match.id);
  const officiated = await guard.officiatedMatchIds(tx, ids);
  if (officiated.length > 0) {
    throw new TournamentError(
      "TOURNAMENT_FIXTURE_OFFICIATED",
      "This fixture is officiated on the Referee Board; its result is not recorded manually",
    );
  }
}
