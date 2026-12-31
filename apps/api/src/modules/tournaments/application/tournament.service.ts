import { countryCodeSchema, type CountryCode } from "@hooma/contracts/countries";
import type { FixtureFilters } from "@hooma/contracts/team-games";
import { parseStreamLink, streamLinkAddress } from "@hooma/contracts/arena-live";
import type { PublicTeamFixturePage } from "@hooma/contracts/team-games";
import type {
  TournamentCoachingBoard,
  TournamentTeamHistory,
  TournamentCoachingFixture,
  TournamentCreate,
  TournamentDetail,
  TournamentDrawPreview,
  TournamentDrawPreviewInput,
  TournamentEntry,
  TournamentEntryView,
  TournamentEntryDecision,
  TournamentInvitationDecision,
  TournamentListQuery,
  TournamentMatch,
  TournamentMatchResult,
  TournamentMatchSchedule,
  TournamentResultCorrection,
  TournamentResultRevision,
  TournamentStart,
  TournamentSummary,
  TournamentLineupFreeze,
  TournamentFrozenLineup,
  TournamentTeamFacts,
  TournamentViewerTeamStats,
  TournamentVenue,
  TournamentVenueSelection,
} from "@hooma/contracts/tournaments";
import { TournamentError } from "../domain/tournament-error.js";
import { acceptedField, drawFingerprint, validateSeedOrder } from "../domain/draw.js";
import { bracketRounds, buildKnockoutBracket } from "../domain/knockout-bracket.js";
import { leagueStandings, roundRobin } from "../domain/league.js";
import type {
  ConfirmedFactView,
  ConfirmedFactRecord,
  OfficialResultRecord,
  TournamentEntryRecord,
  TournamentRecord,
  TournamentRepository,
} from "./tournament.repository.js";

interface TournamentVenues {
  pitchVenue(
    placeId: string,
  ): Promise<{ name: string; city: string | null; countryCode: string | null }>;
  communityVenue(communityId: string): Promise<{ name: string; city: string | null }>;
  pitchGeographies?(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, { city: string | null; countryCode: string | null }>>;
  pitchPlaceIdsInCountry?(country: CountryCode): Promise<readonly string[]>;
}

/** What Tournaments needs to know about a Team; the Teams domain keeps its own authority. */
export interface TournamentTeams {
  publicTeamIdsInCountry(country: CountryCode): Promise<readonly string[]>;
  canManageTeamEvents(teamId: string, userId: string): Promise<boolean>;
  /** The Team's current active player user IDs: the pool a frozen lineup is drawn from. */
  activeMemberIds(teamId: string): Promise<ReadonlySet<string>>;
  publicIdentities(
    teamIds: readonly string[],
  ): Promise<ReadonlyArray<{ id: string; name: string; badgeUrl: string | null }>>;
}

function withPitchGeography(
  venue: TournamentVenue | null | undefined,
  places: ReadonlyMap<string, { city: string | null; countryCode: string | null }> | undefined,
): TournamentVenue | undefined {
  if (!venue) return undefined;
  if (venue.kind !== "PITCH") return venue;
  const place = places?.get(venue.placeId);
  const country = countryCodeSchema.safeParse(place?.countryCode).data;
  return {
    ...venue,
    ...(place?.city && { venueCity: place.city }),
    ...(country && { venueCountryCode: country }),
  };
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
    ...(record.venue && { venue: record.venue }),
    format: record.format,
    competition: record.competition,
    ...(record.extraTime && { extraTime: record.extraTime }),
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
    private readonly liveMatchFacts?: (matchId: string) => Promise<ConfirmedFactRecord[]>,
    private readonly viewerMatchStats?: (
      matchId: string,
      entries: { home: string | null; away: string | null },
    ) => Promise<Pick<
      TournamentViewerTeamStats,
      "home" | "away" | "tracked" | "live" | "events"
    > | null>,
    private readonly venues?: TournamentVenues,
  ) {}

  async create(userId: string, input: TournamentCreate) {
    const { venue, ...body } = input;
    return toSummary(
      await this.repository.create(userId, {
        ...body,
        ...(venue && { venue: await this.resolveVenue(venue) }),
      }),
    );
  }

