import type {
  TournamentCreate,
  TournamentDetail,
  TournamentDrawPreview,
  TournamentDrawPreviewInput,
  TournamentEntry,
  TournamentEntryView,
  TournamentEntryDecision,
  TournamentListQuery,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentResultRevision,
  TournamentStart,
  TournamentSummary,
  TournamentLineupFreeze,
} from "@hooma/contracts/tournaments";
import { TournamentError } from "../domain/tournament-error.js";
import { acceptedField, drawFingerprint, validateSeedOrder } from "../domain/draw.js";
import { bracketRounds, buildKnockoutBracket } from "../domain/knockout-bracket.js";
import type {
  ConfirmedFactView,
  OfficialResultRecord,
  TournamentEntryRecord,
  TournamentRecord,
  TournamentRepository,
} from "./tournament.repository.js";

/** What Tournaments needs to know about a Team; the Teams domain keeps its own authority. */
export interface TournamentTeams {
  canManageTeamEvents(teamId: string, userId: string): Promise<boolean>;
  /** The Team's current active player user IDs: the pool a frozen lineup is drawn from. */
  activeMemberIds(teamId: string): Promise<ReadonlySet<string>>;
  publicIdentities(
    teamIds: readonly string[],
  ): Promise<ReadonlyArray<{ id: string; name: string; badgeUrl: string | null }>>;
}

function entryView(
  entry: TournamentEntryRecord,
  team: { id: string; name: string; badgeUrl: string | null } | null,
): TournamentEntry {
  return {
    id: entry.id,
    team,
    status: entry.status,
    seed: entry.seed,
    createdAt: entry.createdAt,
  };
}

/** The public summary of a tournament: the organizer's identity is exposed only as `isOrganizer`. */
function toSummary(record: TournamentRecord): TournamentSummary {
  return {
    id: record.id,
    name: record.name,
    description: record.description,
    format: record.format,
    maxTeams: record.maxTeams,
    timezone: record.timezone,
    status: record.status,
    acceptedTeams: record.acceptedTeams,
    championEntryId: record.championEntryId,
    createdAt: record.createdAt,
  };
}

export class TournamentService {
  constructor(
    private readonly repository: TournamentRepository,
    private readonly teams: TournamentTeams,
  ) {}

  async create(userId: string, input: TournamentCreate) {
    return toSummary(await this.repository.create(userId, input));
  }

  async list(query: TournamentListQuery) {
    const page = await this.repository.list(query);
    return { items: page.items.map(toSummary), nextCursor: page.nextCursor };
  }

  /**
   * The organizer sees every live entry. Everyone else sees accepted entries, plus the entries of Teams
   * they can manage, so a pending or declined request is never exposed to the public. An entry whose
   * Team is no longer publicly identifiable keeps its place in the bracket with `team: null`: history
   * stays intact and no private Team information or substitute identity is shown.
   */
  async detail(userId: string, tournamentId: string): Promise<TournamentDetail> {
    const record = await this.repository.getDetail(tournamentId);
    if (!record) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    const isOrganizer = record.organizerUserId === userId;
    const manages = new Map<string, boolean>();
    const canManage = async (teamId: string) => {
      const known = manages.get(teamId);
      if (known !== undefined) return known;
      const allowed = await this.teams.canManageTeamEvents(teamId, userId);
      manages.set(teamId, allowed);
      return allowed;
    };
    const visible: TournamentEntryRecord[] = [];
    for (const entry of record.entries) {
      if (isOrganizer || entry.status === "ACCEPTED" || (await canManage(entry.teamId))) {
        visible.push(entry);
      }
    }
    const identities = new Map(
      (await this.teams.publicIdentities(visible.map((entry) => entry.teamId))).map((team) => [
        team.id,
        team,
      ]),
    );
    const entries: TournamentEntryView[] = [];
    for (const entry of visible) {
      entries.push({
        ...entryView(entry, identities.get(entry.teamId) ?? null),
        // The same authority the withdraw command applies: the organizer or a current Team manager.
        canManageLineup: await canManage(entry.teamId),
        canWithdraw:
          record.status === "REGISTRATION_OPEN" &&
          (entry.status === "PENDING" || entry.status === "ACCEPTED") &&
          (isOrganizer || (await canManage(entry.teamId))),
      });
    }
    return {
      ...toSummary(record),
      isOrganizer,
      entries,
      matches: [...record.matches],
    };
  }

