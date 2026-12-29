import type { CountryCode } from "@hooma/contracts/countries";
import type { FixtureFilters } from "@hooma/contracts/team-games";
import type { PublicTeamFixture, PublicTeamFixturePage } from "@hooma/contracts/team-games";
import type {
  TeamCapabilityInput,
  TeamChallengeCreateInput,
  TeamCreateInput,
  TeamLineupInput,
  TeamUpdateInput,
} from "@hooma/contracts";

export interface TeamListInput {
  limit: number;
  cursor?: string;
  search?: string;
  city?: string;
  houma?: string;
}

export interface TeamPublicIdentity {
  readonly id: string;
  readonly name: string;
  readonly badgeUrl: string | null;
}

export interface TeamAccessRecord {
  readonly communityId: string | null;
  readonly responsibility: "COACH" | "ASSISTANT" | null;
  readonly grants: readonly TeamCapabilityInput[];
  readonly communityRole: "FOUNDER" | "COACH" | "MEMBER" | null;
}

export interface TeamChallengeRecord {
  readonly id: string;
  readonly challengerTeamId: string;
  readonly challengedTeamId: string;
  readonly status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
}

export interface TeamRepository {
  listPublic(input: TeamListInput): Promise<unknown>;
  publicFixtures(
    cursor?: string,
    live?: boolean,
    filters?: FixtureFilters,
  ): Promise<PublicTeamFixturePage>;
  publicTeamIdsInCountry(country: CountryCode): Promise<string[]>;
  publicFixture(kind: "challenge" | "game", id: string): Promise<PublicTeamFixture | null>;
  gameBroadcast(gameId: string, userId: string): Promise<{ broadcastLink: string | null } | null>;
  setGameBroadcast(gameId: string, userId: string, link: string | null): Promise<boolean>;
  getPublic(teamId: string): Promise<unknown | null>;
  /** Name and crest of each listed Team that is publicly visible; others are omitted. */
  getPublicIdentities(teamIds: readonly string[]): Promise<TeamPublicIdentity[]>;
  getManaged(teamId: string, userId: string, anyTeam: boolean): Promise<unknown | null>;
  isMember(teamId: string, userId: string, anyTeam: boolean): Promise<boolean>;
  listMine(userId: string): Promise<unknown>;
  /** Active teammates and responsibility holders of the Teams where the user plays or holds a responsibility. */
  organizerTeamPeople(userId: string): Promise<OrganizerTeamPerson[]>;
  listManaged(userId: string): Promise<unknown>;
  access(teamId: string, userId: string): Promise<TeamAccessRecord | null>;
  /** An active player or a Coach/Assistant of an active Team. */
  isActiveMember(teamId: string, userId: string): Promise<boolean>;
  create(userId: string, input: TeamCreateInput): Promise<unknown>;
  update(teamId: string, input: TeamUpdateInput): Promise<unknown>;
  addPlayer(teamId: string, targetUserId: string, actorUserId: string): Promise<unknown>;
  removePlayer(teamId: string, targetUserId: string, actorUserId: string): Promise<number>;
  assignAssistant(
    teamId: string,
    targetUserId: string,
    capabilities: readonly TeamCapabilityInput[],
    coachUserId: string,
  ): Promise<void>;
  revokeAssistant(teamId: string, targetUserId: string, actorUserId: string): Promise<void>;
  listActivePlayerIds(teamId: string): Promise<string[]>;
  getCurrentLineup(teamId: string): Promise<unknown | null>;
  saveCurrentLineup(userId: string, teamId: string, input: TeamLineupInput): Promise<unknown>;
  createChallenge(userId: string, input: TeamChallengeCreateInput): Promise<unknown>;
  getChallenge(challengeId: string): Promise<TeamChallengeRecord | null>;
  getChallengeForUser(challengeId: string, userId: string): Promise<TeamChallengeRecord | null>;
  listIncoming(userId: string, limit: number): Promise<unknown>;
  listOutgoing(userId: string, limit: number): Promise<unknown>;
  declineChallenge(challengeId: string, actorUserId: string): Promise<unknown>;
  cancelChallenge(challengeId: string): Promise<unknown>;
  listMessages(challengeId: string): Promise<unknown>;
  createMessage(
    challengeId: string,
    userId: string,
    senderTeamId: string,
    body: string,
  ): Promise<unknown>;
  listGames(userId: string, limit: number): Promise<unknown>;
  getGame(gameId: string, userId: string): Promise<unknown | null>;
}

export interface OrganizerTeamPerson {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
  readonly role: "PLAYER" | "COACH" | "ASSISTANT";
}