  async publicFixtures(
    cursor?: string,
    live?: boolean,
    { country, venueCountry, ...filters }: FixtureFilters = {},
  ): Promise<PublicTeamFixturePage> {
    const countryTeamIds = country ? await this.teams.publicTeamIdsInCountry(country) : undefined;
    if (countryTeamIds?.length === 0) return { items: [], nextCursor: null };
    const venuePlaceIds = venueCountry
      ? ((await this.venues?.pitchPlaceIdsInCountry?.(venueCountry)) ?? [])
      : undefined;
    const page = await this.repository.publicFixtures(cursor, live, {
      ...filters,
      ...(countryTeamIds ? { countryTeamIds } : {}),
      ...(venueCountry ? { venueCountry, venuePlaceIds } : {}),
    });
    const teamIds = [...new Set(page.items.flatMap((row) => [row.homeTeamId, row.awayTeamId]))];
    const placeIds = [
      ...new Set(page.items.flatMap((row) => (row.venuePlaceId ? [row.venuePlaceId] : []))),
    ];
    const [identities, geographies] = await Promise.all([
      this.teams.publicIdentities(teamIds),
      placeIds.length ? this.venues?.pitchGeographies?.(placeIds) : undefined,
    ]);
    const teams = new Map(identities.map((team) => [team.id, team]));
    return {
      nextCursor: page.nextCursor,
      items: page.items.map(({ homeTeamId, awayTeamId, venuePlaceId, ...row }) => {
        const place = venuePlaceId ? geographies?.get(venuePlaceId) : undefined;
        return {
          ...row,
          ...(place?.city && { venueCity: place.city }),
          ...(place?.countryCode && { venueCountryCode: place.countryCode }),
          home: teams.get(homeTeamId) ?? null,
          away: teams.get(awayTeamId) ?? null,
        };
      }),
    };
  }