  async register(userId: string, tournamentId: string, teamId: string) {
    await this.requireTournament(tournamentId);
    if (!(await this.teams.canManageTeamEvents(teamId, userId))) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a manager of the team can enter it",
      );
    }
    const [team] = await this.teams.publicIdentities([teamId]);
    if (!team) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_NOT_AVAILABLE",
        "This team cannot enter a tournament",
      );
    }
    const entry = await this.repository.register(tournamentId, teamId, userId);
    return entryView(entry, team);
  }

  async decide(
    userId: string,
    tournamentId: string,
    entryId: string,
    decision: TournamentEntryDecision["decision"],
  ) {
    await this.requireOrganizer(userId, tournamentId);
    const entry = await this.repository.decide(tournamentId, entryId, decision);
    return this.entryWithTeam(entry);
  }

  async withdraw(userId: string, tournamentId: string, entryId: string) {
    const tournament = await this.requireTournament(tournamentId);
    const entry = await this.repository.findEntry(tournamentId, entryId);
    if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
    if (
      tournament.organizerUserId !== userId &&
      !(await this.teams.canManageTeamEvents(entry.teamId, userId))
    ) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a manager of the team or the organizer can withdraw it",
      );
    }
    return this.entryWithTeam(await this.repository.withdraw(tournamentId, entryId));
  }

  /**
   * The draw as start would create it, computed from the accepted field. Read-only: nothing is written, and the
   * returned fingerprint is what the organizer sends back to start.
   */
  async drawPreview(
    userId: string,
    tournamentId: string,
    input: TournamentDrawPreviewInput,
  ): Promise<TournamentDrawPreview> {
    await this.requireOrganizer(userId, tournamentId);
    const record = await this.repository.getDetail(tournamentId);
    if (!record) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    if (record.status !== "REGISTRATION_OPEN") {
      throw new TournamentError(
        "TOURNAMENT_NOT_OPEN",
        "A draw can be previewed only before the tournament starts",
      );
    }
    const entries = record.entries;
    const accepted = acceptedField(entries);
    if (accepted.length < 2) {
      throw new TournamentError("TOURNAMENT_NOT_ENOUGH_TEAMS", "At least two teams are required");
    }
    const order = input.seedOrder ?? accepted;
    validateSeedOrder(accepted, order);
    const teamOf = new Map(entries.map((entry) => [entry.id, entry.teamId]));
    const identities = new Map(
      (await this.teams.publicIdentities(order.map((id) => teamOf.get(id) as string))).map(
        (team) => [team.id, team],
      ),
    );
    const matches = buildKnockoutBracket(order);
    const byes = matches.filter((match) => match.winnerEntryId !== null).length;
    const pendingEntries = entries.filter((entry) => entry.status === "PENDING").length;
    return {
      fieldFingerprint: drawFingerprint(tournamentId, accepted, order),
      seeds: order.map((entryId, index) => {
        const teamId = teamOf.get(entryId) as string;
        const team = identities.get(teamId);
        return {
          entryId,
          seed: index + 1,
          team: team ? { id: team.id, name: team.name, badgeUrl: team.badgeUrl } : null,
        };
      }),
      rounds: bracketRounds(order.length),
      matches: matches.map((match) => ({
        round: match.round,
        position: match.position,
        homeEntryId: match.homeEntryId,
        awayEntryId: match.awayEntryId,
        winnerEntryId: match.winnerEntryId,
      })),
      playedMatches: matches.length - byes,
      byes,
      pendingEntries,
      canStart: pendingEntries === 0 && accepted.length >= 2,
    };
  }

  async start(userId: string, tournamentId: string, input: TournamentStart) {
    await this.requireOrganizer(userId, tournamentId);
    await this.repository.start(tournamentId, input.seedOrder, input.fieldFingerprint);
    return this.detail(userId, tournamentId);
  }

  async schedule(
    userId: string,
    tournamentId: string,
    matchId: string,
    input: TournamentMatchSchedule,
  ): Promise<TournamentMatch> {
    await this.requireOrganizer(userId, tournamentId);
    return this.repository.schedule(tournamentId, matchId, input);
  }

  async recordResult(
    userId: string,
    tournamentId: string,
    matchId: string,
    input: TournamentMatchResult,
  ): Promise<TournamentMatch> {
    await this.requireOrganizer(userId, tournamentId);
    return this.repository.recordResult(tournamentId, matchId, input, userId);
  }

  async correctResult(
    userId: string,
    tournamentId: string,
    matchId: string,
    input: TournamentResultCorrection,
  ): Promise<TournamentMatch> {
    await this.requireOrganizer(userId, tournamentId);
    return this.repository.correctResult(tournamentId, matchId, input, userId);
  }

  /**
   * Internal, not an HTTP entry point: the officiating confirmation saga calls this through a bootstrap port.
   * Tournament authorizes nothing here; the officiating organizer check happens before the call.
   * Replaying the same reportRef applies nothing new.
   */
  async applyOfficialResult(record: OfficialResultRecord): Promise<TournamentMatch> {
    return this.repository.recordOfficialResult(record);
  }

  /** Self-only: a person reads the confirmed facts about their own canonical User ID. */
  async confirmedFactsForUser(userId: string, requesterId: string): Promise<ConfirmedFactView[]> {
    if (userId !== requesterId) {
      throw new TournamentError(
        "TOURNAMENT_FORBIDDEN",
        "Confirmed facts are visible to their owner only",
      );
    }
    return this.repository.confirmedFactsForUser(userId);
  }

  async resultHistory(tournamentId: string, matchId: string): Promise<TournamentResultRevision[]> {
    await this.requireTournament(tournamentId);
    return this.repository.resultHistory(tournamentId, matchId);
  }

  /** A Team manager freezes their side's lineup for one fixture before kickoff. */
  async freezeLineup(
    userId: string,
    tournamentId: string,
    matchId: string,
    entryId: string,
    input: TournamentLineupFreeze,
  ): Promise<void> {
    await this.requireTournament(tournamentId);
    const entry = await this.repository.findEntry(tournamentId, entryId);
    if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
    // Authority first: a caller who may not manage this Team is refused before any match state is revealed.
    if (!(await this.teams.canManageTeamEvents(entry.teamId, userId))) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a manager of this Team can freeze its lineup",
      );
    }
    // Membership is checked by the repository after it takes the tournament lock, in the same transaction as the
    // insert. Teams owns membership; the Tournament side only reads it through the Teams port.
    const verifySide = async () => {
      const members = await this.teams.activeMemberIds(entry.teamId);
      const everyone = [...input.starterUserIds, ...input.benchUserIds];
      if (everyone.some((id) => !members.has(id))) {
        throw new TournamentError(
          "TOURNAMENT_LINEUP_INVALID",
          "Every lineup player must be an active member of this Team",
        );
      }
    };
    await this.repository.freezeLineup(
      tournamentId,
      matchId,
      entryId,
      [
        ...input.starterUserIds.map((userId) => ({ userId, role: "STARTER" as const })),
        ...input.benchUserIds.map((userId) => ({ userId, role: "BENCH" as const })),
      ],
      userId,
      verifySide,
    );
  }

  async cancel(userId: string, tournamentId: string): Promise<void> {
    await this.requireOrganizer(userId, tournamentId);
    await this.repository.cancel(tournamentId);
  }

  private async requireTournament(tournamentId: string): Promise<TournamentRecord> {
    const tournament = await this.repository.find(tournamentId);
    if (!tournament) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    return tournament;
  }

  private async requireOrganizer(userId: string, tournamentId: string): Promise<void> {
    const tournament = await this.requireTournament(tournamentId);
    if (tournament.organizerUserId !== userId) {
      throw new TournamentError("TOURNAMENT_FORBIDDEN", "Only the organizer can do this");
    }
  }

  private async entryWithTeam(entry: TournamentEntryRecord): Promise<TournamentEntry> {
    const [team] = await this.teams.publicIdentities([entry.teamId]);
    return entryView(entry, team ?? null);
  }
}