  async setMatchBroadcast(userId: string, tournamentId: string, matchId: string, link: string) {
    await this.requireOrganizer(userId, tournamentId);
    const stream = link ? parseStreamLink(link) : null;
    if (link && !stream)
      throw new TournamentError("TOURNAMENT_RESULT_INVALID", "Invalid stream link");
    if (
      !(await this.repository.setMatchBroadcast(
        tournamentId,
        matchId,
        userId,
        stream && streamLinkAddress(stream),
      ))
    )
      throw new TournamentError("TOURNAMENT_NOT_FOUND", "Match not found");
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
  async detail(userId: string | null, tournamentId: string): Promise<TournamentDetail> {
    const record = await this.repository.getDetail(tournamentId);
    if (!record) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    const isOrganizer = record.organizerUserId === userId;
    const manages = new Map<string, boolean>();
    const canManage = async (teamId: string) => {
      const known = manages.get(teamId);
      if (known !== undefined) return known;
      const allowed = userId !== null && (await this.teams.canManageTeamEvents(teamId, userId));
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
      const manager = await canManage(entry.teamId);
      entries.push({
        ...entryView(entry, identities.get(entry.teamId) ?? null),
        // The same authority the withdraw command applies: the organizer or a current Team manager.
        canManageLineup: manager,
        ...(manager &&
          entry.status === "INVITED" &&
          record.status === "REGISTRATION_OPEN" && {
            invitationRevision: entry.revision,
          }),
        canWithdraw:
          record.status === "REGISTRATION_OPEN" &&
          (entry.status === "PENDING" || entry.status === "ACCEPTED") &&
          (isOrganizer || manager),
        // Only an accepted entry has a coaching board, and only its Team's coach may open it.
        canCoach: entry.status === "ACCEPTED" && manager,
      });
    }
    // The table reads official results only; a knockout has no table.
    const standings =
      record.competition === "LEAGUE"
        ? leagueStandings(
            [
              ...new Set(record.matches.flatMap((match) => [match.homeEntryId, match.awayEntryId])),
            ].filter((id): id is string => id !== null),
            record.matches,
          )
        : [];
    const locations = await this.pitchLocations([
      record.venue,
      ...record.matches.map((match) => match.venue),
    ]);
    const venue = withPitchGeography(record.venue, locations);
    return {
      ...toSummary(record),
      ...(venue && { venue }),
      isOrganizer,
      entries,
      matches: record.matches.map((match) => {
        const venue = withPitchGeography(match.venue, locations);
        return venue ? { ...match, venue } : match;
      }),
      standings,
    };
  }

  /**
   * A Team's competition archive, for its coach only: the accepted entries of the Team with official counts. It is
   * private by default (V6 decision 9) and never shows another Team's entries.
   */
  async teamHistory(userId: string, teamId: string): Promise<TournamentTeamHistory> {
    if (!(await this.teams.canManageTeamEvents(teamId, userId))) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a coach of this team can open its competition archive",
      );
    }
    const items = await this.repository.listTeamEntries(teamId);
    return {
      items: items.map((item) => ({
        tournamentId: item.tournament.id,
        name: item.tournament.name,
        format: item.tournament.format,
        status: item.tournament.status,
        createdAt: item.createdAt,
        entryId: item.entryId,
        played: item.played,
        wins: item.wins,
      })),
    };
  }

  /**
   * The coaching board of one accepted entry. Authority is the Teams capability a coach holds (the same one that
   * governs the entry itself), never the organizer role or public visibility. Every fact is an official Tournament
   * fact; nothing is estimated and no other side's private data is returned.
   */
  async coachingBoard(
    userId: string,
    tournamentId: string,
    entryId: string,
  ): Promise<TournamentCoachingBoard> {
    const record = await this.repository.getDetail(tournamentId);
    if (!record) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    const entry = record.entries.find((candidate) => candidate.id === entryId);
    if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
    if (!(await this.teams.canManageTeamEvents(entry.teamId, userId))) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a coach of this team can open its coaching board",
      );
    }
    // A pending, rejected or withdrawn entry has no board; the coach gets the same answer as for a missing entry.
    if (entry.status !== "ACCEPTED") {
      throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
    }
    const teamOf = new Map(record.entries.map((candidate) => [candidate.id, candidate.teamId]));
    const mine = record.matches.filter(
      (match) => match.homeEntryId === entry.id || match.awayEntryId === entry.id,
    );
    const teamIds = [
      ...new Set([
        entry.teamId,
        ...mine.flatMap((match) =>
          [match.homeEntryId, match.awayEntryId]
            .map((id) => (id ? teamOf.get(id) : undefined))
            .filter((id): id is string => Boolean(id)),
        ),
      ]),
    ];
    const identities = new Map(
      (await this.teams.publicIdentities(teamIds)).map((team) => [team.id, team]),
    );
    const toFixture = (match: TournamentMatch): TournamentCoachingFixture => {
      const mineIsHome = match.homeEntryId === entry.id;
      const opponentEntryId = mineIsHome ? match.awayEntryId : match.homeEntryId;
      const opponentTeamId = opponentEntryId ? teamOf.get(opponentEntryId) : undefined;
      const played = match.homeScore !== null && match.awayScore !== null;
      return {
        matchId: match.id,
        round: match.round,
        position: match.position,
        scheduledAt: match.scheduledAt,
        venueLabel: match.venueLabel,
        opponent: opponentTeamId ? (identities.get(opponentTeamId) ?? null) : null,
        scoreFor: played ? (mineIsHome ? match.homeScore : match.awayScore) : null,
        scoreAgainst: played ? (mineIsHome ? match.awayScore : match.homeScore) : null,
        penaltiesFor: played ? (mineIsHome ? match.homePenalties : match.awayPenalties) : null,
        penaltiesAgainst: played ? (mineIsHome ? match.awayPenalties : match.homePenalties) : null,
        outcome: played ? (match.winnerEntryId === entry.id ? "WON" : "LOST") : null,
      };
    };
    // A bye advances without a played score; it is neither an upcoming fixture nor a result.
    const isBye = (match: TournamentMatch) =>
      match.winnerEntryId !== null && match.homeScore === null;
    const played = mine
      .filter((match) => match.homeScore !== null && match.awayScore !== null)
      .sort((a, b) => b.round - a.round || b.position - a.position);
    const upcoming = mine
      .filter((match) => match.homeScore === null && !isBye(match))
      .sort((a, b) => a.round - b.round || a.position - b.position)[0];
    return {
      tournament: toSummary(record),
      totalRounds: Math.max(1, ...record.matches.map((match) => match.round)),
      entry: entryView(entry, identities.get(entry.teamId) ?? null),
      nextFixture: upcoming ? toFixture(upcoming) : null,
      results: played.map(toFixture),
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

  async invite(userId: string, tournamentId: string, teamId: string) {
    return this.entryWithTeam(await this.repository.invite(tournamentId, teamId, userId));
  }

  async respondToInvitation(
    userId: string,
    tournamentId: string,
    entryId: string,
    input: TournamentInvitationDecision,
  ) {
    return this.entryWithTeam(
      await this.repository.respondToInvitation(tournamentId, entryId, userId, input),
    );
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
    // A league's preview is its round robin: matchdays are the rounds, and no fixture is a bye.
    const matches =
      record.competition === "LEAGUE"
        ? roundRobin(order).map((fixture) => ({
            round: fixture.matchday,
            position: fixture.position,
            homeEntryId: fixture.homeEntryId,
            awayEntryId: fixture.awayEntryId,
            winnerEntryId: null,
          }))
        : buildKnockoutBracket(order);
    const byes = matches.filter((match) => match.winnerEntryId !== null).length;
    const rounds =
      record.competition === "LEAGUE"
        ? Math.max(1, ...matches.map((match) => match.round))
        : bracketRounds(order.length);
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
      rounds,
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
    const { venue, ...changes } = input;
    const scheduled = await this.repository.schedule(tournamentId, matchId, {
      ...changes,
      ...(venue !== undefined && { venue: venue === null ? null : await this.resolveVenue(venue) }),
    });
    const resolved = withPitchGeography(
      scheduled.venue,
      await this.pitchLocations([scheduled.venue]),
    );
    return resolved ? { ...scheduled, venue: resolved } : scheduled;
  }

  private async pitchLocations(venues: readonly (TournamentVenue | null | undefined)[]) {
    const ids = [
      ...new Set(venues.flatMap((venue) => (venue?.kind === "PITCH" ? [venue.placeId] : []))),
    ];
    return ids.length ? this.venues?.pitchGeographies?.(ids) : undefined;
  }

  private async resolveVenue(venue: TournamentVenueSelection): Promise<TournamentVenue> {
    if (venue.kind === "ADDRESS") return venue;
    if (!this.venues)
      throw new TournamentError(
        "TOURNAMENT_VENUE_UNAVAILABLE",
        "Venue selection is temporarily unavailable",
      );
    if (venue.kind === "PITCH") {
      const place = await this.venues.pitchVenue(venue.placeId);
      return { ...venue, name: place.name };
    }
    const community = await this.venues.communityVenue(venue.communityId);
    return { ...venue, name: community.name, ...(community.city && { venueCity: community.city }) };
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

  /** A current manager may read only their own fixture side's frozen lineup. */
  async readFrozenLineup(
    userId: string,
    tournamentId: string,
    matchId: string,
    entryId: string,
  ): Promise<TournamentFrozenLineup> {
    await this.requireTournament(tournamentId);
    const entry = await this.repository.findEntry(tournamentId, entryId);
    if (!entry) throw new TournamentError("TOURNAMENT_ENTRY_NOT_FOUND", "Entry not found");
    if (!(await this.teams.canManageTeamEvents(entry.teamId, userId))) {
      throw new TournamentError(
        "TOURNAMENT_TEAM_MANAGER_REQUIRED",
        "Only a manager of this Team can read its frozen lineup",
      );
    }
    return this.repository.readFrozenLineup(tournamentId, matchId, entryId);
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
      const selectedIds = [...input.starterUserIds, ...input.benchUserIds];
      const ineligiblePlayerIds = selectedIds.filter((id) => !members.has(id));
      if (ineligiblePlayerIds.length) {
        // Echo only IDs supplied by this authorized manager, never the opposing roster.
        throw new TournamentError(
          "TOURNAMENT_LINEUP_INVALID",
          "Every lineup player must be an active member of this Team",
          { ineligiblePlayerIds },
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

  /**
   * The team statistics of one fixture. Authority is the organizer, or a current manager of a Team in the fixture
   * through Teams' capability; public visibility and any other user are refused, never answered with an empty list.
   * Before full time, project the same authorized match facts directly from the officiating log.
   */
  async teamFacts(
    userId: string,
    tournamentId: string,
    matchId: string,
  ): Promise<TournamentTeamFacts> {
    const tournament = await this.requireTournament(tournamentId);
    const record = await this.repository.getDetail(tournamentId);
    if (!record) throw new TournamentError("TOURNAMENT_NOT_FOUND", "Tournament not found");
    const match = record.matches.find((candidate) => candidate.id === matchId);
    if (!match) throw new TournamentError("TOURNAMENT_MATCH_NOT_FOUND", "Match not found");
    let allowed = tournament.organizerUserId === userId;
    if (!allowed) {
      for (const entryId of [match.homeEntryId, match.awayEntryId]) {
        const entry = record.entries.find((candidate) => candidate.id === entryId);
        if (entry && (await this.teams.canManageTeamEvents(entry.teamId, userId))) {
          allowed = true;
          break;
        }
      }
    }
    if (!allowed) {
      throw new TournamentError(
        "TOURNAMENT_FORBIDDEN",
        "Only the organizer or a coach of a team in this fixture can read its statistics",
      );
    }
    const confirmed = await this.repository.confirmedFactsForMatch(matchId);
    const live =
      confirmed.length === 0 && !match.completedAt
        ? ((await this.liveMatchFacts?.(matchId)) ?? [])
        : [];
    const facts = confirmed.length > 0 ? confirmed : live;
    return {
      tournamentId,
      tournamentMatchId: matchId,
      tracked: facts.some((fact) => fact.role === "REFEREE"),
      live: live.length > 0,
      players: facts
        .filter((fact) => fact.role === "PLAYER")
        .map((fact) => ({
          userId: fact.userId,
          teamEntryId: fact.teamEntryId,
          appearance: fact.appearance,
          goals: fact.goals,
          assists: fact.assists ?? 0,
          playingSeconds: fact.playingSeconds ?? null,
          yellowCards: fact.yellowCards,
          redCards: fact.redCards,
          fouls: fact.fouls,
        })),
    };
  }

  /**
   * Public-to-members aggregate for a tournament fixture. The tournament's own detail read defines viewer access;
   * only canonical confirmed/live facts are summed here. Individual player identities never leave this service.
   */
  async viewerTeamStats(
    userId: string | null,
    tournamentId: string,
    matchId: string,
  ): Promise<TournamentViewerTeamStats> {
    const detail = await this.detail(userId, tournamentId);
    const match = detail.matches.find((candidate) => candidate.id === matchId);
    if (!match) throw new TournamentError("TOURNAMENT_MATCH_NOT_FOUND", "Match not found");
    const viewerStats = await this.viewerMatchStats?.(matchId, {
      home: match.homeEntryId,
      away: match.awayEntryId,
    });
    if (viewerStats) return { tournamentId, tournamentMatchId: matchId, ...viewerStats };
    const confirmed = await this.repository.confirmedFactsForMatch(matchId);
    const live =
      confirmed.length === 0 && !match.completedAt
        ? ((await this.liveMatchFacts?.(matchId)) ?? [])
        : [];
    const facts = confirmed.length > 0 ? confirmed : live;
    const aggregate = (entryId: string | null) => {
      if (!entryId) return null;
      const players = facts.filter(
        (fact) => fact.role === "PLAYER" && fact.teamEntryId === entryId,
      );
      if (players.length === 0) return null;
      const sum = (values: Array<number | undefined>): number | null =>
        values.every((value) => value !== undefined)
          ? values.reduce<number>((total, value) => total + (value ?? 0), 0)
          : null;
      return {
        appearances: players.filter((fact) => fact.appearance).length,
        goals: sum(players.map((fact) => fact.goals)) ?? 0,
        assists: sum(players.map((fact) => fact.assists)),
        yellowCards: sum(players.map((fact) => fact.yellowCards)) ?? 0,
        redCards: sum(players.map((fact) => fact.redCards)) ?? 0,
        fouls: sum(players.map((fact) => fact.fouls)) ?? 0,
        substitutions: null,
      };
    };
    return {
      tournamentId,
      tournamentMatchId: matchId,
      tracked: facts.some((fact) => fact.role === "REFEREE"),
      live: live.length > 0,
      events: null,
      home: aggregate(match.homeEntryId),
      away: aggregate(match.awayEntryId),
    };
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
